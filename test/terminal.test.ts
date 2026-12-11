import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough, Writable } from 'node:stream';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { BACKGROUND_CONTEXT as ctx, createContextKey, withContextValue, awaitWithContext, withCancel } from '@earendil-works/chord/context';
import { MemoryStorage, Harness, defineTool, defineExtension, hook, GenerationTask, AssistantEntry, ToolResultEntry } from '@earendil-works/pi-durable';
import { Type } from '@earendil-works/pi-ai';
import { openNodeSqliteStorage } from '@earendil-works/pi-durable/storage/sqlite/node';
import { CodemodeSandbox } from '@earendil-works/pi-codemode';
import { createCodemodeExtension } from '@earendil-works/pi-durable/codemode';
import { fixture, until, assertTerminalStreaming, type FixtureOptions } from './fixtures/provider.ts';
import { openApplication, type Application, type ClientEnd, type View } from '../src/application.ts';
import { runTerminal } from '../src/terminal.ts';
import type { Context } from '@earendil-works/chord';
import type { Conversation, LiveState, TaskId } from '@earendil-works/pi-durable';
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

test('recovery/order-and-scope: Terminal warns once on late attach, before the reply and prompt', { timeout: 10000 }, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'genu-terminal-recovery-'));
  const file = join(directory, 'state.sqlite'), caller = withCancel(ctx), entered = Promise.withResolvers<void>();
  const input = new PassThrough();
  let owner: Harness | Application | undefined, running: Promise<void> | undefined;
  t.after(async () => {
    caller.cancel(); input.destroy();
    await running?.catch(() => {});
    try { await owner?.close(ctx); } finally { await rm(directory, { recursive: true, force: true }); }
  });
  let executions = 0;
  const unsafe = defineTool({ name: 'fixture_unsafe', description: 'Hold harmless output', parameters: Type.Object({}), replay: 'unsafe',
    async execute(_args, _api, context) {
      if (++executions === 2) entered.resolve();
      await awaitWithContext(new Promise<never>(() => {}), context);
      return { output: [] };
    } });
  const extensions = [defineExtension({ name: 'terminal-recovery-tool', tools: [unsafe] })];
  const before = fixture({ extensions, reply: () => [{ calls: ['one', 'two'].map(id => ({ id, name: unsafe.name, arguments: {} })) }] });
  const seed = owner = await Harness.open(await openNodeSqliteStorage(file), before, ctx);
  await seed.root(ctx, { agent: before.agent });
  const other = await seed.createConversation({ ownership: { kind: 'ownerless' }, agent: before.agent }, ctx);
  const original = await other.submit({ type: 'input', content: 'unfinished fixture', requestId: 'original' }, ctx);
  await entered.promise;
  await seed.close(ctx); // On disk both tools have execution intent. Hard crash is covered by the child tests.
  const native = fixture({ extensions, reply: () => [{ text: 'RECOVERED_BACKGROUND_REPLY' }] });
  const storage = await openNodeSqliteStorage(file), settled = Promise.withResolvers<void>();
  const commit = storage.commit.bind(storage);
  storage.commit = async (writes, context) => {
    const seq = await commit(writes, context);
    if (writes.some(write => write.type === 'submission' && write.value.id === original.id && write.value.status === 'done')) settled.resolve();
    return seq;
  };
  const application = owner = await openApplication({ ...native, storage }, ctx);
  let text = '';
  const output = new Writable({ write(chunk, _encoding, callback) { text += chunk; callback(); } });
  running = runTerminal(application, { input, output }, caller.context);
  void running.catch(() => {});
  await settled.promise;
  await until(() => text.includes('you>'));
  assert.equal((await storage.submission(original.id, ctx))?.status, 'done');
  const notice = 'A tool call was interrupted. Genu cannot confirm what changed.';
  assert.doesNotMatch(text, /Genu cannot confirm|RECOVERED_BACKGROUND_REPLY/);
  const beforeOpen = text.length;
  input.write(`/open ${other.id}\n`);
  await until(() => text.slice(beforeOpen).includes('RECOVERED_BACKGROUND_REPLY\nyou>'));
  input.end(`/open ${rootId}\n/open ${other.id}\n/quit\n`);
  await running;
  const inChat = text.slice(beforeOpen);
  assert.match(inChat, new RegExp(`conversation> ${other.id}:`));
  assert.ok(inChat.includes(`\n${notice}\nagent> RECOVERED_BACKGROUND_REPLY\nyou>`), inChat);
  assert.equal(text.split(notice).length - 1, 1);
  assert.equal(text.split('RECOVERED_BACKGROUND_REPLY').length - 1, 2, 'both openings completed');
  const { items } = await storage.scanEntries({ conversationId: other.id }, 32, undefined, ctx);
  assert.equal(items.filter(entry => ToolResultEntry.is(entry) && entry.data.diagnostics.some(({ code }) => code === 'interrupted')).length, 2);
  assert.equal(executions, 2, 'neither unsafe execution ran twice');
  await application.close(ctx);
  const relaunch = owner = await openApplication({ ...native, storage: await openNodeSqliteStorage(file) }, ctx);
  const views: View[] = [];
  const restored = await relaunch.attach(other.id, view => views.push(view), ctx);
  assert.equal(views[0].completed?.text, 'RECOVERED_BACKGROUND_REPLY');
  assert.equal(views[0].recoveredInterruption, undefined, 'a settled relaunch does not warn');
  await restored.detach();
});

test('compaction/terminal-order: one plain notice per wait ID before the fixture reply', { timeout: 10000 }, async t => {
  const release = Promise.withResolvers<void>(), caller = withCancel(ctx);
  const waitFixture = Promise.withResolvers<(taskId: TaskId) => void>();
  const native = fixture({ reply: () => [{ text: 'Partial' }, { text: 'Partial fixture reply.', gate: release.promise }] });
  const app = await openApplication({ ...native, storage: new MemoryStorage() }, ctx);
  const attach = app.attach.bind(app);
  let phase: 'partial' | 'waits' | 'reply' = 'partial';
  t.mock.method(app, 'attach', (id: typeof rootId, observe: (view: View) => void, context: Context) =>
    attach(id, view => {
      if (phase === 'waits') return; // Keep native frames out of the consecutive fixture views.
      observe(view);
      if (phase !== 'partial' || view.response?.text !== 'Partial') return;
      phase = 'waits';
      waitFixture.resolve(taskId => observe({ ...view, blockingCompactions: [taskId] }));
    }, context));
  const input = Object.assign(new PassThrough(), { isTTY: true, isRaw: false,
    setRawMode(raw: boolean) { this.isRaw = raw; return this; } });
  let text = '';
  const output = Object.assign(new Writable({ write(chunk, _encoding, callback) { text += chunk; callback(); } }),
    { isTTY: true, columns: 80, rows: 24 });
  const running = runTerminal(app, { input, output }, caller.context);
  t.after(async () => {
    release.resolve(); caller.cancel();
    try { await running; } finally { input.destroy(); await app.close(ctx); }
  });
  await until(() => text.includes('you>'));
  input.write('fixture input\r');
  const showWait = await waitFixture.promise;
  const notice = 'Summarizing older messages before replying.';
  for (const [taskId, count] of [[42, 1], [42, 1], [43, 2], [43, 2]] as const) {
    showWait(taskId as TaskId);
    await new Promise<void>(resolve => setImmediate(resolve));
    assert.equal(text.split('\n').filter(line => line === notice).length, count, `notice count after task ${taskId}`);
  }
  phase = 'reply';
  release.resolve();
  await until(() => {
    const reply = text.indexOf('fixture reply.\n');
    return reply >= 0 && text.indexOf('you>', reply) >= 0;
  });
  input.write('/quit\r');
  await running;

  assert.ok(text.includes(`Partial\n${notice}\n${notice}\n`), text);
  assert.ok(text.lastIndexOf(notice) < text.indexOf('fixture reply.\n'), text);
  assert.equal(text.split(notice).length - 1, 2);
  assert.equal(text.split('Partial').length - 1, 1);
});

for (const [scenario, inputTTY, outputTTY] of [
  ['held reply', true, true], ['summary error', true, true], ['retired attachment', true, true],
  ['pipe input', false, true], ['pipe output', true, false],
] as const) {
  test(`compaction/terminal-order: ${scenario} with a native blocking summary`, { timeout: 10000 }, async t => {
    const releaseSummary = Promise.withResolvers<void>(), releaseRetry = Promise.withResolvers<void>();
    const overflow = Promise.withResolvers<void>(), projected = Promise.withResolvers<void>();
    const retry = Promise.withResolvers<void>(), settled = Promise.withResolvers<void>();
    const slow = scenario === 'held reply', failure = scenario === 'summary error';
    const open = Harness.open;
    t.mock.method(Harness, 'open', async (...[storage, options, context]: Parameters<typeof open>) => {
      const harness = await open(storage, { ...options, settings: {
        compaction: { reserveTokens: 2048, keepRecentTokens: 64, backgroundTokens: 0 },
        retry: { baseDelayMs: 20, maxRetries: 1 },
      } }, context);
      const get = harness.conversation.bind(harness);
      harness.conversation = async (...args) => {
        const chat = await get(...args);
        if (!chat) return;
        const watch = chat.watch.bind(chat);
        chat.watch = async context => {
          const handle = await watch(context), start = handle.start.bind(handle);
          handle.start = listener => start(async (...update) => {
            await listener(...update);
            const wait = (update[0].docs['pi.live'] as LiveState | undefined)?.compactions?.find(wait => wait.blocking);
            if (wait) projected.resolve();
            if (wait?.attempt === 2) retry.resolve();
          });
          return handle;
        };
        return chat;
      };
      return harness;
    });
    const native = fixture({ reply: (_request, n) => {
      if (n === 1) return [{ text: 'Seed reply ' + 'word '.repeat(70) }];
      if (n === 2) return [{ text: 'Partial' }, { error: 'Input exceeds the context window', gate: overflow.promise }];
      if (n === 3) return [{ text: 'Native summary', error: failure ? 'Permanent summary failure' : slow ? '429 rate limit' : undefined, gate: releaseSummary.promise }];
      if (slow && n === 4) return [{ text: 'Native summary', gate: releaseRetry.promise }];
      return [{ text: 'Tail answer' }];
    } });
    const storage = new MemoryStorage(), app = await openApplication({ ...native, storage }, ctx);
    const attach = app.attach.bind(app);
    let problem: View['problem'], retired: (() => void) | undefined;
    t.mock.method(app, 'attach', (...[id, observe, context]: Parameters<typeof attach>) =>
      attach(id, view => {
        if (scenario === 'retired attachment' && view.blockingCompactions?.length) {
          // Hold an actual wait view until this Terminal observer no longer owns the display.
          retired ??= () => observe(view);
          return;
        }
        observe(view);
        if (view.completed?.text === 'Tail answer') settled.resolve();
        if (view.problem) problem = view.problem;
      }, context));
    const input = Object.assign(new PassThrough(), { isTTY: inputTTY, isRaw: false,
      setRawMode(raw: boolean) { this.isRaw = raw; return this; } });
    let text = '', resume: (() => void) | undefined;
    const output = Object.assign(new Writable({ write(chunk, _encoding, callback) {
      text += chunk;
      if (slow && String(chunk) === 'Partial') resume = callback;
      else callback();
    } }), { isTTY: outputTTY, columns: 80, rows: 24 });
    const caller = withCancel(ctx), running = runTerminal(app, { input, output }, caller.context);
    void running.catch(() => {});
    t.after(async () => {
      overflow.resolve(); releaseSummary.resolve(); releaseRetry.resolve(); caller.cancel(); resume?.(); input.destroy();
      try { await running.catch(() => {}); } finally { await app.close(ctx); }
    });
    const send = (line: string) => input.write(line + (inputTTY ? '\r' : '\n'));
    await until(() => text.includes('you>'));
    send('seed');
    await until(() => text.includes('Seed reply') && text.lastIndexOf('you>') > text.indexOf('Seed reply'));
    send('trigger overflow');
    await until(() => text.includes('Partial'));
    overflow.resolve();
    await projected.promise;
    await until(() => native.requests.length === 3);
    releaseSummary.resolve();
    if (slow) {
      await retry.promise;
      releaseRetry.resolve();
      await settled.promise;
      assert.ok(resume);
      assert.ok(!text.includes('Tail answer'), 'native settlement does not unblock the writer');
      const release = resume; resume = undefined; release();
    }
    if (failure) await assert.rejects(running, /The input ended without an answer\./);
    else {
      await until(() => text.includes('Tail answer') && text.lastIndexOf('you>') > text.indexOf('Tail answer'));
      if (scenario === 'retired attachment') {
        send('/new Target');
        await until(() => text.includes('Target (current)') && text.lastIndexOf('you>') > text.indexOf('Target (current)'));
        assert.ok(retired, 'the old attachment has a held native wait view');
        retired();
      }
      send('/quit');
      await running;
    }
    const notice = 'Summarizing older messages before replying.';
    const tail = failure ? 'error>' : 'Tail answer';
    assert.ok(text.includes(tail), text);
    if (failure) {
      assert.equal(problem?.code, 'Unanswered');
      assert.match(problem?.message ?? '', /ended without an answer \(model_error\)\.$/);
    }
    assert.equal(text.split('Partial').length - 1, 1, text);
    if (inputTTY && outputTTY && scenario !== 'retired attachment') {
      assert.ok(text.includes(`Partial\n${notice}\n`), text);
      assert.equal(text.split(notice).length - 1, 1);
      assert.ok(text.indexOf(notice) < text.indexOf(tail), text);
    } else assert.ok(!text.includes(notice), text);
    const { items } = await storage.scanSubmissions({ conversationId: rootId }, 16, undefined, ctx);
    assert.equal(items.length, 2);
    const receipt = items.reduce((latest, item) => item.id > latest.id ? item : latest);
    assert.equal(receipt.status, failure ? 'unanswered' : 'done');
    if (failure) assert.equal(receipt.status === 'unanswered' && receipt.reason, 'model_error');
  });
}

test('terminal-codemode: shows the committed program, live increments, and result before the reply', { timeout: 10000 }, async t => {
  const next = Promise.withResolvers<void>(), finish = Promise.withResolvers<void>(), answer = Promise.withResolvers<void>();
  const handoff = Promise.withResolvers<void>();
  const sandbox = new CodemodeSandbox({ memoryLimitBytes: 256 * 1024 * 1024 });
  const controls = '\x1b\x07\x9b\u202e\r';
  const escaped = '\\u001b\\u0007\\u009b\\u202e\\u000d';
  const code = `// gated program ${controls}\nawait tools.fixture_gated({ token: ["RAW", "ARGS"].join("_") });\n` +
    `try { await tools.fixture_fast({}); } catch {}\nreturn "SCRIPT_TEXT" + String.fromCharCode(27, 7, 155, 8238, 13) + "\\nRESULT_LINE\\n" + "r".repeat(5000) + "RESULT_" + "TAIL";\n` +
    `// ${'p'.repeat(5000)}SOURCE_TAIL`;
  let entered = false, childFinished = false, fastRan = false;
  const gated = defineTool({ name: 'fixture_gated', description: 'Controlled progress fixture', parameters: Type.Object({ token: Type.String() }),
    execute: async ({ token }, api, context) => {
      assert.equal(token, 'RAW_ARGS');
      entered = true;
      api.output(`FIRST_INCREMENT\t${controls}\n`);
      await api.details({ internal: 'HIDDEN_DETAILS' }, context);
      await awaitWithContext(next.promise, context);
      api.output(`SECOND_INCREMENT\n${'x'.repeat(20000)}PROGRESS_TAIL\n`);
      await api.details({ internal: 'HIDDEN_DETAILS_AGAIN' }, context);
      await awaitWithContext(finish.promise, context);
      childFinished = true;
      return { output: [] };
    } });
  const fast = defineTool({ name: 'fixture_fast', description: 'Fast failing child', parameters: Type.Object({}),
    execute: async () => { fastRan = true; return { isError: true, output: [{ type: 'text', text: 'Fast fixture failed' }] }; } });
  const native = fixture({ extensions: [defineExtension({ name: 'progress-fixture', tools: [gated, fast] }),
    createCodemodeExtension({ sandbox, models: false })], reply: (_request, n) => n === 1
      ? [{ calls: [{ id: 'script-call', name: 'codemode', arguments: { code } }] }]
      : [{ text: 'MODEL_ANSWER', gate: answer.promise }],
  });
  const open = Harness.open;
  t.mock.method(Harness, 'open', async (...args: Parameters<typeof open>) => {
    const harness = await open(...args), get = harness.conversation.bind(harness);
    harness.conversation = async (...args: Parameters<typeof get>) => {
      const conversation = await get(...args);
      if (!conversation) return;
      const watch = conversation.watch.bind(conversation);
      conversation.watch = async context => {
        const handle = await watch(context), start = handle.start.bind(handle);
        handle.start = listener => start(async (...update) => {
          const live = update[0].docs['pi.live'] as LiveState | undefined;
          // Model a coalesced watch across the fast call and parent settlement; keep the handoff frame.
          if (childFinished && live?.tools?.some(slot => slot.name === 'codemode')) return;
          await listener(...update);
          await listener(...update);
          if (childFinished && live?.run && !live.tools) handoff.resolve();
        });
        return handle;
      };
      return conversation;
    };
    return harness;
  });
  const app = await openApplication({ ...native, storage: new MemoryStorage() }, ctx);
  const caller = withCancel(ctx), input = new PassThrough();
  let text = '';
  const output = new Writable({ write(chunk, _encoding, callback) { text += chunk; callback(); } });
  const running = runTerminal(app, { input, output }, caller.context);
  void running.catch(() => {});
  t.after(async () => {
    next.resolve(); finish.resolve(); answer.resolve(); caller.cancel(); input.end();
    try { await running; } finally { try { await app.close(ctx); } finally { await sandbox.close(); } }
  });
  input.write('run a program\n');
  await until(() => text.includes('FIRST_INCREMENT'));
  assert.equal(entered, true);
  assert.equal(childFinished, false);
  const first = text;
  next.resolve();
  await until(() => text.includes('SECOND_INCREMENT'));
  assert.equal(childFinished, false);
  const second = text;
  finish.resolve();
  await until(() => native.requests.length === 2);
  assert.ok(childFinished && fastRan, 'real Codemode ran both native children');
  assert.equal(native.requests[1].ended, false, 'the model reply is still held');
  const result = native.requests[1].context.messages.findLast(message => message.role === 'toolResult');
  assert.ok(result?.role === 'toolResult' && !result.isError);
  assert.ok(result.content.some(part => part.type === 'text' && part.text.includes(`SCRIPT_TEXT${controls}\nRESULT_LINE`)));
  await handoff.promise;
  const whileReplyHeld = text;
  assert.doesNotMatch(whileReplyHeld, /agent> MODEL_ANSWER/);
  answer.resolve();
  await until(() => text.includes('MODEL_ANSWER'));
  input.write(`/open ${rootId}\n/quit\n`);
  await running;

  assert.deepEqual({ sourceWhileHeld: first.includes('codemode> program\n  // gated program'),
    resultBeforeReply: whileReplyHeld.includes(`  SCRIPT_TEXT${escaped}\n  RESULT_LINE\n`) &&
      /codemode> result \(ok\)\n[\s\S]*SCRIPT_TEXT[\s\S]*\nagent> MODEL_ANSWER/.test(text) },
    { sourceWhileHeld: true, resultBeforeReply: true }, 'missing terminal source/result despite real child progress and native result');
  assert.ok(first.includes(`  // gated program ${escaped}\n  await tools.fixture_gated`), first);
  assert.ok(first.includes(`  tool> fixture_gated running\n    FIRST_INCREMENT\\u0009\\u009b\\u202e\n`), first);
  assert.ok(second.includes('    SECOND_INCREMENT\n'), second);
  assert.doesNotMatch(second, /PROGRESS_TAIL|SCRIPT_TEXT\\u|MODEL_ANSWER/);
  assert.ok(text.includes(`  SCRIPT_TEXT${escaped}\n  RESULT_LINE\n`), text);
  for (const marker of ['// gated program', 'FIRST_INCREMENT', 'SECOND_INCREMENT', 'Script completed',
    'fixture_gated running', 'fixture_gated ok', 'fixture_fast error', 'codemode> result (ok)']) {
    assert.equal(text.split(marker).length - 1, 1, marker);
  }
  assert.doesNotMatch(text, /^(tool> (codemode|fixture_)| {2}tool> codemode)|fixture_fast (pending|running|ok)|RAW_ARGS|HIDDEN_DETAILS|SOURCE_TAIL|PROGRESS_TAIL|RESULT_TAIL|[\x07\x0d\x9b\u202e]/m);
  assert.ok(!text.replace(/\x1b\[[0-9;]*m/g, '').includes('\x1b'));
  assert.ok(text.length < 15000, 'new terminal output is bounded');
  assert.equal(text.split('MODEL_ANSWER').length - 1, 2, 'idle reopen replays the answer, not the program');
});

for (const releaseLate of [false, true]) test(`terminal-codemode: ${releaseLate
  ? 'late watch frames do not replay either saved script or regress its status'
  : 'buffered quit preserves the saved program and result with the watch held'}`, { timeout: 10000 }, async t => {
  const release = Promise.withResolvers<void>(), caughtUp = Promise.withResolvers<void>();
  let held = false, delivered = false, staleRunning = false;
  const open = Harness.open;
  t.mock.method(Harness, 'open', async (...args: Parameters<typeof open>) => {
    const harness = await open(...args), get = harness.conversation.bind(harness);
    harness.conversation = async (...args: Parameters<typeof get>) => {
      const conversation = await get(...args);
      if (!conversation) return;
      const watch = conversation.watch.bind(conversation);
      conversation.watch = async context => {
        const handle = await watch(context), start = handle.start.bind(handle);
        handle.start = listener => start(async (...update) => {
          held = true;
          await release.promise;
          delivered = true;
          const [frame] = update;
          const live = frame.docs['pi.live'] as LiveState | undefined;
          if (live?.nestedTools?.some(slot => slot.name === 'fixture_value' && slot.status === 'running')) staleRunning = true;
          await listener(...update);
          if (!live?.run && frame.entries.at(-1)?.model?.some(message => message.role === 'assistant' &&
              message.content.some(part => part.type === 'text' && part.text === 'FOREGROUND_REPLY_B'))) caughtUp.resolve();
        });
        return handle;
      };
      return conversation;
    };
    return harness;
  });
  const sandbox = new CodemodeSandbox({ memoryLimitBytes: 256 * 1024 * 1024 });
  const value = defineTool({ name: 'fixture_value', description: 'Result fixture', parameters: Type.Object({ label: Type.String() }),
    execute: async ({ label }) => ({ output: [{ type: 'text', text: `SAVED_SCRIPT_${label}` }] }) });
  const native = fixture({ extensions: [defineExtension({ name: 'value', tools: [value] }),
    createCodemodeExtension({ sandbox, models: false })], reply: (_request, n) => {
      const label = n <= 2 ? 'A' : 'B';
      const code = `// foreground program ${label}\nreturn await tools.fixture_value({ label: '${label}' });`;
      return n % 2 ? [{ calls: [{ id: 'foreground-call', name: 'codemode', arguments: { code } }] }]
        : [{ text: `FOREGROUND_REPLY_${label}` }];
    },
  });
  const storage = new MemoryStorage();
  const app = await openApplication({ ...native, storage }, ctx);
  const caller = withCancel(ctx), input = new PassThrough();
  let text = '';
  const output = new Writable({ write(chunk, _encoding, callback) { text += chunk; callback(); } });
  const running = runTerminal(app, { input, output }, caller.context);
  void running.catch(() => {});
  t.after(async () => {
    caller.cancel(); release.resolve(); input.end();
    try { await running; } finally { try { await app.close(ctx); } finally { await sandbox.close(); } }
  });
  input.write(releaseLate ? 'run foreground A\nrun foreground B\n' : 'run foreground A\n/quit\n');
  if (releaseLate) {
    await until(() => text.includes('FOREGROUND_REPLY_B'));
    assert.ok(held && !delivered, 'the watch did not deliver the reply');
    release.resolve();
    await caughtUp.promise;
    assert.ok(staleRunning, 'the watch delivered a stale running frame');
    input.write('/quit\n');
  }
  await running;
  if (!releaseLate) assert.ok(held && !delivered, 'Terminal returned before the native watch called Genu');
  assert.equal(input.writableEnded, false, 'stdin stayed open');
  assert.match(text, new RegExp(`agent> FOREGROUND_REPLY_${releaseLate ? 'B' : 'A'}\n[\\s\\S]*\\/quit\n$`));
  const labels = releaseLate ? ['A', 'B'] : ['A'];
  if (releaseLate) assert.ok(text.indexOf('agent> FOREGROUND_REPLY_A') < text.indexOf('// foreground program B'), text);
  const { items: receipts } = await storage.scanSubmissions({ conversationId: rootId }, 16, undefined, ctx);
  assert.equal(receipts.length, labels.length);
  for (const [index, label] of labels.entries()) {
    const receipt = receipts[index];
    assert.ok(receipt?.type === 'input' && receipt.status === 'done');
    const { items: entries } = await storage.scanEntries({ conversationId: rootId, minEntryId: receipt.entry, maxEntryId: receipt.answer }, 16, undefined, ctx);
    assert.ok(entries.some(entry => entry.model?.some(message => message.role === 'toolResult' && message.toolName === 'codemode' &&
      !message.isError && message.content.some(part => part.type === 'text' && part.text.includes(`SAVED_SCRIPT_${label}`)))), 'real saved Codemode result');
    const ordered = [`// foreground program ${label}`, `SAVED_SCRIPT_${label}`, `agent> FOREGROUND_REPLY_${label}`];
    for (const marker of ordered) assert.equal(text.split(marker).length - 1, 1, `${marker}:\n${text}`);
    assert.ok(ordered.every((marker, position) => !position || text.indexOf(marker) > text.indexOf(ordered[position - 1])), text);
  }
  for (const marker of ['codemode> program', 'codemode> result (ok)', 'fixture_value ok']) {
    assert.equal(text.split(marker).length - 1, labels.length, `${marker}:\n${text}`);
  }
  assert.doesNotMatch(text, /fixture_value (pending|running|done)/);
});

test('terminal-codemode: a compacted watch frame recovers the cut script before the reply', { timeout: 10000 }, async t => {
  const postCut = Promise.withResolvers<void>(), reply = Promise.withResolvers<void>();
  const open = Harness.open;
  t.mock.method(Harness, 'open', async (...[storage, options, context]: Parameters<typeof open>) => {
    const harness = await open(storage, { ...options,
      settings: { compaction: { reserveTokens: 15360, keepRecentTokens: 512, backgroundTokens: 0 } },
    }, context);
    const get = harness.conversation.bind(harness);
    harness.conversation = async (...args: Parameters<typeof get>) => {
      const conversation = await get(...args);
      if (!conversation) return;
      const watch = conversation.watch.bind(conversation);
      conversation.watch = async context => {
        const handle = await watch(context), start = handle.start.bind(handle);
        handle.start = listener => start(async (...update) => {
          const [frame] = update;
          // Drop the pre-cut frames as an overloaded watch can. Keep the actual native compacted frame.
          const head = frame.entries[0];
          if (head?.head === undefined) return;
          assert.equal(head.kind, 'pi.compaction');
          assert.equal(frame.entries[1]?.id, head.head);
          await listener(...update);
          postCut.resolve();
        });
        return handle;
      };
      return conversation;
    };
    return harness;
  });
  const sandbox = new CodemodeSandbox({ memoryLimitBytes: 256 * 1024 * 1024 });
  const native = fixture({ extensions: [createCodemodeExtension({ sandbox, models: false })], reply: (_request, n) => {
    if (n === 3) return [{ text: 'Compact fixture summary' }];
    if (n === 4) return [{ text: 'CUT_REPLY', gate: reply.promise }];
    const label = n === 1 ? 'A' : 'B';
    const code = `// cut program ${label}\nreturn "CUT_RESULT_" + "${label}"${n === 2 ? ' + "x".repeat(6000)' : ''};`;
    return [{ calls: [{ id: `cut-${label}`, name: 'codemode', arguments: { code } }] }];
  } });
  const storage = new MemoryStorage();
  const app = await openApplication({ ...native, storage }, ctx);
  const caller = withCancel(ctx), input = new PassThrough();
  let text = '';
  const output = new Writable({ write(chunk, _encoding, callback) { text += chunk; callback(); } });
  const running = runTerminal(app, { input, output }, caller.context);
  void running.catch(() => {});
  t.after(async () => {
    reply.resolve(); caller.cancel(); input.end();
    try { await running; } finally { try { await app.close(ctx); } finally { await sandbox.close(); } }
  });
  input.write('run until compaction\n');
  await postCut.promise;
  await until(() => native.requests.length === 4);
  const { items: entries } = await storage.scanEntries({ conversationId: rootId }, 32, undefined, ctx);
  const head = entries.find(entry => entry.kind === 'pi.compaction');
  const result = (callId: string) => entries.find(entry => entry.model?.some(message =>
    message.role === 'toolResult' && message.toolCallId === callId && message.toolName === 'codemode' && !message.isError));
  const a = result('cut-A'), b = result('cut-B');
  assert.ok(head?.head && a && b && a.id < head.head && head.head < b.id && b.id < head.id,
    'the native cut hides A and retains B; the marker was appended after both results');
  const beforeReply = text;
  assert.doesNotMatch(beforeReply, /agent> CUT_REPLY/);
  reply.resolve();
  await until(() => text.includes('agent> CUT_REPLY'));
  input.write('/quit\n');
  await running;
  assert.equal(native.requests.length, 4);
  const scripts = ['// cut program A', 'CUT_RESULT_A', '// cut program B', 'CUT_RESULT_B'];
  for (const marker of [...scripts, 'agent> CUT_REPLY']) assert.equal(text.split(marker).length - 1, 1, marker);
  const offsets = scripts.map(marker => beforeReply.indexOf(marker));
  assert.ok(offsets.every((offset, index) => offset >= 0 && (!index || offset > offsets[index - 1])),
    'both programs and results appear in saved order while the reply is held');
});

test('terminal-codemode: an unsupported call stays on the generic tool path when off', { timeout: 10000 }, async t => {
  const { text } = await terminal(t, (_request, n) => n === 1
    ? [{ calls: [{ id: 'unsupported', name: 'codemode', arguments: { code: '// unsupported program' } }] }]
    : [{ text: 'UNSUPPORTED_REPLY' }], 'unsupported call\n/quit\n');
  assert.match(text, /tool> codemode done\n[\s\S]*agent> UNSUPPORTED_REPLY/);
  assert.doesNotMatch(text, /codemode>|unsupported program/);
});

test('terminal-codemode: an installed tool not offered to the saved agent stays generic', { timeout: 10000 }, async t => {
  const sandbox = new CodemodeSandbox({ memoryLimitBytes: 256 * 1024 * 1024 });
  t.after(() => sandbox.close());
  const native = fixture({ extensions: [createCodemodeExtension({ sandbox, models: false })], reply: (_request, n) => n === 1
    ? [{ calls: [{ id: 'unoffered', name: 'codemode', arguments: { code: '// unoffered program' } }] }]
    : [{ text: 'UNOFFERED_REPLY' }] });
  const app = await openApplication({ ...native, storage: new MemoryStorage(), agent: { ...native.agent, modelTools: [] } }, ctx);
  t.after(() => app.close(ctx));
  const input = new PassThrough();
  let text = '';
  const output = new Writable({ write(chunk, _encoding, callback) { text += chunk; callback(); } });
  const running = runTerminal(app, { input, output }, ctx);
  input.end('unoffered call\n/quit\n');
  await running;
  assert.doesNotMatch(text, /codemode>|unoffered program|Tool codemode is not available/);
  assert.match(text, /tool> codemode done\n[\s\S]*agent> UNOFFERED_REPLY/);
});

test('terminal-codemode: an offered tool that fails to resolve keeps its program and error', { timeout: 10000 }, async t => {
  const open = Harness.open;
  let harness: Harness;
  t.mock.method(Harness, 'open', async (...args: Parameters<typeof open>) => harness = await open(...args));
  const sandbox = new CodemodeSandbox({ memoryLimitBytes: 256 * 1024 * 1024 });
  t.after(() => sandbox.close());
  const native = fixture({ extensions: [createCodemodeExtension({ sandbox, models: false })], reply: async (_request, n) => {
    if (n !== 1) return [{ text: 'UNRESOLVED_REPLY' }];
    const conversation = await harness.conversation(rootId, ctx);
    assert.ok(conversation);
    // The request already offered Codemode. The tool task resolves the new selection.
    await conversation.configure({ modelTools: [] }, ctx);
    return [{ calls: [{ id: 'unresolved', name: 'codemode', arguments: { code: '// unresolved program' } }] }];
  } });
  const storage = new MemoryStorage();
  const app = await openApplication({ ...native, storage }, ctx);
  t.after(() => app.close(ctx));
  const input = new PassThrough();
  let text = '';
  const output = new Writable({ write(chunk, _encoding, callback) { text += chunk; callback(); } });
  const running = runTerminal(app, { input, output }, ctx);
  input.end('unresolved call\n/quit\n');
  await running;

  const { items } = await storage.scanEntries({ conversationId: rootId, order: 'ascending' }, 16, undefined, ctx);
  const parent = items.find(AssistantEntry.is);
  const result = items.find(ToolResultEntry.is);
  assert.ok(parent?.byTaskId !== undefined && result?.byTaskId !== undefined);
  assert.notEqual(result.byTaskId, parent.byTaskId, 'the native tool task wrote the result, not the generation');
  assert.ok(result.data.diagnostics.some(({ code }) => code === 'tool_unavailable'));
  assert.match(text, /codemode> program\n  \/\/ unresolved program\n[\s\S]*codemode> result \(error\)\n[\s\S]*Tool codemode is not available[\s\S]*agent> UNRESOLVED_REPLY/);
  assert.doesNotMatch(text, /^tool> codemode/m);
});

test('S2 output-drain: slow successful output preserves the final answer before normal return', { timeout: 10000 }, async t => {
  const native = fixture({ reply: () => [{ text: 'FINAL_ANSWER_MUST_SURVIVE' }] });
  const app = await openApplication({ ...native, storage: new MemoryStorage() }, ctx);
  const input = new PassThrough();
  let text = '', stops = 0;
  let closing: Promise<void> | undefined;
  const output = new Writable({ write(chunk, _encoding, callback) {
    setTimeout(() => { text += chunk; callback(); }, 15);
  } });
  const running = runTerminal(app, { input, output }, ctx, () => { stops++; closing = app.close(ctx); });
  t.after(async () => { try { await running; } finally { await (closing ?? app.close(ctx)); } });
  input.end('ordinary input\n/quit\n');
  await running;
  assert.match(text, /agent> FINAL_ANSWER_MUST_SURVIVE\nyou> \/quit\n/);
  assert.equal(native.requests.length, 1);
  assert.equal(stops, 1);
  assert.equal(output.writableEnded, false);
  assert.equal(output.destroyed, false);
  assert.equal(output.listenerCount('error'), 0);
});

for (const lateFailure of [false, true]) {
  test(`S2 output-drain: cancellation during normal drain returns before one held callback; late ${lateFailure ? 'error' : 'success'} retires it`, { timeout: 10000 }, async t => {
    const native = fixture({ reply: () => [{ text: 'QUEUED_FINAL_ANSWER' }] });
    const app = await openApplication({ ...native, storage: new MemoryStorage() }, ctx);
    const caller = withCancel(ctx), input = new PassThrough(), stopped = Promise.withResolvers<void>();
    let held: ((error?: Error | null) => void) | undefined;
    let writes = 0, stops = 0, returned = false, resultError: unknown;
    let closing: Promise<void> | undefined;
    const output = new Writable({ write(_chunk, _encoding, callback) { writes++; held = callback; } });
    const listeners = [process.listenerCount('SIGINT'), process.listenerCount('SIGTERM')];
    const run = runTerminal(app, { input, output }, caller.context, () => {
      stops++; closing = app.close(ctx); stopped.resolve();
    });
    const settled = run.then(() => { returned = true; }, error => { returned = true; resultError = error; });
    t.after(async () => { caller.cancel(); held?.(); await settled; await (closing ?? app.close(ctx)); });
    input.end('ordinary input\n/quit\n');
    await stopped.promise;
    await closing;
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(native.requests.length, 1);
    assert.equal(native.requests[0].ended, true, 'normal exit follows the completed native answer');
    assert.equal(returned, false, 'expected Host closure must not cancel the normal output drain');
    assert.equal(caller.context.abortSignal!.aborted, false);
    assert.equal(writes, 1);
    caller.cancel();
    await until(() => returned, 500);
    assert.equal(resultError, undefined);
    assert.equal(stops, 1);
    assert.deepEqual([process.listenerCount('SIGINT'), process.listenerCount('SIGTERM')], listeners);
    assert.equal(output.listenerCount('error'), 1, 'only the held physical write keeps an error guard');
    const callback = held; held = undefined;
    callback!(lateFailure ? Object.assign(new Error('late drain EPIPE'), { code: 'EPIPE' }) : undefined);
    await until(() => output.listenerCount('error') === 0);
    assert.equal(writes, 1, 'cancelled queued prints must not need a second callback release');
    assert.equal(resultError, undefined);
    assert.equal(output.writableEnded, false);
    if (!lateFailure) assert.equal(output.destroyed, false);
  });
}

for (const failureSource of ['output', 'client']) {
  test(`S2 output-drain: ${failureSource} failure interrupts normal drain and preserves error identity`, { timeout: 10000 }, async t => {
    const app = await openApplication({ ...fixture({ reply: () => [{ text: 'QUEUED_FINAL_ANSWER' }] }), storage: new MemoryStorage() }, ctx);
    const caller = withCancel(ctx), input = new PassThrough(), stopped = Promise.withResolvers<void>();
    const closed = Promise.withResolvers<ClientEnd>(), failure = new Error(`${failureSource} drain fixture`);
    if (failureSource === 'client') {
      const attach = app.attach.bind(app);
      t.mock.method(app, 'attach', async (...args: Parameters<typeof attach>) => ({ ...await attach(...args), closed: closed.promise }));
    }
    let held: ((error?: Error | null) => void) | undefined;
    let closing: Promise<void> | undefined, returned = false, resultError: unknown, writes = 0;
    const output = new Writable({ write(_chunk, _encoding, callback) { writes++; held = callback; } });
    const run = runTerminal(app, { input, output }, caller.context, () => { closing = app.close(ctx); stopped.resolve(); });
    const settled = run.then(() => { returned = true; }, error => { returned = true; resultError = error; });
    t.after(async () => { caller.cancel(); held?.(); closed.resolve({ reason: 'detached' }); await settled; await (closing ?? app.close(ctx)); });
    input.end('ordinary input\n/quit\n');
    await stopped.promise;
    await closing;
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(returned, false, 'the normal drain waits for the held output');
    if (failureSource === 'output') { const callback = held; held = undefined; callback!(failure); }
    else closed.resolve({ reason: 'failed', error: failure });
    await until(() => returned, 500);
    assert.equal(resultError, failure);
    held?.(); held = undefined;
    await until(() => output.listenerCount('error') === 0);
    assert.equal(writes, 1, 'failure retires queued prints without forwarding another write');
    assert.equal(output.writableEnded, false);
    if (failureSource === 'client') assert.equal(output.destroyed, false);
  });
}

test('S2 output-drain: normal stop notifier failure retires output without joining its callback', { timeout: 10000 }, async t => {
  const app = await openApplication({ ...fixture(), storage: new MemoryStorage() }, ctx);
  const caller = withCancel(ctx), input = new PassThrough();
  const failure = new Error('normal stop notifier fixture');
  let held: (() => void) | undefined, returned = false, resultError: unknown;
  const output = new Writable({ write(_chunk, _encoding, callback) { held = callback; } });
  const run = runTerminal(app, { input, output }, caller.context, () => { throw failure; });
  const settled = run.then(() => { returned = true; }, error => { returned = true; resultError = error; });
  t.after(async () => { caller.cancel(); held?.(); await settled; await app.close(ctx); });
  input.end('/quit\n');
  await until(() => returned, 500);
  assert.equal(resultError, failure);
  assert.equal(output.listenerCount('error'), 1);
  held!(); held = undefined;
  await until(() => output.listenerCount('error') === 0);
  assert.equal(output.writableEnded, false);
  assert.equal(output.destroyed, false);
});

test('S2 terminal: create, list and open stay local; activation replays once and clears presentation', { timeout: 12000 }, async t => {
  const native = fixture({ reply: () => [{ text: 'SAVED_ROOT_ANSWER' }] });
  const app = await openApplication({ ...native, storage: new MemoryStorage() }, ctx);
  const input = new PassThrough();
  let text = '';
  const output = new Writable({ write(chunk, _encoding, callback) { text += chunk; callback(); } });
  const running = runTerminal(app, { input, output }, ctx);
  t.after(async () => { if (!input.writableEnded) input.end('/quit\n'); try { await running; } finally { await app.close(ctx); } });
  input.write('remember root\n/new Second title\n');
  await until(() => app.defaultConversationId !== rootId && text.includes('Second title (current)'));
  const secondId = app.defaultConversationId;
  assert.equal(text.split('SAVED_ROOT_ANSWER').length - 1, 1, 'an empty Conversation has no invented answer');
  const peer = await app.attach(rootId, () => {}, ctx);
  const third = await peer.create('Other client', () => {}, ctx);
  input.write('/list\n');
  await until(() => text.includes(`${third.conversationId}: Other client`));
  const list = text.slice(text.indexOf('you> /list'));
  assert.match(list, new RegExp(`${secondId}: Second title \\(current\\)`));
  assert.ok(!list.includes(`${third.conversationId}: Other client (current)`), 'current belongs to this Terminal, not startup selection');
  await third.detach();
  input.write(`/open ${rootId}\n`);
  await until(() => text.split('SAVED_ROOT_ANSWER').length - 1 === 2);
  input.write(`/open ${rootId}\n`);
  await until(() => text.split('SAVED_ROOT_ANSWER').length - 1 === 3);
  input.write('/new\n');
  await until(() => text.includes('Untitled (current)') && app.defaultConversationId !== rootId);
  input.end('/quit\n');
  await running;
  assert.equal(text.split('SAVED_ROOT_ANSWER').length - 1, 3, 'each activated root replays only its latest answer once');
  assert.equal(native.requests.length, 1);
  assert.match(JSON.stringify(native.requests[0].context.messages), /remember root/);
  assert.doesNotMatch(JSON.stringify(native.requests), /\/new|\/list|\/open|\/quit|Second title|Other client/);
  assert.equal(output.writableEnded, false);
  assert.equal(output.destroyed, false);
});

test('S2 terminal: malformed and future commands never become model input; precommit failure keeps source usable', { timeout: 12000 }, async t => {
  const commands = ['/unknown', '/rename 1', '/delete 1', '/open', '/open 0', '/open 01', '/open +1',
    '/open -1', '/open 1.0', '/open 1e0', '/open 9007199254740992', '/open 1 extra', '/list extra', '/quit extra',
    '/new unsafe\u001btitle', '/new unsafe\u202etitle', '/new unsafe\t', '/open 999999'];
  const { text, native } = await terminal(t, () => [{ text: 'SOURCE_STILL_USABLE' }], `${commands.join('\n')}\nordinary input\n/quit\n`);
  assert.equal(native.requests.length, 1);
  assert.match(JSON.stringify(native.requests[0].context.messages), /ordinary input/);
  assert.doesNotMatch(JSON.stringify(native.requests), /\/open|\/new|\/list|\/rename|\/delete|unsafe|\/unknown/);
  assert.equal(text.split('error> ').length - 1, commands.length);
  assert.match(text, /ConversationNotFound/);
  assert.match(text, /agent> SOURCE_STILL_USABLE/);
  assert.ok(!text.includes('\u001btitle') && !text.includes('\u202etitle'));
});

test('S2 terminal: stale source observation and closure cannot print or cancel activated replacement', { timeout: 10000 }, async t => {
  const native = fixture();
  const app = await openApplication({ ...native, storage: new MemoryStorage() }, ctx);
  const staleClosed = Promise.withResolvers<ClientEnd>();
  let oldObserve: ((view: View) => void) | undefined, oldView: View | undefined;
  const attach = app.attach.bind(app);
  t.mock.method(app, 'attach', async (...args: Parameters<typeof attach>) => {
    oldObserve = args[1];
    const client = await attach(args[0], view => { oldView = view; args[1](view); }, args[2]);
    return { ...client, closed: staleClosed.promise };
  });
  const input = new PassThrough();
  let text = '';
  const output = new Writable({ write(chunk, _encoding, callback) { text += chunk; callback(); } });
  const running = runTerminal(app, { input, output }, ctx);
  t.after(async () => {
    if (!input.writableEnded) input.end('/quit\n');
    staleClosed.resolve({ reason: 'detached' });
    try { await running; } finally { await app.close(ctx); }
  });
  input.write('/new Target\n');
  await until(() => text.includes('Target (current)'));
  assert.ok(oldObserve && oldView);
  oldObserve({ ...oldView, problem: { code: 'STALE', message: 'STALE_SOURCE' } });
  staleClosed.resolve({ reason: 'failed', error: new Error('STALE_CLOSED') });
  input.write('target input\n');
  await until(() => text.includes('agent> fixture answer'));
  input.end('/quit\n');
  await running;
  assert.doesNotMatch(text, /STALE/);
  assert.equal(native.requests.length, 1);
});

test('S2 terminal: unknown failure after committed activation stops without trusting native diagnostic fields', { timeout: 10000 }, async t => {
  const app = await openApplication({ ...fixture(), storage: new MemoryStorage() }, ctx);
  const failure = Object.assign(new Error('SYNTHETIC_NATIVE_SECRET'), { code: 'InvalidInput', mutation: 'none', selection: { state: 'unchanged' } });
  const attach = app.attach.bind(app);
  let replacementId: number | undefined, stops = 0;
  let closing: Promise<void> | undefined;
  t.mock.method(app, 'attach', async (...args: Parameters<typeof attach>) => {
    const source = await attach(...args);
    return { ...source, open: async (...openArgs: Parameters<typeof source.open>) => {
      const replacement = await source.open(...openArgs);
      replacementId = replacement.conversationId;
      throw failure;
    } };
  });
  let text = '';
  const input = new PassThrough();
  const running = runTerminal(app, { input, output: new Writable({ write(chunk, _encoding, callback) { text += chunk; callback(); } }) }, ctx,
    () => { stops++; closing = app.close(ctx); });
  t.after(async () => { input.end(); await (closing ?? app.close(ctx)); });
  input.end(`/open ${rootId}\nnot submitted\n`);
  await assert.rejects(running, error => error === failure);
  assert.equal(replacementId, rootId);
  assert.equal(stops, 1);
  assert.doesNotMatch(text, /SYNTHETIC_NATIVE_SECRET|error> InvalidInput|you> not submitted/);
});

test('S2 terminal: stop notifies owner before blocked command joins; notifier failure does not skip cleanup', { timeout: 10000 }, async t => {
  const app = await openApplication({ ...fixture(), storage: new MemoryStorage() }, ctx);
  const caller = withCancel(ctx), entered = Promise.withResolvers<void>(), release = Promise.withResolvers<void>();
  const notifierError = new Error('stop fixture');
  const attach = app.attach.bind(app);
  let detachStarted = false, detached = false, stops = 0;
  t.mock.method(app, 'attach', async (...args: Parameters<typeof attach>) => {
    const source = await attach(...args);
    return { ...source,
      open: async (...openArgs: Parameters<typeof source.open>) => { entered.resolve(); await release.promise; return source.open(...openArgs); },
      detach: async () => { detachStarted = true; await source.detach(); detached = true; },
    };
  });
  const input = new PassThrough(), output = new PassThrough();
  const running = runTerminal(app, { input, output }, caller.context, () => {
    stops++;
    assert.equal(detachStarted, false);
    release.resolve();
    throw notifierError;
  });
  t.after(async () => { release.resolve(); caller.cancel(); input.end(); await running.catch(() => {}); await app.close(ctx); });
  input.write(`/open ${rootId}\n`);
  await entered.promise;
  caller.cancel();
  await assert.rejects(running, error => error === notifierError);
  assert.equal(stops, 1);
  assert.equal(detached, true);
  assert.equal(output.writableEnded, false);
  assert.equal(output.listenerCount('error'), 0);
});

test('S2 terminal: EOF during a native model wait notifies owner without waiting for the model', { timeout: 10000 }, async t => {
  const release = Promise.withResolvers<void>();
  const native = fixture({ reply: () => [{ text: 'partial', delay: 1 }, { text: 'finished', gate: release.promise }] });
  const app = await openApplication({ ...native, storage: new MemoryStorage() }, ctx);
  const input = new PassThrough(), output = new PassThrough();
  let stops = 0;
  const running = runTerminal(app, { input, output }, ctx, () => { stops++; });
  t.after(async () => { release.resolve(); input.end(); try { await running; } finally { await app.close(ctx); } });
  input.write('work\n');
  await until(() => native.requests.length === 1);
  input.end();
  await running;
  assert.equal(stops, 1);
  assert.equal(native.requests[0].ended, false, 'standalone Terminal detaches without aborting durable work');
  assert.equal(native.requests[0].signal.aborted, false);
  assert.equal(output.writableEnded, false);
});

async function s3Terminal(t: TestContext, options: FixtureOptions = {}) {
  const native = fixture(options), storage = new MemoryStorage();
  const app = await openApplication({ ...native, storage }, ctx);
  const input = new PassThrough(), caller = withCancel(ctx);
  let text = '', running: Promise<void> | undefined, stops = 0;
  const output = new Writable({ write(chunk, _encoding, callback) { text += chunk; callback(); } });
  t.after(async () => { caller.cancel(); input.end(); await running?.catch(() => {}); await app.close(ctx); });
  return { app, native, storage, input, output, caller, text: () => text, stops: () => stops,
    start() { running = runTerminal(app, { input, output }, caller.context, () => { stops++; }); void running.catch(() => {}); return running; } };
}

async function s3Target(app: Awaited<ReturnType<typeof openApplication>>, title = 'Target title') {
  const peer = await app.attach(rootId, () => {}, ctx);
  const target = await peer.create(title, () => {}, ctx);
  const id = target.conversationId;
  const back = await target.open(rootId, () => {}, ctx);
  await back.detach();
  return id;
}

test('S3 terminal: all five operations share SQLite history and keep commands and actual confirmation out of model input', { timeout: 12000 }, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'genu-s3-terminal-'));
  const { openNodeSqliteStorage } = await import('@earendil-works/pi-durable/storage/sqlite/node');
  const storage = await openNodeSqliteStorage(join(directory, 'state.sqlite'));
  const native = fixture({ reply: (_request, n) => [{ text: `S3_ANSWER_${n}` }] });
  const app = await openApplication({ ...native, storage }, ctx);
  const input = new PassThrough(), caller = withCancel(ctx);
  let text = '';
  const output = new Writable({ write(chunk, _encoding, callback) { text += chunk; callback(); } });
  const running = runTerminal(app, { input, output }, caller.context);
  void running.catch(() => {});
  t.after(async () => {
    caller.cancel(); input.end();
    try { await running; } finally { try { await app.close(ctx); } finally { await rm(directory, { recursive: true, force: true }); } }
  });
  input.write('root ordinary\n/new First title\n');
  await until(() => text.includes('First title (current)'));
  const first = app.defaultConversationId;
  input.write('first ordinary\n/new Second title\n');
  await until(() => text.includes('Second title (current)'));
  const second = app.defaultConversationId;
  const agent = await storage.findDocument({ kind: 'pi.agent', scope: { kind: 'conversation', conversationId: first } }, 'current', ctx);
  assert.ok(agent);
  const beforeRename = { agent: await storage.document(agent.id, 'current', ctx), entries: await storage.scanEntries({ conversationId: first }, 256, undefined, ctx) };
  input.write(`/rename ${first} Renamed "safe" title\n/list\n`);
  await until(() => text.includes(`${first}: Renamed "safe" title`) && text.includes('you> /list'));
  assert.equal(app.defaultConversationId, second, 'rename never changes selection');
  assert.deepEqual({ agent: await storage.document(agent.id, 'current', ctx), entries: await storage.scanEntries({ conversationId: first }, 256, undefined, ctx) }, beforeRename);
  input.write(`/open ${first}\nfirst followup\n/open ${second}\n`);
  await until(() => text.includes('S3_ANSWER_3') && app.defaultConversationId === second);
  const retained = { agent: await storage.document(agent.id, 'current', ctx), entries: await storage.scanEntries({ conversationId: first }, 256, undefined, ctx) };
  input.write(`/delete ${first}\n`);
  await until(() => text.includes('confirm>'));
  const warning = `Logical delete Conversation ${first} ${JSON.stringify('Renamed "safe" title')}? It will leave normal use. Its title and history remain in saved data. This does not erase data. Type DELETE ${first} to confirm, or press Enter to cancel.`;
  assert.ok(text.includes(warning), text);
  assert.ok(text.indexOf(warning) < text.indexOf('confirm>'), 'warning precedes confirmation prompt');
  input.write(`DELETE ${first}\n/list\n/open ${first}\nsecond ordinary\n/quit\n`);
  await running;
  assert.ok(text.includes(`Logically deleted Conversation ${first}. Its title and history remain in saved data.`));
  assert.match(text, /ConversationDeleted/);
  assert.deepEqual({ agent: await storage.document(agent.id, 'current', ctx), entries: await storage.scanEntries({ conversationId: first }, 256, undefined, ctx) }, retained);
  assert.ok(await storage.conversation(first, ctx), 'logical deletion does not erase the native record');
  assert.equal(app.defaultConversationId, second);
  const peer = await app.attach(second, () => {}, ctx);
  assert.equal((await peer.list(ctx)).some(row => row.id === first), false);
  await peer.detach();
  assert.equal(native.requests.length, 4);
  assert.match(JSON.stringify(native.requests[2].context.messages), /first ordinary/);
  assert.match(JSON.stringify(native.requests[2].context.messages), /S3_ANSWER_2/);
  assert.doesNotMatch(JSON.stringify(native.requests[2].context.messages), /root ordinary/);
  const requests = JSON.stringify(native.requests.map(request => request.context.messages));
  assert.doesNotMatch(requests, /\/new|\/list|\/open|\/rename|\/delete|\/quit|DELETE |Logical delete|Logically deleted|ConversationDeleted|First title|Second title|Renamed|confirm>/);
  assert.equal(output.writableEnded, false);
  assert.equal(output.destroyed, false);
});

test('S3 terminal: strict rename/delete syntax and controls stay local; valid rename preserves internal spaces', { timeout: 10000 }, async t => {
  const s = await s3Terminal(t);
  const malformed = ['/rename', '/rename 1', '/rename 01 Name', '/rename 0 Name', '/rename +1 Name',
    '/rename -1 Name', '/rename 1.0 Name', '/rename 1e0 Name', '/rename 9007199254740992 Name',
    '/rename 1 unsafe\u001btitle', '/rename 1 unsafe\u202etitle', '/rename 1 unsafe\t',
    '/delete', '/delete 0', '/delete 01', '/delete +1', '/delete 1.0', '/delete 1e0',
    '/delete 9007199254740992', '/delete 1 extra', '/delete 1\u202e'];
  const running = s.start();
  s.input.end(`${malformed.join('\n')}\n/rename 1   Valid  title   \n/rename 999999 Missing\n/delete 999999\nordinary only\n/quit\n`);
  await running;
  assert.equal(s.text().split('error> ').length - 1, malformed.length + 2);
  assert.match(s.text(), /conversation> 1: Valid  title/);
  assert.match(s.text(), /ConversationNotFound/);
  assert.match(s.text(), /Conversation 999999 is unavailable/);
  assert.doesNotMatch(s.text(), /Logical delete Conversation|confirm>/);
  assert.ok(!s.text().includes('\u001btitle') && !s.text().includes('\u202etitle'));
  assert.equal(s.native.requests.length, 1);
  assert.doesNotMatch(JSON.stringify(s.native.requests), /\/rename|\/delete|Valid|unsafe|Missing|999999/);
});

test('S3 terminal: wrong, empty and unsafe confirmation is consumed once, never submitted or deleted', { timeout: 10000 }, async t => {
  for (const confirmation of ['', 'delete ID', 'DELETE ID ', ' DELETE ID', 'DELETE 999999', '/new Injected', 'DELETE ID\u001b']) {
    const s = await s3Terminal(t), id = await s3Target(s.app);
    let calls = 0;
    const attach = s.app.attach.bind(s.app);
    t.mock.method(s.app, 'attach', async (...args: Parameters<typeof attach>) => {
      const client = await attach(...args);
      return { ...client, delete: (...args: Parameters<typeof client.delete>) => { calls++; return client.delete(...args); } };
    });
    const running = s.start();
    s.input.end(`/delete ${id}\n${confirmation.replace('ID', String(id))}\n/quit\n`);
    await running;
    assert.equal(calls, 0, JSON.stringify(confirmation));
    assert.match(s.text(), /Logical deletion cancelled/);
    assert.doesNotMatch(s.text(), /Logically deleted|Injected \(current\)/);
    assert.equal(s.native.requests.length, 0);
    const peer = await s.app.attach(rootId, () => {}, ctx);
    assert.ok((await peer.list(ctx)).some(row => row.id === id));
    await peer.detach();
    assert.equal(s.app.defaultConversationId, rootId);
    await s.app.close(ctx);
  }
});

for (const ending of ['buffered EOF', 'live EOF', 'caller', 'SIGINT']) {
  test(`S3 terminal: ${ending} during confirmation stops without calling delete`, { timeout: 10000 }, async t => {
    const s = await s3Terminal(t), id = await s3Target(s.app);
    let calls = 0;
    const attach = s.app.attach.bind(s.app);
    t.mock.method(s.app, 'attach', async (...args: Parameters<typeof attach>) => {
      const client = await attach(...args);
      return { ...client, delete: (...args: Parameters<typeof client.delete>) => { calls++; return client.delete(...args); } };
    });
    const listeners = [process.listenerCount('SIGINT'), process.listenerCount('SIGTERM')];
    const running = s.start();
    if (ending === 'buffered EOF') s.input.end(`/delete ${id}\n`);
    else {
      s.input.write(`/delete ${id}\n`);
      await until(() => s.text().includes('confirm>'));
      if (ending === 'live EOF') s.input.end();
      else if (ending === 'caller') s.caller.cancel();
      else process.emit('SIGINT');
    }
    await running;
    assert.equal(calls, 0);
    assert.equal(s.stops(), 1);
    const peer = await s.app.attach(rootId, () => {}, ctx);
    assert.ok((await peer.list(ctx)).some(row => row.id === id));
    await peer.detach();
    assert.equal(s.native.requests.length, 0);
    assert.equal(s.output.writableEnded, false);
    assert.equal(s.output.destroyed, false);
    assert.equal(s.output.listenerCount('error'), 0);
    assert.deepEqual([process.listenerCount('SIGINT'), process.listenerCount('SIGTERM')], listeners);
  });
}

test('S3 terminal: peer rename during confirmation requires a new warning and exact reconfirmation', { timeout: 10000 }, async t => {
  const s = await s3Terminal(t), id = await s3Target(s.app, 'Original title');
  const running = s.start();
  s.input.write(`/delete ${id}\n`);
  await until(() => s.text().includes('confirm>'));
  const peer = await s.app.attach(rootId, () => {}, ctx);
  await peer.rename(id, 'Changed title', ctx);
  s.input.write(`DELETE ${id}\n`);
  await until(() => s.text().includes('TitleChanged'));
  assert.match(s.text(), /Run \/delete again to review the current title and confirm/);
  assert.doesNotMatch(s.text(), /Logically deleted/);
  assert.ok((await peer.list(ctx)).some(row => row.id === id && row.title === 'Changed title'));
  s.input.write(`/delete ${id}\n`);
  await until(() => s.text().includes(`Logical delete Conversation ${id} "Changed title"`));
  s.input.end(`DELETE ${id}\n/quit\n`);
  await running;
  assert.equal((await peer.list(ctx)).some(row => row.id === id), false);
  assert.equal(s.native.requests.length, 0);
  await peer.detach();
});

test('S3 terminal: current, startup-selected, attached and store-busy targets are refused before confirmation', { timeout: 10000 }, async t => {
  const release = Promise.withResolvers<void>();
  t.after(() => release.resolve());
  const s = await s3Terminal(t, { reply: () => [{ text: 'peer active', gate: release.promise }] });
  const running = s.start();
  await until(() => s.text().includes('you>'));
  const attachedSource = await s.app.attach(rootId, () => {}, ctx);
  const attached = await attachedSource.create('Attached target', () => {}, ctx);
  const selectionSource = await s.app.attach(rootId, () => {}, ctx);
  const selected = await selectionSource.create('Startup target', () => {}, ctx);
  await selected.detach();
  const idleSource = await s.app.attach(rootId, () => {}, ctx);
  const idleTarget = await idleSource.create('Idle target', () => {}, ctx);
  const idleId = idleTarget.conversationId;
  const back = await idleTarget.open(selected.conversationId, () => {}, ctx);
  await back.detach();
  s.input.write(`/delete ${rootId}\n/delete ${selected.conversationId}\n/delete ${attached.conversationId}\n`);
  await until(() => s.text().split('Cannot logically delete').length - 1 === 3);
  assert.match(s.text(), /current in this Client/);
  assert.match(s.text(), /saved startup selection/);
  assert.match(s.text(), /a Client is attached/);
  const work = attached.submit({ text: 'peer ordinary', requestId: 's3-busy-peer' }, ctx);
  await until(() => s.native.requests.length === 1);
  s.input.write(`/delete ${idleId}\n`);
  await until(() => s.text().includes('the store has pending work'));
  assert.doesNotMatch(s.text(), /Logical delete Conversation|confirm>/);
  s.input.end('/quit\n');
  await running;
  assert.equal(s.native.requests.length, 1, 'refusals send no new model input');
  release.resolve();
  await work;
  await attached.detach();
});

test('S3 terminal: raw native-shaped rename failure is not trusted or printed', { timeout: 10000 }, async t => {
  const s = await s3Terminal(t);
  const failure = Object.assign(new Error('S3_SYNTHETIC_NATIVE_SECRET'), { code: 'InvalidInput', mutation: 'none' });
  const attach = s.app.attach.bind(s.app);
  t.mock.method(s.app, 'attach', async (...args: Parameters<typeof attach>) => ({ ...await attach(...args), rename: async () => { throw failure; } }));
  const running = s.start();
  s.input.end('/rename 1 Valid title\nnot submitted\n');
  await assert.rejects(running, error => error === failure);
  assert.doesNotMatch(s.text(), /S3_SYNTHETIC_NATIVE_SECRET|error> InvalidInput|you> not submitted/);
  assert.equal(s.native.requests.length, 0);
  assert.equal(s.stops(), 1);
});

test('S3 terminal: an opening target is refused before confirmation without holding the admission lane', { timeout: 10000 }, async t => {
  let openingId: number | undefined;
  const entered = Promise.withResolvers<void>(), release = Promise.withResolvers<void>();
  t.after(() => release.resolve());
  const original = Harness.open;
  t.mock.method(Harness, 'open', async (...args: Parameters<typeof original>) => {
    const harness = await original(...args), conversation = harness.conversation.bind(harness);
    t.mock.method(harness, 'conversation', async (...args: Parameters<typeof conversation>) => {
      if (args[0] === openingId) { entered.resolve(); await awaitWithContext(release.promise, args[1]); }
      return conversation(...args);
    });
    return harness;
  });
  const s = await s3Terminal(t), id = await s3Target(s.app);
  const running = s.start();
  await until(() => s.text().includes('you>'));
  const peer = await s.app.attach(rootId, () => {}, ctx);
  openingId = id;
  const opening = peer.open(id, () => {}, ctx);
  void opening.catch(() => {});
  await entered.promise;
  s.input.write(`/delete ${id}\n`);
  await until(() => s.text().includes('it is being opened'));
  assert.doesNotMatch(s.text(), /Logical delete Conversation|confirm>/);
  s.input.end('/quit\n');
  await running;
  release.resolve();
  await (await opening).detach();
  assert.equal(s.native.requests.length, 0);
});

for (const response of ['exact', 'wrong', 'EOF', 'caller', 'SIGINT']) {
  test(`S3 terminal: native TTY confirmation ${response} restores raw mode and borrowed output`, { timeout: 10000 }, async t => {
    const s = await s3Terminal(t), id = await s3Target(s.app);
    const modes: boolean[] = [];
    const input = Object.assign(s.input, { isTTY: true, isRaw: false,
      setRawMode(raw: boolean) { this.isRaw = raw; modes.push(raw); return this; } });
    Object.assign(s.output, { isTTY: true, columns: 80, rows: 24 });
    const listeners = [process.listenerCount('SIGINT'), process.listenerCount('SIGTERM')];
    let returned = false;
    const running = s.start();
    void running.then(() => { returned = true; }, () => { returned = true; });
    await until(() => s.text().includes('you>'));
    input.write(`/delete ${id}\r`);
    await until(() => s.text().includes('confirm>'));
    assert.ok(s.text().includes(`Logical delete Conversation ${id} "Target title"`));
    if (response === 'exact' || response === 'wrong') {
      input.write(`DELETE ${id}${response === 'wrong' ? ' ' : ''}\r`);
      const result = response === 'exact' ? 'Logically deleted' : 'Logical deletion cancelled';
      await until(() => s.text().slice(s.text().indexOf(result)).includes('you>') && s.text().includes(result));
      input.write('/quit\r');
    } else if (response === 'EOF') input.end();
    else if (response === 'caller') s.caller.cancel();
    else process.emit('SIGINT');
    await until(() => returned, 500);
    await running;
    const peer = await s.app.attach(rootId, () => {}, ctx);
    assert.equal((await peer.list(ctx)).some(row => row.id === id), response !== 'exact');
    await peer.detach();
    assert.equal(s.native.requests.length, 0);
    assert.ok(modes.filter(Boolean).length >= 2, 'the real Inquirer command and confirmation prompts ran');
    assert.equal(input.isRaw, false);
    assert.equal(input.listenerCount('keypress'), 0);
    assert.equal(s.output.writableEnded, false);
    assert.equal(s.output.destroyed, false);
    assert.equal(s.output.listenerCount('error'), 0);
    assert.deepEqual([process.listenerCount('SIGINT'), process.listenerCount('SIGTERM')], listeners);
  });
}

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
