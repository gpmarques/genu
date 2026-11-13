import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough, Writable } from 'node:stream';
import { mkdtemp, rm, mkdir, cp, copyFile, writeFile, symlink, readFile, realpath, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, delimiter, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, fork } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { BACKGROUND_CONTEXT as ctx, createContextKey, withContextValue, awaitWithContext, withCancel } from '@earendil-works/chord/context';
import { MemoryStorage, Harness, defineTool, defineExtension, hook, GenerationTask } from '@earendil-works/pi-durable';
import { Type, InMemoryCredentialStore } from '@earendil-works/pi-ai';
import { fixture, hostCatalog, until, assertTerminalStreaming, isRecordedEvent, type RecordedEvent, type FixtureOptions } from './fixtures/provider.ts';
import { openApplication, type ClientEnd, type View } from '../src/application.ts';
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
  const catalogPath = join(directory, 'models.json');
  await writeFile(catalogPath, JSON.stringify(hostCatalog()));
  for (const [name, colorEnv, wantColor] of [
    ['plain', { NO_COLOR: '1', FORCE_COLOR: '' }, false],
    ['forced', { FORCE_COLOR: '1', NO_COLOR: undefined }, true],
    ['dumb', { TERM: 'dumb', FORCE_COLOR: undefined, NO_COLOR: undefined }, false],
  ] as const) {
    const env: NodeJS.ProcessEnv = { ...process.env, GENU_MODELS_FILE: catalogPath, CHAT_DATA_DIR: join(directory, name), ...colorEnv };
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
  const child = spawn(process.execPath, ['--no-env-file', '--no-install', new URL('../src/chat.ts', import.meta.url).pathname], { cwd: directory, env: { ...process.env, GENU_MODELS_FILE: catalogPath, CHAT_DATA_DIR: join(directory, 'signal') } });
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

async function copiedHost(t: TestContext, directory = tmpdir()) {
  const project = fileURLToPath(new URL('..', import.meta.url));
  const workspace = await realpath(await mkdtemp(join(directory, 'genu-bootstrap-')));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  await cp(join(project, 'src'), join(workspace, 'src'), { recursive: true });
  for (const name of ['package.json', 'bunfig.toml']) await copyFile(join(project, name), join(workspace, name));
  await mkdir(join(workspace, 'test'));
  await copyFile(join(project, 'test/acceptance.test.ts'), join(workspace, 'test/acceptance.test.ts'));
  await symlink(join(project, 'node_modules'), join(workspace, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  await writeFile(join(workspace, 'models.json'), JSON.stringify(hostCatalog()));
  return workspace;
}

async function copiedLaunch(t: TestContext, workspace: string, entry: 'direct' | 'package' | 'acceptance', variables: NodeJS.ProcessEnv = {}, launchCwd = workspace, forgedCode?: 'ModelsFileInvalid' | 'ModelUnavailable') {
  const trace = join(workspace, 'runtime.jsonl'), network = join(workspace, 'network-attempt');
  const preload = join(workspace, 'tripwire.mjs');
  await writeFile(preload, `import { appendFileSync, writeFileSync } from 'node:fs';
appendFileSync(${JSON.stringify(trace)}, JSON.stringify({bun:process.versions.bun,execPath:process.execPath,cwd:process.cwd()})+'\\n');
globalThis.fetch = () => { writeFileSync(${JSON.stringify(network)}, 'unexpected fetch'); throw new Error('Offline network tripwire'); };
${forgedCode ? `const { Harness } = await import('@earendil-works/pi-durable');
Harness.open = async () => { throw Object.assign(new Error('SYNTHETIC_SECRET_FORGED_MESSAGE'),
  { code: ${JSON.stringify(forgedCode)}, name: ${JSON.stringify(forgedCode === 'ModelUnavailable' ? 'SavedModelFailure' : 'ConfigurationFailure')} }); };
` : ''}`);
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of ['NODE_PATH', 'CHAT_DATA_DIR', 'GENU_MODELS_FILE', 'LLAMA_BASE_URL', 'LLAMA_API_KEY', 'NO_COLOR', 'FORCE_COLOR', 'TERM', 'GENU_LITERAL']) delete env[key];
  env.GENU_MODELS_FILE = join(workspace, 'models.json');
  Object.assign(env, variables);
  env.PATH = dirname(process.execPath) + delimiter + (process.env.PATH ?? '');
  // Native BUN_OPTIONS carries the test tripwire into the real package-script child too.
  env.BUN_OPTIONS = '--preload=./tripwire.mjs';
  const args = entry === 'package' ? ['--no-env-file', '--no-install', 'run', '--silent', 'chat:resume:llama']
    : entry === 'acceptance' ? ['test', '--no-env-file', '--no-install', './test/acceptance.test.ts']
      : ['--no-env-file', '--no-install', './src/chat.ts'];
  const child = spawn(process.execPath, args, { cwd: launchCwd, env, detached: process.platform !== 'win32' });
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

test('host-catalog: real Host persists declared defaults without replacing a saved model', { timeout: 12000 }, async t => {
  const workspace = await copiedHost(t);
  const catalog = hostCatalog();
  const first = await copiedLaunch(t, workspace, 'direct');
  assert.equal(first.code, 0, first.stderr);
  const { openNodeSqliteStorage } = await import('@earendil-works/pi-durable/storage/sqlite/node');
  async function saved(state = '.genu') {
    const storage = await openNodeSqliteStorage(join(workspace, state, 'state.sqlite'));
    try {
      const document = await storage.findDocument({kind: 'pi.agent', scope: {kind: 'conversation', conversationId: rootId}}, 'current', ctx);
      assert.ok(document);
      return (await storage.document(document.id, 'current', ctx))!.value;
    } finally { await storage.close(ctx); }
  }
  const original = await saved();
  assert.deepEqual(original.model, catalog.default);
  catalog.default.modelId = 'model-b';
  await writeFile(join(workspace, 'models.json'), JSON.stringify(catalog));
  assert.equal((await copiedLaunch(t, workspace, 'package')).code, 0);
  assert.deepEqual(await saved(), original);
  assert.equal((await copiedLaunch(t, workspace, 'direct', { CHAT_DATA_DIR: './fresh' })).code, 0);
  assert.deepEqual((await saved('fresh')).model, catalog.default);
  catalog.models = catalog.models.filter(model => model.id !== 'model-a');
  await writeFile(join(workspace, 'models.json'), JSON.stringify(catalog));
  const missing = await copiedLaunch(t, workspace, 'direct');
  assert.equal(missing.code, 1);
  assert.match(missing.stderr, /Conversation 1: Saved model local\/model-a is not configured\./);
  assert.match(missing.stderr, /Saved model unchanged; no replacement selected\. Saved history retained\./);
  assert.deepEqual(await saved(), original);
});

test('host-catalog: forged native diagnostics never print through the real Host', { timeout: 12000 }, async t => {
  const workspace = await copiedHost(t);
  for (const code of ['ModelsFileInvalid', 'ModelUnavailable'] as const) {
    const result = await copiedLaunch(t, workspace, 'direct', { CHAT_DATA_DIR: `./forged-${code}` }, workspace, code);
    assert.equal(result.code, 1);
    assert.match(result.stderr, /genu failed/);
    assert.doesNotMatch(result.stderr, /SYNTHETIC_SECRET_FORGED_MESSAGE|SavedModelFailure|ConfigurationFailure/);
    assert.doesNotMatch(result.stderr, /ModelsFileInvalid at|Saved model unchanged/);
  }
});

for (const entry of ['acceptance', 'reopen'] as const) {
  for (const invalid of ['json', 'url'] as const) {
    test(`catalog-privacy: ${entry} rejects private ${invalid} before resources`, { timeout: 12000 }, async t => {
      const workspace = await realpath(await mkdtemp(join(tmpdir(), 'genu-catalog-privacy-')));
      t.after(() => rm(workspace, { recursive: true, force: true }));
      const catalog = join(workspace, 'models.json');
      const privateUrl = 'http://SYNTHETIC_PRIVATE_URL_TOKEN:badport/v1';
      await writeFile(catalog, invalid === 'json' ? '{"default": SYNTHETIC_PRIVATE_CATALOG_TOKEN }' : JSON.stringify(hostCatalog(privateUrl)));
      const network = join(workspace, 'unexpected-network');
      const preload = join(workspace, 'no-network.mjs');
      await writeFile(preload, `import { writeFileSync } from 'node:fs';
globalThis.fetch = () => { writeFileSync(${JSON.stringify(network)}, 'unexpected fetch'); throw new Error('Offline network tripwire'); };
`);
      const state = join(workspace, 'state');
      const env: NodeJS.ProcessEnv = { ...process.env, GENU_MODELS_FILE: catalog, CHAT_DATA_DIR: state, NO_COLOR: '1' };
      for (const name of ['BUN_OPTIONS', 'NODE_OPTIONS', 'NODE_PATH', 'LLAMA_BASE_URL', 'LLAMA_API_KEY', 'FORCE_COLOR']) delete env[name];
      const flags = ['--no-env-file', '--no-install', `--preload=${preload}`];
      const args = entry === 'acceptance'
        ? ['test', ...flags, fileURLToPath(new URL('./acceptance.test.ts', import.meta.url))]
        : [...flags, fileURLToPath(new URL('./fixtures/reopen.ts', import.meta.url)), state, 'real'];
      const child = spawn(process.execPath, args, { cwd: workspace, env });
      let stdout = '', stderr = '', expired = false;
      child.stdout.on('data', chunk => { stdout += chunk; });
      child.stderr.on('data', chunk => { stderr += chunk; });
      const closed = once(child, 'close');
      const timer = setTimeout(() => { expired = true; child.kill('SIGKILL'); }, 5000);
      t.after(async () => {
        if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
        await closed;
        clearTimeout(timer);
      });
      child.stdin.end();
      const [code, signal] = await closed;
      clearTimeout(timer);
      assert.equal(expired, false, 'Configuration failure must settle before its deadline.');
      assert.equal(signal, null);
      assert.equal(code, 1, 'Bad configuration must fail, not skip or pass.');
      assert.equal(existsSync(network), false, 'No prerequisite or model request is allowed.');
      assert.equal(existsSync(state), false, 'Validation must precede Store creation.');
      assert.equal(existsSync(join(workspace, '.test-output')), false, 'Validation must precede evidence artifacts.');
      assert.doesNotMatch(stdout + stderr, /SYNTHETIC_PRIVATE_CATALOG_TOKEN|SYNTHETIC_PRIVATE_URL_TOKEN/);
      assert.equal((stdout + stderr).includes(privateUrl), false);
      assert.match(stderr, entry === 'acceptance' ? /Acceptance bootstrap failed\./ : /Acceptance host failed\./);
    });
  }
}

test('host-catalog: lookup and validation precede state creation; loader import is inert', { timeout: 12000 }, async t => {
  const workspace = await copiedHost(t);
  await mkdir(join(workspace, '.env'));
  const before = process.listenerCount('SIGINT');
  const { loadHostModels } = await import('../src/chat.ts');
  assert.equal(process.listenerCount('SIGINT'), before);
  assert.equal(existsSync(join(workspace, '.genu')), false);
  await rm(join(workspace, '.env'), { recursive: true });
  const relative = await loadHostModels(workspace, { GENU_MODELS_FILE: './models.json', CHAT_DATA_DIR: './elsewhere' });
  assert.equal(relative.models.getModels().length, 2);
  await mkdir(join(workspace, '.genu'));
  await copyFile(join(workspace, 'models.json'), join(workspace, '.genu/models.json'));
  assert.equal((await copiedLaunch(t, workspace, 'direct', { GENU_MODELS_FILE: undefined, CHAT_DATA_DIR: './default-lookup' })).code, 0);
  assert.equal(existsSync(join(workspace, 'default-lookup/state.sqlite')), true);
  for (const [label, path, content] of [
    ['missing', './absent.json', undefined],
    ['malformed', './bad.json', '{SYNTHETIC_PRIVATE_CATALOG'],
    ['empty-path', '', undefined],
  ] as const) {
    if (content) await writeFile(join(workspace, 'bad.json'), content);
    const result = await copiedLaunch(t, workspace, 'direct', { GENU_MODELS_FILE: path, CHAT_DATA_DIR: `./${label}-state` });
    assert.equal(result.code, 1);
    assert.doesNotMatch(result.stdout, /you>/);
    assert.doesNotMatch(result.stderr, /SYNTHETIC_PRIVATE_CATALOG/);
    assert.match(result.stderr, /ModelsFile(?:Invalid|Unavailable)/);
    assert.equal(existsSync(join(workspace, `${label}-state`)), false);
  }
});

test('host-catalog: exact descriptor and environment boundaries', { timeout: 12000 }, async t => {
  const workspace = await copiedHost(t);
  const { loadHostModels } = await import('../src/chat.ts');
  const base = hostCatalog();
  const first = base.models[0];
  const malformed: unknown[] = [null, [], { ...base, extra: 'SYNTHETIC_SECRET' },
    { ...base, default: { provider: 'local', modelId: 'missing' } },
    { ...base, default: { ...base.default, extra: true } },
    { ...base, providers: [...base.providers, ...base.providers] },
    { ...base, providers: [{ id: 'local', apiKeyEnv: null, extra: true }] },
    { ...base, providers: [{ id: 'local', apiKeyEnv: 'BAD-NAME' }] },
    { ...base, providers: [{ id: 'local', apiKeyEnv: null, baseUrlEnv: null }] },
    { ...base, providers: [...base.providers, { id: 'orphan', apiKeyEnv: null }] },
    { ...base, builtinProviders: ['openai', 'openai'] },
    { ...base, builtinProviders: ['unsupported'] },
    { ...base, builtinProviders: ['openai'], providers: [{ id: 'openai', apiKeyEnv: null }] },
    { ...base, models: [...base.models, first] },
  ];
  for (const change of [
    { headers: { Authorization: 'SYNTHETIC_SECRET' } }, { compat: {} }, { type: 'chat' },
    { api: 'openai-responses' }, { reasoning: 'false' }, { id: 'bad\u202ename' }, { name: ' white ' },
    { input: [] }, { input: ['text', 'text'] }, { input: ['audio'] },
    { contextWindow: 0 }, { maxTokens: 0 }, { maxTokens: 1.1 }, { maxTokens: 999999 },
    { cost: { ...first.cost, input: -1 } }, { cost: { ...first.cost, input: 1e999 } },
    { cost: { ...first.cost, tiers: [] } },
    ...['ftp://localhost', 'http:localhost', 'http://user:SYNTHETIC_SECRET@localhost',
      'http://localhost/?secret', 'http://localhost/#secret', ' http://localhost', 'http://localhost/\n'].map(baseUrl => ({ baseUrl })),
  ]) malformed.push({ ...base, models: [{ ...first, ...change }, base.models[1]] });
  for (const value of malformed) {
    await writeFile(join(workspace, 'models.json'), JSON.stringify(value));
    await assert.rejects(loadHostModels(workspace, { GENU_MODELS_FILE: './models.json' }), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /^Models(?:FileInvalid|DefaultUnavailable|EndpointInvalid) at /);
      assert.doesNotMatch(error.message, /SYNTHETIC_SECRET|Authorization|localhost|unsupported/);
      return true;
    });
  }
  await writeFile(join(workspace, 'models.json'), JSON.stringify(base));
  assert.equal((await loadHostModels(workspace, { GENU_MODELS_FILE: './models.json', LLAMA_API_KEY: 'ignored', LLAMA_BASE_URL: 'invalid-unmapped' })).models.getModels().length, 2);
  // An ID can occur under two distinct providers, without merging their credentials or URLs.
  const shared = { ...base, providers: [...base.providers, { id: 'other', apiKeyEnv: null }],
    models: [...base.models, { ...first, provider: 'other' }] };
  await writeFile(join(workspace, 'models.json'), JSON.stringify(shared));
  assert.equal((await loadHostModels(workspace, { GENU_MODELS_FILE: './models.json' })).models.getModels().length, 3);
});

test('host-catalog: native auth is scoped and configuration errors authenticate origin', { timeout: 12000 }, async t => {
  const workspace = await copiedHost(t);
  const { loadHostModels } = await import('../src/chat.ts');
  const base = hostCatalog();
  await writeFile(join(workspace, 'models.json'), JSON.stringify({ ...base,
    builtinProviders: ['openai', 'anthropic', 'openrouter'],
    providers: [{ id: 'local', apiKeyEnv: 'ANTHROPIC_AUTH_TOKEN', baseUrlEnv: 'LLAMA_BASE_URL' }],
  }));
  const environment = { GENU_MODELS_FILE: './models.json', OPENAI_API_KEY: 'SYNTHETIC_OPENAI',
    ANTHROPIC_API_KEY: 'SYNTHETIC_ANTHROPIC', OPENROUTER_API_KEY: 'SYNTHETIC_ROUTER',
    ANTHROPIC_AUTH_TOKEN: 'SYNTHETIC_CUSTOM', AWS_PROFILE: 'ignored',
    LLAMA_BASE_URL: 'http://127.0.0.1:9999/v1/' };
  const { models, agent } = await loadHostModels(workspace, environment);
  assert.deepEqual(agent.model, base.default);
  assert.deepEqual((await models.getAuth('local'))?.auth, { apiKey: 'SYNTHETIC_CUSTOM' });
  assert.equal((await models.getAuth('openai'))?.auth.apiKey, 'SYNTHETIC_OPENAI');
  const auth = models.getProvider('anthropic')?.auth.apiKey;
  assert.ok(auth);
  const resolveAuth = auth.resolve;
  const inspected = t.mock.method(auth, 'resolve', async (input: Parameters<typeof resolveAuth>[0]) => {
    for (const name of ['ANTHROPIC_AUTH_TOKEN', 'AWS_PROFILE', 'AWS_WEB_IDENTITY_TOKEN_FILE', 'GOOGLE_APPLICATION_CREDENTIALS', 'LLAMA_API_KEY']) {
      assert.equal(await input.ctx.env(name), undefined, name);
    }
    assert.equal(await input.ctx.fileExists('~/.config/gcloud/application_default_credentials.json'), false);
    assert.equal(input.credential, undefined);
    return resolveAuth(input);
  });
  assert.equal((await models.getAuth('anthropic'))?.auth.apiKey, 'SYNTHETIC_ANTHROPIC');
  assert.equal(inspected.mock.callCount(), 1);
  assert.equal((await models.getAuth('openrouter'))?.auth.apiKey, 'SYNTHETIC_ROUTER');
  assert.equal(models.getModel('local', 'model-a')?.baseUrl, 'http://127.0.0.1:9999/v1');
  environment.ANTHROPIC_AUTH_TOKEN = 'changed-after-load';
  assert.equal((await models.getAuth('local'))?.auth.apiKey, 'SYNTHETIC_CUSTOM');
  for (const variables of [{ ...environment, ANTHROPIC_API_KEY: '' }, { ...environment, ANTHROPIC_AUTH_TOKEN: '' },
    { ...environment, ANTHROPIC_AUTH_TOKEN: 'bad\nkey' }, { ...environment, LLAMA_BASE_URL: '' }]) {
    await assert.rejects(loadHostModels(workspace, variables), /Models(?:CredentialUnavailable|EndpointInvalid) at /);
  }
  // Exercise the native credential-store boundary, not a structural fake error in production.
  const forged = Object.assign(new Error('SYNTHETIC_SECRET_FORGED_MESSAGE'), { code: 'ModelsFileInvalid' });
  const mockedRead = t.mock.method(InMemoryCredentialStore.prototype, 'read', () => { throw forged; });
  await assert.rejects(models.getAuth('local'), (error: unknown) => {
    assert.notEqual(error, forged);
    return true;
  });
  mockedRead.mock.restore();
  // Inject at the real public native Models.setProvider boundary. ESM exports stay untouched.
  const prototype = Reflect.getPrototypeOf(models);
  assert.ok(prototype);
  const descriptor = Object.getOwnPropertyDescriptor(prototype, 'setProvider');
  assert.ok(descriptor);
  Object.defineProperty(prototype, 'setProvider', { ...descriptor, value() { throw forged; } });
  try {
    await assert.rejects(loadHostModels(workspace, environment), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.equal(error.message, 'ModelsFileInvalid at catalog.');
      assert.equal(error.cause, forged);
      return true;
    });
  } finally { Object.defineProperty(prototype, 'setProvider', descriptor); }
  const builtin = models.getModels('openai')[0];
  assert.ok(builtin);
  await writeFile(join(workspace, 'models.json'), JSON.stringify({
    default: { provider: builtin.provider, modelId: builtin.id }, builtinProviders: ['openai'], providers: [], models: [],
  }));
  assert.equal((await loadHostModels(workspace, environment)).models.getModel(builtin.provider, builtin.id)?.api, 'openai-responses');
  await writeFile(join(workspace, 'models.json'), JSON.stringify({ ...base,
    providers: [{ id: 'local', apiKeyEnv: 'ANTHROPIC_AUTH_TOKEN', baseUrlEnv: 'LLAMA_BASE_URL' }, { id: 'other', apiKeyEnv: null }],
    models: [...base.models, { ...base.models[0], provider: 'other' }],
  }));
  const scoped = await loadHostModels(workspace, { ...environment, LLAMA_API_KEY: 'ignored-ambient-key' });
  assert.equal(scoped.models.getModel('other', 'model-a')?.baseUrl, base.models[0].baseUrl);
  assert.equal((await scoped.models.getAuth('other'))?.auth.apiKey, 'genu-local-no-auth');
  assert.equal((await scoped.models.getAuth('local'))?.auth.apiKey, 'changed-after-load');
  assert.equal(scoped.models.getProvider('anthropic'), undefined);
  assert.equal(existsSync(join(workspace, '.genu')), false);
});

test('host-catalog: native Completions and SQLite preserve history across defaults and missing models', { timeout: 12000 }, async t => {
  const workspace = await realpath(await mkdtemp(join(tmpdir(), 'genu-catalog-http-')));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  const requests: { model: string; body: unknown; authorization: string | undefined }[] = [];
  const server = createServer(async (request, response) => {
    try {
      assert.equal(request.url, '/v1/chat/completions');
      let text = '';
      for await (const chunk of request) text += chunk;
      const body: unknown = JSON.parse(text);
      assert.ok(body && typeof body === 'object' && 'model' in body && typeof body.model === 'string');
      requests.push({ model: body.model, body, authorization: request.headers.authorization });
      response.writeHead(200, { 'Content-Type': 'text/event-stream' });
      response.write(`data: ${JSON.stringify({ id: 'test-owned', object: 'chat.completion.chunk', created: 0,
        model: body.model, choices: [{ index: 0, delta: { role: 'assistant', content: `saved ${body.model} answer` }, finish_reason: null }] })}\n\n`);
      response.end(`data: ${JSON.stringify({ id: 'test-owned', object: 'chat.completion.chunk', created: 0,
        model: body.model, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`);
    } catch { response.writeHead(500); response.end(); }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { server.closeAllConnections(); await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); });
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const catalog = { ...hostCatalog(`http://127.0.0.1:${address.port}/v1`),
    providers: [{ id: 'local', apiKeyEnv: 'TEST_CATALOG_KEY' }] };
  const { loadHostModels } = await import('../src/chat.ts');
  const { openNodeSqliteStorage } = await import('@earendil-works/pi-durable/storage/sqlite/node');
  const catalogPath = join(workspace, 'models.json');
  const database = join(workspace, 'state.sqlite');
  const environment = { GENU_MODELS_FILE: catalogPath, TEST_CATALOG_KEY: 'SYNTHETIC_RUNTIME_ONLY_SECRET' };
  async function open(databasePath = database) {
    const configured = await loadHostModels(workspace, environment);
    return openApplication({ ...configured, registry: fixture().registry,
      storage: await openNodeSqliteStorage(databasePath) }, ctx);
  }
  async function turn(app: Awaited<ReturnType<typeof open>>, lines: string) {
    const input = new PassThrough();
    let text = '';
    const output = new Writable({ write(chunk, _encoding, callback) { text += chunk; callback(); } });
    const running = runTerminal(app, { input, output }, ctx);
    input.end(lines);
    await running;
    return text;
  }
  await writeFile(catalogPath, JSON.stringify(catalog));
  const first = await open();
  try { assert.match(await turn(first, 'remember catalog context\n/quit\n'), /saved model-a answer/); }
  finally { await first.close(ctx); }
  catalog.default.modelId = 'model-b';
  await writeFile(catalogPath, JSON.stringify(catalog));
  const reopened = await open();
  try { assert.match(await turn(reopened, 'continue that context\n/quit\n'), /saved model-a answer/); }
  finally { await reopened.close(ctx); }
  const fresh = await open(join(workspace, 'fresh.sqlite'));
  try { assert.match(await turn(fresh, 'fresh input\n/quit\n'), /saved model-b answer/); }
  finally { await fresh.close(ctx); }
  assert.deepEqual(requests.map(request => request.model), ['model-a', 'model-a', 'model-b']);
  assert.ok(requests.every(request => request.authorization === 'Bearer SYNTHETIC_RUNTIME_ONLY_SECRET'));
  assert.match(JSON.stringify(requests[1].body), /remember catalog context/);
  assert.match(JSON.stringify(requests[1].body), /saved model-a answer/);
  assert.doesNotMatch(JSON.stringify(requests[2].body), /remember catalog context|continue that context/);
  // Real observation mode uses the same loader and preserves native request/HTTP/task attribution.
  const observer = fork(new URL('./fixtures/reopen.ts', import.meta.url), [workspace, 'real'], {
    silent: true, execArgv: ['--no-env-file', '--no-install'], env: { ...process.env, ...environment, NO_COLOR: '1' },
  });
  const trace: RecordedEvent[] = [];
  let stderr = '';
  observer.on('message', event => { assert.ok(isRecordedEvent(event)); trace.push(event); });
  observer.stdout!.resume();
  observer.stderr!.on('data', chunk => { stderr += chunk; });
  const closed = once(observer, 'close');
  const timer = setTimeout(() => observer.kill('SIGKILL'), 5000);
  t.after(async () => { if (observer.exitCode === null && observer.signalCode === null) observer.kill('SIGKILL'); await closed; clearTimeout(timer); });
  observer.stdin!.end('observe configured model\n/quit\n');
  const [code, signal] = await closed;
  clearTimeout(timer);
  assert.equal(signal, null, stderr);
  assert.equal(code, 0, stderr);
  const generation = trace.find(event => event.stage === 'generation-request');
  const http = trace.find(event => event.stage === 'http-response');
  const completed = trace.find(event => event.stage === 'provider-complete');
  assert.ok(generation?.stage === 'generation-request' && http?.stage === 'http-response' && completed?.stage === 'provider-complete');
  assert.equal(http.taskId, generation.taskId);
  assert.equal(completed.taskId, generation.taskId);
  assert.equal(http.status, 200);
  assert.ok(trace.indexOf(generation) < trace.indexOf(http) && trace.indexOf(http) < trace.indexOf(completed));
  assert.equal(requests[3].model, 'model-a');
  async function saved() {
    const storage = await openNodeSqliteStorage(database);
    try {
      const document = await storage.findDocument({kind: 'pi.agent', scope: {kind: 'conversation', conversationId: rootId}}, 'current', ctx);
      assert.ok(document);
      return { agent: (await storage.document(document.id, 'current', ctx))!.value,
        entries: (await storage.scanEntries({ conversationId: rootId }, 256, undefined, ctx)).items,
        receipts: (await storage.scanSubmissions({ conversationId: rootId }, 256, undefined, ctx)).items };
    } finally { await storage.close(ctx); }
  }
  const before = await saved();
  catalog.models = catalog.models.filter(model => model.id !== 'model-a');
  await writeFile(catalogPath, JSON.stringify(catalog));
  await assert.rejects(open(), (error: unknown) => {
    assert.ok(error && typeof error === 'object' && 'code' in error);
    assert.equal(error.code, 'ModelUnavailable');
    return true;
  });
  assert.equal(requests.length, 4, 'Missing saved model cannot dispatch a replacement request.');
  assert.deepEqual(await saved(), before, 'Idle saved agent, history and receipts remain unchanged.');
  for (const file of [database, join(workspace, 'fresh.sqlite'), catalogPath]) {
    assert.equal((await readFile(file)).includes(Buffer.from('SYNTHETIC_RUNTIME_ONLY_SECRET')), false);
  }
});

test('host-cwd-alias: real bootstrap preserves canonical cwd and rejects a different directory', { timeout: 12000 }, async t => {
  const directory = await realpath(await mkdtemp(join(tmpdir(), 'genu-bootstrap-alias-')));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const physical = join(directory, 'physical'), alias = join(directory, 'alias');
  await mkdir(physical);
  await symlink(physical, alias, process.platform === 'win32' ? 'junction' : 'dir');
  const workspace = await copiedHost(t, alias);
  const result = await copiedLaunch(t, workspace, 'direct', { NO_COLOR: '1' });
  assert.equal(result.code, 0, result.stderr);
  const physicalWorkspace = join(physical, basename(workspace));
  const physicalStat = await stat(physicalWorkspace, { bigint: true });
  const aliasStat = await stat(join(alias, basename(workspace)), { bigint: true });
  assert.equal(aliasStat.dev, physicalStat.dev);
  assert.equal(aliasStat.ino, physicalStat.ino);
  assert.equal(workspace, physicalWorkspace);

  const wrongWorkspace = await copiedHost(t, physical);
  assert.notEqual((await stat(wrongWorkspace, { bigint: true })).ino, physicalStat.ino);
  await copyFile(join(workspace, 'tripwire.mjs'), join(wrongWorkspace, 'tripwire.mjs'));
  await rm(join(workspace, 'runtime.jsonl'));
  await assert.rejects(copiedLaunch(t, workspace, 'direct', { NO_COLOR: '1' }, wrongWorkspace), (error: unknown) => {
    assert.ok(error instanceof assert.AssertionError);
    assert.equal(error.operator, 'strictEqual');
    assert.equal(error.actual, wrongWorkspace);
    assert.equal(error.expected, workspace);
    return true;
  });
});
