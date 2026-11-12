import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough, Writable } from 'node:stream';
import { mkdtemp, rm, mkdir, cp, copyFile, writeFile, symlink, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, delimiter } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { BACKGROUND_CONTEXT as ctx, createContextKey, withContextValue, awaitWithContext, withCancel } from '@earendil-works/chord/context';
import { MemoryStorage, Harness, defineTool, defineExtension, hook, GenerationTask } from '@earendil-works/pi-durable';
import { Type } from '@earendil-works/pi-ai';
import { fixture, until, assertTerminalStreaming, type FixtureOptions } from './fixtures/provider.ts';
import { openApplication, type View } from '../src/application.ts';
import { runTerminal } from '../src/terminal.ts';
import type { Context } from '@earendil-works/chord';
import type { Conversation } from '@earendil-works/pi-durable';
import { ROOT_CONVERSATION_ID as rootId } from '@earendil-works/pi-durable';

async function terminal(t: TestContext, reply: FixtureOptions['reply'], lines: string) {
  const native = fixture({ reply });
  const app = await openApplication({ ...native, storage: new MemoryStorage() }, ctx);
  t.after(() => app.close(ctx));
  const input = new PassThrough();
  let text = '';
  const output = new Writable({ write(chunk, _encoding, callback) { text += chunk; callback(); } });
  const running = runTerminal(app, { input, output }, ctx);
  input.end(lines);
  await running;
  return { text, native };
}

test('terminal streams readable thinking and answer without duplicate final; pipe quit/EOF', { timeout: 10000 }, async t => {
  const { text, native } = await terminal(t, () => [
    { thinking: 'first' }, { thinking: 'first second' },
    { thinking: 'first second', text: 'hello' }, { thinking: 'first second', text: 'hello world' },
  ], 'hello\n/quit\n');
  assert.match(text, /you> hello\nthinking> first second\nagent> hello world\nyou> \/quit/);
  assert.equal(text.match(/hello world/g)!.length, 1);
  assert.equal(native.requests.length, 1);
  const noThinking = await terminal(t, () => [{ opaque: true, text: 'no' }, { redacted: true, thinking: 'secret', text: 'no reasoning' }], 'answer\n');
  assert.doesNotMatch(noThinking.text, /thinking>|secret|opaque-not-displayable/);
  assert.equal(noThinking.text.match(/no reasoning/g)!.length, 1);
});

test('terminal replaces non-prefix text and removes old thinking without inventing content', { timeout: 10000 }, async t => {
  const { text } = await terminal(t, () => [
    { thinking: 'discarded' }, { text: 'old' }, { text: 'new' }, { text: 'new answer' },
  ], 'replace\n');
  assert.match(text, /agent> old\nagent> new answer/);
  assert.equal(text.match(/new answer/g)!.length, 1);
});

test('terminal signal while waiting detaches only Client and restores listeners', { timeout: 10000 }, async t => {
  const gate = Promise.withResolvers<void>();
  const native = fixture({ reply: () => [{ text: 'partial' }, { text: 'complete', gate: gate.promise }] });
  const app = await openApplication({ ...native, storage: new MemoryStorage() }, ctx);
  t.after(() => app.close(ctx));
  const input = new PassThrough();
  const output = new PassThrough();
  const before = [process.listenerCount('SIGINT'), process.listenerCount('SIGTERM')];
  const run = runTerminal(app, { input, output }, ctx);
  input.write('work\n');
  await until(() => native.requests.length === 1);
  process.emit('SIGINT');
  await run;
  assert.deepEqual([process.listenerCount('SIGINT'), process.listenerCount('SIGTERM')], before);
  assert.equal(native.requests[0].signal.aborted, false, 'Client detach does not cancel native generation');
  gate.resolve();
  const another = await app.attach(rootId, () => {}, ctx);
  assert.equal((await another.submit({ text: 'work', requestId: 'explicit-follow' }, ctx)).receipt.status, 'done');
  await another.detach();
});

test('nonfinal-tool-rounds-and-delayed-final: identical A/B preserve their own printed offsets', { timeout: 15000 }, async t => {
  const terminalContext = createContextKey('terminal native wait');
  const delayed = Promise.withResolvers<void>(), releaseA = Promise.withResolvers<void>(), releaseB = Promise.withResolvers<void>();
  const originalOpen = Harness.open;
  t.mock.method(Harness, 'open', async (...args: Parameters<typeof originalOpen>) => {
    const harness = await originalOpen(...args);
    const conversation = harness.conversation.bind(harness);
    harness.conversation = async (id, context) => {
      const native = await conversation(id, context);
      if (!native || !context.value(terminalContext)) return native;
      return new Proxy(native, { get(target, key) {
        if (key === 'submit') return async (...args: Parameters<Conversation['submit']>) => {
          const receipt = await target.submit(...args);
          return { id: receipt.id, status: receipt.status.bind(receipt), abort: receipt.abort.bind(receipt),
            wait: async (waitContext: Context) => {
              const result = await receipt.wait(waitContext);
              delayed.resolve();
              await awaitWithContext(releaseA.promise, waitContext);
              return result;
            } };
        };
        const value = Reflect.get(target, key);
        return typeof value === 'function' ? value.bind(target) : value;
      } });
    };
    return harness;
  });
  const round = defineTool({ name: 'fixture_round', description: 'Fixture handover', parameters: Type.Object({}),
    execute: async () => ({ output: [{ type: 'text', text: 'round complete' }] }) });
  const native = fixture({ extensions: [defineExtension({ name: 'rounds', tools: [round] })],
    reply: (_request, n) => n <= 3 ? [
      { thinking: `thought-${n}` },
      { thinking: `thought-${n}`, text: `round-${n}`, calls: [{ id: `r${n}`, name: 'fixture_round', arguments: {} }] },
    ] : n === 4 ? [{ text: 'same' }, { text: 'same answer' }]
      : [{ text: 'same' }, { text: 'same answer', gate: releaseB.promise }],
  });
  const app = await openApplication({ ...native, storage: new MemoryStorage() }, ctx);
  t.after(() => app.close(ctx));
  const input = new PassThrough();
  let stdout = '';
  const output = new Writable({ write(chunk, _encoding, callback) { stdout += chunk; callback(); } });
  const running = runTerminal(app, { input, output }, withContextValue(terminalContext, true, ctx));
  input.write('A\n');
  await delayed.promise;
  const views: View[] = [];
  const b = await app.attach(rootId, view => views.push(view), ctx);
  const aAnswer = views[0].completed!;
  const bResult = b.submit({ text: 'B', requestId: 'B' }, ctx);
  await until(() => views.some(view => view.response?.text === 'same'));
  releaseA.resolve();
  releaseB.resolve();
  const result = await bResult;
  await until(() => stdout.includes('same answer', stdout.indexOf('same answer') + 1)).catch(error => { throw new Error(JSON.stringify(stdout), { cause: error }); });
  input.end('/quit\n');
  await running;
  await b.detach();
  assert.notEqual(aAnswer.taskId, result.answer!.taskId);
  assert.equal(aAnswer.text, result.answer!.text);
  assert.equal(stdout.split('same answer').length - 1, 2, 'each identical answer prints once despite delayed A result');
  for (let n = 1; n <= 3; n++) assert.equal(stdout.split(`thought-${n}`).length - 1, 1, 'old tool-round thinking never replays');
});

test('review-1: asynchronous EPIPE fails only Terminal and leaves another Client active', { timeout: 10000 }, async t => {
  const child = spawn(process.execPath, ['--no-env-file', '--no-install', '--input-type=module', '-e', String.raw`
    import assert from 'node:assert/strict';
    import { PassThrough, Writable } from 'node:stream';
    import { BACKGROUND_CONTEXT as ctx, withCancel } from '@earendil-works/chord/context';
    import { MemoryStorage } from '@earendil-works/pi-durable';
    import { fixture, until } from './test/fixtures/provider.ts';
    import { openApplication } from './src/application.ts';
    import { runTerminal } from './src/terminal.ts';
    const release = Promise.withResolvers(), parent = withCancel(ctx);
    const native = fixture({ reply: () => [{ text: 'active' }, { text: 'survived', gate: release.promise }] });
    const app = await openApplication({ ...native, storage: new MemoryStorage() }, ctx);
    try {
      const other = await app.attach(1, () => {}, parent.context);
      const work = other.submit({ text: 'other', requestId: 'other' }, ctx);
      await until(() => native.requests.length === 1);
      let failed = false, writesAfterFailure = 0;
      const epipe = Object.assign(new Error('fixture EPIPE'), { code: 'EPIPE' });
      const output = new Writable({ write(_chunk, _encoding, callback) {
        setImmediate(() => { failed = true; callback(epipe); });
      } });
      const write = output.write.bind(output);
      output.write = (...args) => { if (failed) writesAfterFailure++; return write(...args); };
      const listeners = [process.listenerCount('SIGINT'), process.listenerCount('SIGTERM')];
      await assert.rejects(runTerminal(app, { input: new PassThrough(), output }, parent.context), error => error === epipe);
      assert.equal(parent.context.abortSignal.aborted, false);
      assert.equal(native.requests[0].signal.aborted, false);
      assert.equal(writesAfterFailure, 0);
      assert.equal(output.listenerCount('error'), 0);
      assert.deepEqual([process.listenerCount('SIGINT'), process.listenerCount('SIGTERM')], listeners);
      release.resolve();
      assert.equal((await work).answer.text, 'survived');
      await other.detach();
      console.log('EPIPE isolated');
    } finally { release.resolve(); await app.close(ctx); }
  `]);
  let stdout = '', stderr = '';
  child.stdout.on('data', data => { stdout += data; });
  child.stderr.on('data', data => { stderr += data; });
  t.after(() => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); });
  const [code] = await once(child, 'exit');
  assert.equal(code, 0, stderr);
  assert.match(stdout, /EPIPE isolated/);
});

for (const [cancellation, lateFailure] of [['SIGINT', true], ['caller', true], ['caller', false]]) {
  test(`blocked-output: ${cancellation} returns before callback release, late ${lateFailure ? 'error' : 'success'} retires safely`, { timeout: 10000 }, async t => {
    const storage = new MemoryStorage();
    const app = await openApplication({ ...fixture(), storage }, ctx);
    const caller = withCancel(ctx), input = new PassThrough();
    let release: ((error?: Error | null) => void) | undefined;
    let returned = false, resultError: unknown;
    const output = new Writable({ write(_chunk, _encoding, callback) { release = callback; } });
    const listeners = [process.listenerCount('SIGINT'), process.listenerCount('SIGTERM')];
    const run = runTerminal(app, { input, output }, caller.context);
    const settled = run.then(() => { returned = true; }, error => { returned = true; resultError = error; });
    t.after(async () => { release?.(); await settled; await app.close(ctx); });
    await until(() => release !== undefined);
    if (cancellation === 'SIGINT') process.emit('SIGINT');
    else caller.cancel();
    await until(() => returned, 500).catch(() => {});
    const returnedBeforeRelease = returned;
    if (!returnedBeforeRelease) {
      const callback = release; release = undefined; callback!();
      await settled;
    }
    assert.equal(returnedBeforeRelease, true, 'cancellation must not wait for the borrowed output callback');
    assert.equal(resultError, undefined);
    assert.deepEqual([process.listenerCount('SIGINT'), process.listenerCount('SIGTERM')], listeners);
    assert.equal(caller.context.abortSignal!.aborted, cancellation === 'caller');
    assert.equal(output.destroyed, false);
    assert.equal(output.writableEnded, false);
    assert.equal(output.listenerCount('error'), 1, 'only the pending I/O error guard remains');
    await app.close(ctx);
    await assert.rejects(storage.conversation(rootId, ctx), /closed/i);
    const callback = release; release = undefined;
    callback!(lateFailure ? Object.assign(new Error('late fixture EPIPE'), { code: 'EPIPE' }) : undefined);
    await until(() => output.listenerCount('error') === 0);
    assert.equal(resultError, undefined, 'an already returned promise cannot report a future error');
    assert.equal(output.writableEnded, false);
    if (!lateFailure) assert.equal(output.destroyed, false);
  });
}

async function ttyPromptChild(t: TestContext, scenario: 'successive' | {cancellation: string; error: boolean; peer: boolean}) {
  const child = spawn(process.execPath, ['--no-env-file', '--no-install', '--input-type=module', '-e', String.raw`
    import assert from 'node:assert/strict';
    import { PassThrough, Writable } from 'node:stream';
    import { BACKGROUND_CONTEXT as ctx, withCancel } from '@earendil-works/chord/context';
    import { MemoryStorage } from '@earendil-works/pi-durable';
    import { fixture, until } from './test/fixtures/provider.ts';
    import { openApplication } from './src/application.ts';
    import { runTerminal } from './src/terminal.ts';
    const scenario = JSON.parse(process.argv[1]);
    const caller = withCancel(ctx), releasePeer = Promise.withResolvers();
    const native = fixture({ reply: () => [{ text: 'fixture survived', gate: releasePeer.promise }] });
    const storage = new MemoryStorage();
    const app = await openApplication({ ...native, storage }, ctx);
    const input = new PassThrough(), rawModes = [], renderedPrompts = new Set();
    input.isTTY = true;
    input.isRaw = false;
    input.setRawMode = raw => { input.isRaw = raw; rawModes.push(raw); return input; };
    let held, returned = false, resultError, stdout = '';
    const output = new Writable({ write(chunk, _encoding, callback) {
      const text = String(chunk);
      stdout += text;
      if (text.includes('you>')) {
        renderedPrompts.add(rawModes.filter(Boolean).length);
        if (scenario !== 'successive' && !held) { held = callback; return; }
      }
      callback();
    } });
    output.isTTY = true;
    output.columns = 80;
    output.rows = 24;
    const listeners = [process.listenerCount('SIGINT'), process.listenerCount('SIGTERM')];
    const run = runTerminal(app, { input, output }, caller.context);
    const settled = run.then(() => { returned = true; }, error => { returned = true; resultError = error; });
    try {
      await until(() => renderedPrompts.has(1), 2000);
      if (scenario === 'successive') {
        releasePeer.resolve();
        input.write('\r');
        await until(() => rawModes.filter(Boolean).length >= 2, 2000);
        assert.equal(output.writableEnded, false, 'empty prompt must not end the borrowed output');
        await until(() => renderedPrompts.has(2), 2000);
        input.write('hello\r');
        await until(() => renderedPrompts.has(3), 2000);
        assert.match(stdout, /agent> fixture survived/);
        assert.equal(native.requests.length, 1);
        assert.equal(output.writableEnded, false);
        input.write('/quit\r');
        await settled;
        assert.equal(resultError, undefined);
        assert.equal(output.destroyed, false);
        assert.equal(output.writableEnded, false);
        assert.equal(output.listenerCount('error'), 0);
        assert.ok(rawModes.filter(Boolean).length >= 3);
        console.log('successive native prompts completed on open borrowed output');
      } else {
        let peer, work, workSettled = false;
        if (scenario.peer) {
          peer = await app.attach(1, () => {}, ctx);
          work = peer.submit({ text: 'peer fixture', requestId: 'tty-peer' }, ctx);
          void work.then(() => { workSettled = true; }, () => { workSettled = true; });
          await until(() => native.requests.length === 1, 2000);
        }
        if (scenario.cancellation === 'SIGINT') process.emit('SIGINT');
        else caller.cancel();
        await until(() => returned, 500);
        const beforeRelease = { ended: output.writableEnded, destroyed: output.destroyed,
          guards: output.listenerCount('error') };
        assert.equal(resultError, undefined);
        assert.equal(caller.context.abortSignal.aborted, scenario.cancellation === 'caller');
        if (scenario.peer) {
          assert.equal(workSettled, false);
          assert.equal(native.requests[0].signal.aborted, false);
        } else {
          await app.close(ctx);
          await assert.rejects(storage.conversation(1, ctx), /closed/i);
          console.log('host closed while native prompt callback remained held');
        }
        const callback = held; held = undefined;
        callback(scenario.error ? Object.assign(new Error('late native prompt EPIPE'), { code: 'EPIPE' }) : undefined);
        await until(() => output.listenerCount('error') === 0, 2000);
        await new Promise(resolve => setImmediate(resolve));
        assert.deepEqual(beforeRelease, { ended: false, destroyed: false, guards: 1 });
        assert.equal(output.writableEnded, false);
        if (!scenario.error) assert.equal(output.destroyed, false);
        assert.equal(resultError, undefined, 'a returned promise cannot report a later I/O failure');
        if (scenario.peer) {
          assert.equal(workSettled, false, 'peer must still be active after late error injection');
          assert.equal(native.requests[0].ended, false);
          assert.equal(native.requests[0].signal.aborted, false);
          releasePeer.resolve();
          assert.equal((await work).answer.text, 'fixture survived');
          await peer.detach();
          console.log('active peer settled after late native prompt error');
        }
        console.log('late native prompt callback retired safely');
      }
      assert.equal(input.isRaw, false);
      assert.equal(input.listenerCount('keypress'), 0);
      assert.deepEqual([process.listenerCount('SIGINT'), process.listenerCount('SIGTERM')], listeners);
    } finally {
      caller.cancel();
      releasePeer.resolve();
      held?.();
      await settled;
      await app.close(ctx);
      input.destroy();
    }
  `, JSON.stringify(scenario)], { cwd: new URL('..', import.meta.url), env: { ...process.env, NO_COLOR: '1' } });
  let stdout = '', stderr = '', timedOut = false;
  child.stdout.on('data', data => { stdout += data; });
  child.stderr.on('data', data => { stderr += data; });
  const closed = once(child, 'close');
  const deadline = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, 8000);
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await closed;
    clearTimeout(deadline);
  });
  const [code, signal] = await closed;
  clearTimeout(deadline);
  assert.equal(timedOut, false, `native TTY child deadline: ${stdout}\n${stderr}`);
  assert.equal(signal, null, stderr);
  assert.equal(code, 0, `${stdout}\n${stderr}`);
  return stdout;
}

for (const cancellation of ['caller', 'SIGINT']) {
  test(`tty-output: ${cancellation} returns before held prompt EPIPE; active peer survives injection`, { timeout: 12000 }, async t => {
    const stdout = await ttyPromptChild(t, { cancellation, error: true, peer: true });
    assert.match(stdout, /active peer settled after late native prompt error/);
  });
}

for (const error of [true, false]) {
  test(`tty-output: host closes before held prompt callback; late ${error ? 'error' : 'success'} is safe`, { timeout: 12000 }, async t => {
    const stdout = await ttyPromptChild(t, { cancellation: 'caller', error, peer: false });
    assert.match(stdout, /host closed while native prompt callback remained held/);
    assert.match(stdout, /late native prompt callback retired safely/);
  });
}

test('tty-output: empty, answered and quit prompts keep borrowed output open', { timeout: 12000 }, async t => {
  assert.match(await ttyPromptChild(t, 'successive'), /successive native prompts completed/);
});

test('review-1: output failure does not erase independent primary and cleanup errors', { timeout: 10000 }, async t => {
  const app = await openApplication({ ...fixture(), storage: new MemoryStorage() }, ctx);
  t.after(() => app.close(ctx));
  const primary = new Error('primary fixture failure'), cleanup = new Error('cleanup fixture failure');
  const epipe = Object.assign(new Error('fixture EPIPE'), { code: 'EPIPE' });
  const output = new Writable({ write(_chunk, _encoding, callback) { callback(); } });
  const attach = app.attach.bind(app);
  t.mock.method(app, 'attach', async (...args: Parameters<typeof attach>) => {
    const client = await attach(...args);
    return { ...client,
      submit: async () => { output.emit('error', epipe); throw primary; },
      detach: async () => { await client.detach(); throw cleanup; },
    };
  });
  const input = new PassThrough(), run = runTerminal(app, { input, output }, ctx);
  input.end('fail\n');
  await assert.rejects(run, error => error instanceof AggregateError &&
    [primary, cleanup, epipe].every(cause => error.errors.includes(cause)));
  assert.equal(output.listenerCount('error'), 0);
});

test('review-2: tool phase preserves streamed answer for existing and joining Clients', { timeout: 10000 }, async t => {
  const release = Promise.withResolvers<void>();
  let entered = false;
  const finish = defineTool({ name: 'fixture_finish', description: 'Native terminating fixture', parameters: Type.Object({}),
    execute: async () => { entered = true; await release.promise; return { output: [], control: { terminate: true } }; } });
  const native = fixture({ extensions: [defineExtension({ name: 'finish', tools: [finish] })], reply: () => [
    { text: 'ONE_FINAL_ANSWER' },
    { text: 'ONE_FINAL_ANSWER', calls: [{ id: 'finish', name: 'fixture_finish', arguments: {} }] },
  ] });
  const app = await openApplication({ ...native, storage: new MemoryStorage() }, ctx);
  t.after(async () => { release.resolve(); await app.close(ctx); });
  const inputA = new PassThrough(), inputB = new PassThrough();
  let aText = '', bText = '';
  const a = runTerminal(app, { input: inputA, output: new Writable({ write(chunk, _encoding, cb) { aText += chunk; cb(); } }) }, ctx);
  inputA.end('finish\n/quit\n');
  await until(() => entered);
  const joined: View[] = [];
  const observer = await app.attach(rootId, view => joined.push(view), ctx);
  const b = runTerminal(app, { input: inputB, output: new Writable({ write(chunk, _encoding, cb) { bText += chunk; cb(); } }) }, ctx);
  inputB.end('/quit\n');
  await until(() => bText.includes('tool>'));
  const beforeSettlement = bText;
  release.resolve();
  await Promise.all([a, b]);
  await observer.detach();
  assert.equal(aText.split('ONE_FINAL_ANSWER').length - 1, 1, aText);
  assert.equal(joined[0].response!.text, 'ONE_FINAL_ANSWER');
  assert.match(beforeSettlement, /ONE_FINAL_ANSWER/);
  assert.equal(bText.split('ONE_FINAL_ANSWER').length - 1, 1, bText);
});

for (const buffered of [false, true]) {
  test(`review-5: actual Terminal delivery ${buffered ? 'at settlement must fail' : 'grows during generation'}`, { timeout: 10000 }, async t => {
    const release = Promise.withResolvers<void>();
    let completedAt: number | undefined;
    const native = fixture({ extensions: [defineExtension({ name: 'stream-clock', hooks: [hook(GenerationTask, {
      afterResponse() { completedAt = Date.now(); },
    })] })], reply: () => [
      { thinking: 'first' }, { thinking: 'first second' },
      { thinking: 'first second', text: 'hello' }, { thinking: 'first second', text: 'hello world' },
      { thinking: 'first second', text: 'hello world!' },
    ] });
    const app = await openApplication({ ...native, storage: new MemoryStorage() }, ctx);
    t.after(async () => { release.resolve(); await app.close(ctx); });
    const views: View[] = [];
    const observer = await app.attach(rootId, view => { views.push(view); if (view.completed) release.resolve(); }, ctx);
    const events: {at: number; text: string}[] = [], input = new PassThrough();
    const output = new Writable({ write(chunk, _encoding, callback) {
      const deliver = () => { events.push({ at: Date.now(), text: String(chunk) }); callback(); };
      if (buffered) void release.promise.then(deliver);
      else deliver();
    } });
    const run = runTerminal(app, { input, output }, ctx);
    input.end('stream\n/quit\n');
    await run;
    await observer.detach();
    assert.ok(new Set(views.map(view => view.response?.thinking).filter(Boolean)).size >= 2);
    assert.ok(new Set(views.map(view => view.response?.text).filter(Boolean)).size >= 2);
    if (buffered) {
      assert.ok(events.every(event => event.at >= completedAt!));
      assert.throws(() => assertTerminalStreaming(events, completedAt!, true), /Terminal thinking must grow/);
    } else assertTerminalStreaming(events, completedAt!, true);
  });
}

test('review-5: whole-thinking reveal, split labels, and final-only answers are not streaming', () => {
  assert.throws(() => assertTerminalStreaming([
    { at: 1, text: 'thinking> whole thought' }, { at: 2, text: '\nagen' },
    { at: 3, text: 't> answer' }, { at: 4, text: ' grows' },
  ], 10, true), /Terminal thinking must grow/);
  assert.throws(() => assertTerminalStreaming([
    { at: 1, text: 'thinking> one' }, { at: 2, text: ' two' },
    { at: 10, text: '\nagent> final-only answer' },
  ], 10, true), /Terminal answer must grow/);
  assertTerminalStreaming([{ at: 1, text: 'agent> one' }, { at: 2, text: ' two' }], 10, false);
  assert.throws(() => assertTerminalStreaming([
    { at: 1, text: 'thinking> invented\nagent> one' }, { at: 2, text: ' two' },
  ], 10, false), /Terminal must not invent thinking/);
});

test('foreground command: empty pipe, quit, signal and color environments need no model', { timeout: 15000 }, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'genu-terminal-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  for (const [name, colorEnv, wantColor] of [
    ['plain', { NO_COLOR: '1', FORCE_COLOR: '' }, false],
    ['forced', { FORCE_COLOR: '1', NO_COLOR: undefined }, true],
    ['dumb', { TERM: 'dumb', FORCE_COLOR: undefined, NO_COLOR: undefined }, false],
  ] as const) {
    const env: NodeJS.ProcessEnv = { ...process.env, CHAT_DATA_DIR: join(directory, name), ...colorEnv };
    for (const key of Object.keys(env)) if (env[key] === undefined) delete env[key];
    const child = spawn(process.execPath, ['--no-env-file', '--no-install', new URL('../src/chat.ts', import.meta.url).pathname], { cwd: directory, env });
    let stdout = '', stderr = '';
    child.stdout.on('data', data => { stdout += data; });
    child.stderr.on('data', data => { stderr += data; });
    const exit = once(child, 'exit');
    child.stdin.end(name === 'plain' ? '' : '/quit\n');
    const [code] = await exit;
    assert.equal(code, 0, stderr);
    assert.equal(stdout.includes('\x1b['), wantColor);
  }
  const child = spawn(process.execPath, ['--no-env-file', '--no-install', new URL('../src/chat.ts', import.meta.url).pathname], { cwd: directory, env: { ...process.env, CHAT_DATA_DIR: join(directory, 'signal') } });
  let output = '';
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.resume();
  const exit = once(child, 'exit');
  await until(() => output.includes('you>'));
  child.kill('SIGTERM');
  assert.equal((await exit)[0], 0);
});

test('runtime-baseline-bun-1.4.4', () => {
  assert.equal(process.versions.bun, '1.4.4');
});

async function copiedHost(t: TestContext) {
  const project = fileURLToPath(new URL('..', import.meta.url));
  const workspace = await mkdtemp(join(tmpdir(), 'genu-bootstrap-'));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  await cp(join(project, 'src'), join(workspace, 'src'), { recursive: true });
  for (const name of ['package.json', 'bunfig.toml']) await copyFile(join(project, name), join(workspace, name));
  await mkdir(join(workspace, 'test'));
  await copyFile(join(project, 'test/acceptance.test.ts'), join(workspace, 'test/acceptance.test.ts'));
  await symlink(join(project, 'node_modules'), join(workspace, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  return workspace;
}

async function copiedLaunch(t: TestContext, workspace: string, entry: 'direct' | 'package' | 'acceptance', variables: NodeJS.ProcessEnv = {}) {
  const trace = join(workspace, 'runtime.jsonl'), network = join(workspace, 'network-attempt');
  const preload = join(workspace, 'tripwire.mjs');
  await writeFile(preload, `import { appendFileSync, writeFileSync } from 'node:fs';
appendFileSync(${JSON.stringify(trace)}, JSON.stringify({bun:process.versions.bun,execPath:process.execPath,cwd:process.cwd()})+'\\n');
globalThis.fetch = () => { writeFileSync(${JSON.stringify(network)}, 'unexpected fetch'); throw new Error('Offline network tripwire'); };
`);
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of ['NODE_PATH', 'CHAT_DATA_DIR', 'LLAMA_BASE_URL', 'LLAMA_API_KEY', 'NO_COLOR', 'FORCE_COLOR', 'TERM', 'GENU_LITERAL']) delete env[key];
  Object.assign(env, variables);
  env.PATH = dirname(process.execPath) + delimiter + (process.env.PATH ?? '');
  // Native BUN_OPTIONS carries the test tripwire into the real package-script child too.
  env.BUN_OPTIONS = '--preload=./tripwire.mjs';
  const args = entry === 'package' ? ['--no-env-file', '--no-install', 'run', '--silent', 'chat:resume:llama']
    : entry === 'acceptance' ? ['test', '--no-env-file', '--no-install', './test/acceptance.test.ts']
      : ['--no-env-file', '--no-install', './src/chat.ts'];
  const child = spawn(process.execPath, args, { cwd: workspace, env, detached: process.platform !== 'win32' });
  let stdout = '', stderr = '', expired = false;
  child.stdout.on('data', chunk => { stdout += chunk; });
  child.stderr.on('data', chunk => { stderr += chunk; });
  const closed = once(child, 'close');
  const kill = () => {
    if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGKILL');
    else child.kill('SIGKILL');
  };
  const timer = setTimeout(() => { expired = true; kill(); }, 8000);
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) kill();
    await closed;
    clearTimeout(timer);
  });
  child.stdin.end('/quit\n');
  const [code, signal] = await closed;
  clearTimeout(timer);
  assert.equal(expired, false, `Bootstrap deadline: ${stdout}\n${stderr}`);
  assert.equal(signal, null, stderr);
  assert.equal(existsSync(network), false, 'Actual Host/acceptance bootstrap must not attempt network I/O.');
  assert.equal(existsSync(trace), true, `Missing bootstrap trace (exit ${code}): ${stdout}\n${stderr}`);
  for (const line of (await readFile(trace, 'utf8')).trim().split('\n')) {
    const value: unknown = JSON.parse(line);
    assert.ok(value !== null && typeof value === 'object' && 'bun' in value && 'execPath' in value && 'cwd' in value);
    assert.equal(value.bun, '1.4.4');
    assert.equal(value.execPath, process.execPath);
    assert.equal(value.cwd, workspace);
  }
  assert.doesNotMatch(stderr, /GATE_DUMMY_SECRET/);
  return { code, stdout, stderr };
}

for (const entry of ['direct', 'package'] as const) {
  for (const settings of ['literal', 'shell-empty', 'absent'] as const) {
    test(`host-env-package-and-direct: ${entry} ${settings}`, { timeout: 12000 }, async t => {
      const workspace = await copiedHost(t);
      await writeFile(join(workspace, '.env.local'), 'CHAT_DATA_DIR=./ignored-local\n');
      await writeFile(join(workspace, '.env.test'), 'CHAT_DATA_DIR=./ignored-mode\n');
      if (settings !== 'absent') await writeFile(join(workspace, '.env'),
        'GENU_LITERAL=expanded\nCHAT_DATA_DIR=./state-$GENU_LITERAL\nLLAMA_API_KEY=GATE_DUMMY_SECRET\nFORCE_COLOR=0\n');
      const variables = settings === 'shell-empty'
        ? { CHAT_DATA_DIR: join(workspace, 'shell-state'), FORCE_COLOR: '' }
        : { NO_COLOR: '1' };
      const result = await copiedLaunch(t, workspace, entry, variables);
      assert.equal(result.code, 0, result.stderr);
      assert.match(result.stdout, /you/);
      assert.equal(result.stdout.includes('\x1b['), settings === 'shell-empty', 'Shell empty FORCE_COLOR remains present and overrides file 0.');
      const state = join(workspace, settings === 'absent' ? '.genu' : settings === 'shell-empty' ? 'shell-state' : 'state-$GENU_LITERAL');
      assert.equal(existsSync(join(state, 'state.sqlite')), true);
      assert.equal(existsSync(join(workspace, 'ignored-local')), false);
      assert.equal(existsSync(join(workspace, 'ignored-mode')), false);
      if (settings === 'shell-empty') assert.equal(existsSync(join(workspace, 'state-$GENU_LITERAL')), false);
      const { openNodeSqliteStorage } = await import('@earendil-works/pi-durable/storage/sqlite/node');
      const storage = await openNodeSqliteStorage(join(state, 'state.sqlite'));
      try {
        const agent = await storage.findDocument({kind: 'pi.agent', scope: {kind: 'conversation', conversationId: rootId}}, 'current', ctx);
        assert.ok(agent);
        assert.equal((await storage.document(agent.id, 'current', ctx))!.value.cwd, workspace);
        assert.equal((await storage.scanSubmissions({conversationId: rootId}, 10, undefined, ctx)).items.length, 0);
      } finally { await storage.close(ctx); }
    });
  }
}

for (const entry of ['direct', 'acceptance'] as const) {
  test(`host-env-error-before-resources: ${entry}`, { timeout: 12000 }, async t => {
    const workspace = await copiedHost(t);
    await mkdir(join(workspace, '.env'));
    const result = await copiedLaunch(t, workspace, entry);
    assert.equal(result.code, 1);
    assert.doesNotMatch(result.stdout, /you>/);
    assert.equal(existsSync(join(workspace, '.genu')), false);
    assert.equal(existsSync(join(workspace, '.test-output')), false, 'Acceptance must fail before artifact/network initialization.');
    assert.match(result.stderr, entry === 'direct' ? /genu failed/ : /Acceptance bootstrap failed/);
  });
}
