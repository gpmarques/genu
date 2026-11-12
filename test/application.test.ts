import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { BACKGROUND_CONTEXT as ctx, withCancel, createContextKey, withContextValue, awaitWithContext } from '@earendil-works/chord/context';
import { MemoryStorage, ConversationBusy, defineExtension, defineTool, Harness, LiveDoc } from '@earendil-works/pi-durable';
import { Type } from '@earendil-works/pi-ai';
import type { Context } from '@earendil-works/chord';
import { NodeExecutionEnv } from '@earendil-works/pi-durable/env/node';
import { openApplication, type Input, type View } from '../src/application.ts';
import { fixture, until, assertStages, isRecordedEvent, type FixtureOptions, type FixtureStep, type RecordedEvent, type PersistedEvent } from './fixtures/provider.ts';
import { ROOT_CONVERSATION_ID as rootId, type ConversationId, type TaskId, type EntryId, type SubmissionId, type SettledSubmissionRecord, type Conversation } from '@earendil-works/pi-durable';

function hasFailureDetails(error: unknown): error is {code: unknown; requestId?: unknown; submissionId?: unknown; cause?: unknown} {
  return error !== null && typeof error === 'object' && 'code' in error;
}

async function open(t: TestContext, options: FixtureOptions = {}, storage = new MemoryStorage()) {
  const native = fixture(options);
  const app = await openApplication({ ...native, storage }, ctx);
  t.after(() => app.close(ctx));
  return { app, native, storage };
}
const input = (text: string, requestId = text, whenBusy?: Input['whenBusy']): Input => ({ text, requestId, whenBusy });

function stageTrace() {
  const hostId = 101, taskId = 9 as TaskId;
  const initial = { hostId, at: 1, stage: 'view' as const, view: { initial: true, response: { taskId, thinking: 'saved', text: '' } } };
  const request = { hostId, at: 2, stage: 'generation-request' as const, taskId };
  const http = { hostId, at: 3, stage: 'http-response' as const, taskId, status: 200 };
  const replay = { hostId, at: 4, stage: 'view' as const, view: { initial: false, response: { taskId, thinking: 'saved', text: '' } } };
  const fresh = { hostId, at: 5, stage: 'view' as const, view: { initial: false, response: { taskId, thinking: 'saved plus new', text: '' } } };
  const complete = { hostId, at: 6, stage: 'provider-complete' as const, taskId };
  const persisted: PersistedEvent = { hostId, at: 7, stage: 'persisted', status: 'done', answer: 12 as EntryId };
  const host: {hostId: number; messages: RecordedEvent[]} = { hostId, messages: [initial, request, http, replay, fresh, complete, persisted] };
  return { host, result: { answer: { entryId: 12 as EntryId, taskId }, persisted }, initial, request, http, replay, fresh, complete, persisted };
}

test('p5-stage: changed content after the recovered request passes with the same native task', () => {
  const { host, result } = stageTrace();
  assert.doesNotThrow(() => assertStages(host, 0, result));
});

test('p5-stage: restored content replayed later is not fresh, even outside the since window', () => {
  const { host, result, initial, request, http, replay, complete, persisted } = stageTrace();
  host.messages = [initial, request, http, replay, complete, persisted];
  assert.throws(() => assertStages(host, 1, result));
});

for (const stage of ['request', 'http', 'fresh', 'persisted'] as const) {
  test(`p5-stage: wrong-host ${stage} cannot qualify`, () => {
    const trace = stageTrace(), { host, result } = trace;
    host.messages = [trace.request, trace.http, trace.fresh, trace.complete, trace.persisted]
      .map(event => event === trace[stage] ? { ...event, hostId: 202 } : event);
    if (stage === 'persisted') { const last = host.messages.at(-1); assert.ok(last?.stage === 'persisted'); result.persisted = last; }
    assert.throws(() => assertStages(host, 0, result));
  });
}

test('p5-stage: wrong-task and pre-HTTP content cannot qualify', () => {
  const { host, result, request, http, fresh, complete, persisted } = stageTrace();
  host.messages = [request, http, { ...fresh, view: { ...fresh.view, response: { ...fresh.view.response, taskId: 10 as TaskId } } }, complete, persisted];
  assert.throws(() => assertStages(host, 0, result));
  host.messages = [request, { ...fresh, at: 2.5 }, http, complete, persisted];
  assert.throws(() => assertStages(host, 0, result));
  host.messages = [request, { ...fresh, at: 2.5 }, http, fresh, complete, persisted];
  assert.throws(() => assertStages(host, 0, result), 'replaying pre-HTTP content later is not new content');
});

test('p5-stage: late initial snapshots and content after provider completion cannot qualify', () => {
  const { host, result, request, http, fresh, complete, persisted } = stageTrace();
  host.messages = [request, http, { ...fresh, view: { ...fresh.view, initial: true } }, complete, persisted];
  assert.throws(() => assertStages(host, 0, result));
  host.messages = [request, http, complete, { ...fresh, at: 6.5 }, persisted];
  assert.throws(() => assertStages(host, 0, result));
});

test('p5-stage: removing thinking without changing readable text is not fresh content', () => {
  const { host, result, initial, request, http, replay, complete, persisted } = stageTrace();
  initial.view.response.text = 'old answer';
  replay.view.response = { taskId: 9 as TaskId, thinking: '', text: 'old answer' };
  host.messages = [initial, request, http, replay, complete, persisted];
  assert.throws(() => assertStages(host, 1, result));
});

test('p5-stage: a prior request on the same task cannot supply the current request content', () => {
  const { host, result, request, http, replay, fresh, complete, persisted } = stageTrace();
  const previous = [{ ...request, at: -4 }, { ...http, at: -3 }, { ...replay, at: -2 }, { ...complete, at: -1 }];
  host.messages = [...previous, request, http, replay, complete, persisted];
  assert.throws(() => assertStages(host, 0, result));
  host.messages = [...previous, request, http, replay, fresh, complete, persisted];
  assert.doesNotThrow(() => assertStages(host, 0, result));
});

test('shared-conversation-and-busy-policy', { timeout: 15000 }, async t => {
  const gate = Promise.withResolvers<void>();
  const { app, native } = await open(t, { reply: (_request, n) => [{ text: `answer ${n}`, gate: n === 1 ? gate.promise : undefined }] });
  const aViews: View[] = [], bViews: View[] = [];
  const a = await app.attach(app.defaultConversationId, view => aViews.push(view), ctx);
  assert.equal(native.requests.length, 0, 'observation precedes progress');
  const b = await app.attach(a.conversationId, view => bViews.push(view), ctx);
  assert.equal(a.conversationId, b.conversationId);
  const first = a.submit(input('first'), ctx);
  await until(() => native.requests.length === 1);
  await assert.rejects(b.submit(input('rejected', 'reject-id', 'reject'), ctx), ConversationBusy);
  const steered = b.submit(input('steered', 'steer-id', 'steer'), ctx);
  const follow = a.submit(input('follow', 'follow-id'), ctx);
  gate.resolve();
  const results = await Promise.all([first, steered, follow]);
  assert.equal(results[1].receipt.answer, results[2].receipt.answer, 'native grouped queued inputs share an answer');
  assert.notEqual(results[0].receipt.answer, results[1].receipt.answer);
  const count = native.requests.length;
  const duplicate = await b.submit(input('first'), ctx);
  assert.equal(duplicate.receipt.id, results[0].receipt.id);
  assert.equal(native.requests.length, count);
  assert.ok(aViews[0].initial && bViews[0].initial);
  assert.ok(aViews.every((view, i) => view.revision === i + 1));
  await a.detach();
  await b.detach();
});

test('detach-render-and-wait-isolation', { timeout: 15000 }, async t => {
  const gate = Promise.withResolvers<void>();
  const { app, native } = await open(t, { reply: () => [{ text: 'survived', gate: gate.promise }] });
  const parent = withCancel(ctx);
  const aViews: View[] = [], bViews: View[] = [];
  const a = await app.attach(rootId, view => aViews.push(view), parent.context);
  const b = await app.attach(rootId, view => bViews.push(view), parent.context);
  const wait = withCancel(ctx);
  const admitted = a.submit(input('admitted'), wait.context);
  await until(() => native.requests.length === 1);
  wait.cancel();
  await assert.rejects(admitted, error => hasFailureDetails(error) && error.code === 'SubmissionWaitFailed' && !!error.submissionId);
  await a.detach();
  const length = aViews.length;
  assert.equal(parent.context.abortSignal!.aborted, false);
  const result = b.submit(input('admitted'), ctx);
  gate.resolve();
  assert.equal((await result).answer!.text, 'survived');
  assert.equal(aViews.length, length);
  assert.equal((await a.closed).reason, 'detached');
  let throws = false;
  const broken = await app.attach(rootId, () => { if (throws) throw new Error('renderer'); }, parent.context);
  throws = true;
  await b.submit(input('next'), ctx);
  assert.equal((await broken.closed).reason, 'observer_failed');
  parent.cancel();
  assert.equal((await b.closed).reason, 'detached');
  assert.ok(bViews.some(view => view.completed));
});

test('initial-active-replaced-collapsed-final', { timeout: 15000 }, async t => {
  const { app } = await open(t, { reply: () => [
    { thinking: 'one' }, { thinking: 'one two' },
    { thinking: 'replacement', text: 'old' }, { text: '' },
    { thinking: 'private', redacted: true, opaque: true, text: 'new' },
    { opaque: true, text: 'new answer' },
  ] });
  const views: View[] = [];
  const a = await app.attach(rootId, view => views.push(view), ctx);
  assert.equal(views[0].pending, false);
  assert.equal(views[0].completed, undefined);
  const work = a.submit(input('stream'), ctx);
  await until(() => views.some(view => view.response?.thinking === 'one two'));
  const joined: View[] = [];
  const b = await app.attach(rootId, view => joined.push(view), ctx);
  assert.equal(joined[0].pending, true);
  assert.equal(joined[0].completed, undefined);
  const result = await work;
  assert.equal(result.answer!.text, 'new answer');
  assert.ok(views.some(view => view.response?.text === 'old'));
  assert.ok(views.some(view => view.response?.text === ''));
  assert.ok(views.every(view => !view.response?.thinking.includes('private')));
  const final = views.findLast(view => view.completed);
  assert.equal(final!.completed!.taskId, result.answer!.taskId);
  const idle: View[] = [];
  const c = await app.attach(rootId, view => idle.push(view), ctx);
  assert.equal(idle[0].completed!.text, 'new answer');
  assert.equal(idle[0].response, undefined);
  await Promise.all([a.detach(), b.detach(), c.detach()]);
});

test('successive-identical-answers-delayed-final', { timeout: 15000 }, async t => {
  const storage = new MemoryStorage();
  const scan = storage.scanSubmissions.bind(storage);
  const heldClient = createContextKey('delayed Client');
  const hold = Promise.withResolvers<void>();
  const reached = Promise.withResolvers<void>();
  let delayed = false;
  storage.scanSubmissions = async (...args) => {
    const page = await scan(...args);
    if (!delayed && args[3].value(heldClient) && page.items.some(receipt => receipt.status === 'done')) {
      delayed = true; reached.resolve(); await hold.promise;
    }
    return page;
  };
  const { app } = await open(t, { reply: () => [{ text: 'same' }, { text: 'same answer' }] }, storage);
  const aViews: View[] = [];
  const a = await app.attach(rootId, view => aViews.push(view), withContextValue(heldClient, true, ctx));
  const bViews: View[] = [];
  const b = await app.attach(rootId, view => bViews.push(view), ctx);
  const first = a.submit(input('A'), ctx);
  await reached.promise;
  const bResult = await b.submit(input('B'), ctx);
  hold.resolve();
  const aResult = await first;
  await until(() => aViews.some(view => view.completed?.taskId === bResult.answer!.taskId));
  assert.notEqual(aResult.answer!.taskId, bResult.answer!.taskId);
  assert.equal(aResult.answer!.text, bResult.answer!.text);
  assert.equal(bViews.findLast(view => view.completed)!.completed!.taskId, bResult.answer!.taskId);
});

test('nonfinal-tool-rounds-and-delayed-final', { timeout: 15000 }, async t => {
  const noop = defineTool({ name: 'finish_fixture', description: 'Fixture only', parameters: Type.Object({}),
    execute: async () => ({ output: [{ type: 'text', text: 'done' }], control: { terminate: true } }) });
  const extension = defineExtension({ name: 'fixture-tools', tools: [noop] });
  const workspace = await mkdtemp(join(tmpdir(), 'genu-tools-'));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  await writeFile(join(workspace, 'marker.txt'), 'test-owned input\n');
  const native = fixture({ extensions: [extension], reply: (_request, n): FixtureStep[] => n < 4
    ? [{ thinking: `round ${n}`, text: `round ${n}`, calls: [{ id: `call-${n}`, name: n < 3 ? 'read' : 'finish_fixture', arguments: n < 3 ? { path: 'marker.txt', limit: 1 } : {} }] }]
    : [{ text: 'next' }] });
  native.agent.cwd = workspace;
  const app = await openApplication({ ...native, storage: new MemoryStorage() }, ctx);
  t.after(() => app.close(ctx));
  const views: View[] = [];
  const a = await app.attach(rootId, view => views.push(view), ctx);
  const result = await a.submit(input('tools'), ctx);
  assert.equal(result.answer!.text, 'round 3');
  const liveTasks = new Set(views.filter(view => view.response).map(view => view.response!.taskId));
  assert.equal(liveTasks.size, 3);
  assert.equal(result.answer!.taskId, [...liveTasks].at(-1));
  assert.equal(views.findLast(view => view.completed)!.completed!.entryId, result.receipt.answer);
});

test('sqlite-reopen-and-failures: invalid identity/input, failed open cleanup and uncertainty', { timeout: 10000 }, async t => {
  const { app } = await open(t);
  await assert.rejects(app.attach(987654 as ConversationId, () => {}, ctx), { code: 'ConversationNotFound' });
  await assert.rejects(app.attach(rootId, () => { throw new Error('initial renderer'); }, ctx), /initial renderer/);
  const client = await app.attach(rootId, () => {}, ctx);
  await assert.rejects(client.submit(input(' '), ctx), TypeError);
  await client.detach();
  await assert.rejects(client.submit(input('after detach'), ctx), { code: 'AttachmentClosed' });
  const storage = new MemoryStorage();
  let closes = 0;
  const close = storage.close.bind(storage);
  storage.close = async context => { closes++; return close(context); };
  const cancelled = withCancel(ctx); cancelled.cancel();
  await assert.rejects(openApplication({ ...fixture(), storage }, cancelled.context));
  assert.equal(closes, 1);
  const broken = new MemoryStorage();
  broken.close = async () => { throw new Error('cleanup failure'); };
  await assert.rejects(openApplication({ ...fixture(), storage: broken }, cancelled.context), error =>
    error instanceof AggregateError && error.errors.some((error: unknown) => error instanceof Error && error.message === 'cleanup failure'));
});

test('opening-and-shutdown-order: admission failure stays uncertain, fatality and joined cancellation', { timeout: 10000 }, async t => {
  const storage = new MemoryStorage();
  const commit = storage.commit.bind(storage);
  let fail = false;
  storage.commit = async (writes, context) => {
    if (fail) throw new Error('injected native storage failure');
    return commit(writes, context);
  };
  const { app } = await open(t, {}, storage);
  const client = await app.attach(rootId, () => {}, ctx);
  fail = true;
  await assert.rejects(client.submit(input('uncertain'), ctx), error => hasFailureDetails(error) && error.code === 'AdmissionUncertain' && error.requestId === 'uncertain');
  assert.equal((await client.closed).reason, 'failed');
  await app.close(ctx);
  await app.close(ctx);
});

test('sqlite-reopen-and-failures: confirmed process exit before close/crash recovery', { timeout: 30000 }, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'genu-native-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  async function host(mode: string) {
    const child = fork(new URL('./fixtures/reopen.ts', import.meta.url), [directory, mode], { silent: true, execArgv: ['--no-env-file', '--no-install'] });
    let stderr = '';
    child.stderr!.on('data', data => { stderr += data; });
    const messages: RecordedEvent[] = [];
    child.on('message', message => { assert.ok(isRecordedEvent(message)); messages.push(message); });
    const ended = once(child, 'exit');
    t.after(() => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); });
    if (mode === 'crash' || mode === 'interrupt') {
      await until(() => messages.some(message => message.stage === 'partial'));
      child.kill(mode === 'crash' ? 'SIGKILL' : 'SIGINT');
    }
    const [code, signal] = await ended;
    if (mode === 'crash') assert.equal(signal, 'SIGKILL');
    else assert.equal(code, 0, stderr);
    return messages;
  }
  await host('complete');
  const missingModel = (await host('missing-model'))[0];
  assert.ok(missingModel.stage === 'expected-open-failure');
  assert.equal(missingModel.code, 'ModelUnavailable');
  const idle = await host('idle');
  assert.ok(idle[0].stage === 'initial');
  assert.equal(idle[0].view.completed!.text, 'saved answer');
  await host('crash');
  const recovered = await host('recover');
  assert.ok(recovered[0].stage === 'initial');
  assert.equal(recovered[0].view.pending, true);
  assert.equal(recovered[0].view.completed, undefined);
  assert.ok(recovered.some(message => message.stage === 'settled'));
  await host('interrupt');
  assert.ok((await host('recover')).some(message => message.stage === 'settled'));
  const missingCwd = (await host('missing-cwd'))[0];
  assert.ok(missingCwd.stage === 'expected-open-failure');
  assert.equal(missingCwd.code, 'ENOENT');
});

test('admission uncertainty preserves request identity and requires explicit unchanged-ID retry', { timeout: 10000 }, async t => {
  const reached = Promise.withResolvers<SubmissionId>(), hold = Promise.withResolvers<void>();
  const waitValue = createContextKey('wait caller value');
  const originalOpen = Harness.open;
  let delayed = false;
  t.mock.method(Harness, 'open', async (...args: Parameters<typeof originalOpen>) => {
    const harness = await originalOpen(...args);
    const get = harness.conversation.bind(harness);
    harness.conversation = async (...args) => {
      const native = await get(...args);
      if (!native) return native;
      return new Proxy(native, { get(target, key) {
        if (key === 'submit') return async (draft: Parameters<Conversation['submit']>[0], context: Context) => {
          const receipt = await target.submit(draft, context);
          if (!delayed) {
            assert.equal(context.value(waitValue), 'preserved');
            delayed = true; reached.resolve(receipt.id);
            await awaitWithContext(hold.promise, context);
          }
          return receipt;
        };
        const value = Reflect.get(target, key);
        return typeof value === 'function' ? value.bind(target) : value;
      } });
    };
    return harness;
  });
  const { app, native } = await open(t);
  const shared = withCancel(ctx);
  const client = await app.attach(rootId, () => {}, shared.context);
  const wait = withCancel(withContextValue(waitValue, 'preserved', ctx));
  const submitted = client.submit(input('immutable input', 'uncertain-id'), wait.context);
  const admittedId = await reached.promise;
  wait.cancel();
  await assert.rejects(submitted, error => hasFailureDetails(error) && error.code === 'AdmissionUncertain' && error.requestId === 'uncertain-id' && !!error.cause);
  assert.equal(shared.context.abortSignal!.aborted, false);
  const result = await client.submit(input('immutable input', 'uncertain-id'), ctx);
  assert.equal(result.receipt.id, admittedId);
  assert.equal(native.requests.length, 1);
});

test('native read/write/edit/bash execute only on fresh test-owned inputs', { timeout: 10000 }, async t => {
  const workspace = await mkdtemp(join(tmpdir(), 'genu-four-tools-'));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  const calls: NonNullable<FixtureStep['calls']> = [
    { id: 'write', name: 'write', arguments: { path: 'marker.txt', content: 'alpha\n' } },
    { id: 'read', name: 'read', arguments: { path: 'marker.txt' } },
    { id: 'edit', name: 'edit', arguments: { path: 'marker.txt', edits: [{ oldText: 'alpha', newText: 'beta' }] } },
    { id: 'bash', name: 'bash', arguments: { command: 'cat marker.txt' } },
  ];
  const native = fixture({ reply: (_request, n) => n <= calls.length ? [{ calls: [calls[n - 1]] }] : [{ text: 'tools completed' }] });
  native.agent.cwd = workspace;
  const app = await openApplication({ ...native, storage: new MemoryStorage() }, ctx);
  t.after(() => app.close(ctx));
  const client = await app.attach(rootId, () => {}, ctx);
  const result = await client.submit(input('four tools'), ctx);
  assert.equal(result.answer!.text, 'tools completed');
  const messages = native.requests.at(-1)!.context.messages;
  const results = messages.filter(message => message.role === 'toolResult');
  assert.equal(results.length, 4);
  assert.ok(results.every(message => !message.isError));
  assert.match(JSON.stringify(results.at(-1)), /beta/);
  assert.equal(await readFile(join(workspace, 'marker.txt'), 'utf8'), 'beta\n');
});

test('pending attach never replays the prior completed answer on later partial frames', { timeout: 10000 }, async t => {
  const gate = Promise.withResolvers<void>();
  const { app, native } = await open(t, { reply: (_request, n) => n === 1 ? [{ text: 'old answer' }]
    : [{ thinking: 'new work', gate: gate.promise }, { text: 'new answer' }] });
  const first = await app.attach(rootId, () => {}, ctx);
  await first.submit(input('old'), ctx);
  const pending = first.submit(input('new'), ctx);
  await until(() => native.requests.length === 2);
  const views: View[] = [];
  const joined = await app.attach(rootId, view => views.push(view), ctx);
  assert.equal(views[0].completed, undefined);
  gate.resolve();
  await pending;
  await until(() => views.some(view => view.completed?.text === 'new answer'));
  assert.ok(views.every(view => view.completed?.text !== 'old answer'));
  await joined.detach();
});

test('unanswered and missing persisted answer are explicit failures, not empty success', { timeout: 10000 }, async t => {
  const { app } = await open(t, { reply: () => [{ error: 'Invalid request fixture: not retryable.' }] });
  const views: View[] = [];
  const client = await app.attach(rootId, view => views.push(view), ctx);
  const result = await client.submit(input('unanswered'), ctx);
  assert.equal(result.receipt.status, 'unanswered');
  assert.equal(result.answer, undefined);
  assert.ok(views.some(view => view.problem?.code === 'Unanswered'));
  const originalOpen = Harness.open;
  t.mock.method(Harness, 'open', async (...args: Parameters<typeof originalOpen>) => {
    const native = await originalOpen(...args);
    const commit = native.commit.bind(native);
    native.commit = (change, context) => commit(tx => change(new Proxy(tx, {
      get(target, key) { return key === 'entry' ? async () => undefined : Reflect.get(target, key); },
    })), context);
    return native;
  });
  const second = await open(t);
  const missing = await second.app.attach(rootId, () => {}, ctx);
  await assert.rejects(missing.submit(input('missing-answer'), ctx), { code: 'ReconciliationFailed' });
});

test('opening-and-shutdown-order: cancelled root setup, invalid cwd, native join precedes environment cleanup', { timeout: 10000 }, async t => {
  const storage = new MemoryStorage();
  const originalCommit = storage.commit.bind(storage);
  const parent = withCancel(ctx);
  let closed = 0;
  const originalClose = storage.close.bind(storage);
  storage.close = async context => { closed++; assert.equal(context.abortSignal, undefined); return originalClose(context); };
  storage.commit = async (...args) => {
    const seq = await originalCommit(...args);
    parent.cancel();
    return seq;
  };
  await assert.rejects(openApplication({ ...fixture(), storage }, parent.context));
  assert.equal(closed, 1);
  const invalid = fixture(); invalid.agent.cwd = join(process.cwd(), 'test-owned-nonexistent-directory');
  await assert.rejects(openApplication({ ...invalid, storage: new MemoryStorage() }, ctx));

  const gate = Promise.withResolvers<void>();
  const native = fixture({ reply: () => [{ text: 'running' }, { gate: gate.promise, text: 'never' }] });
  const app = await openApplication({ ...native, storage: new MemoryStorage() }, ctx);
  t.after(() => app.close(ctx));
  const cleanup = NodeExecutionEnv.prototype.cleanup;
  let environmentCleaned = false;
  NodeExecutionEnv.prototype.cleanup = async function (context) {
    assert.ok(native.requests.every(request => request.ended), 'native provider invocation must join first');
    environmentCleaned = true;
    return cleanup.call(this, context);
  };
  t.after(() => { NodeExecutionEnv.prototype.cleanup = cleanup; });
  const client = await app.attach(rootId, () => {}, ctx);
  const pending = client.submit(input('close active'), ctx);
  await until(() => native.requests.length === 1);
  const rejected = assert.rejects(pending, { code: 'SubmissionWaitFailed' });
  await app.close(ctx);
  await rejected;
  assert.equal(environmentCleaned, true);
  assert.equal((await client.closed).reason, 'host_closed');
});

test('collapsed native watch frames retain the receipt-final answer', { timeout: 10000 }, async t => {
  const storage = new MemoryStorage();
  const scan = storage.scanSubmissions.bind(storage);
  const hold = Promise.withResolvers<void>(), burstDone = Promise.withResolvers<void>();
  let holdNext = false;
  storage.scanSubmissions = async (...args) => {
    const page = await scan(...args);
    if (holdNext) { holdNext = false; await hold.promise; }
    return page;
  };
  const burst = defineTool({ name: 'fixture_burst', description: 'Fixture progress', parameters: Type.Object({}),
    execute: async (_args, api, context) => {
      for (let tick = 0; tick < 140; tick++) {
        await api.commit(async tx => { (await tx.doc(LiveDoc, api.conversationId)).tools![0].details = { tick }; }, context);
      }
      burstDone.resolve();
      return { output: [{ type: 'text', text: 'complete' }], control: { terminate: true } };
    } });
  const { app } = await open(t, { extensions: [defineExtension({ name: 'burst', tools: [burst] })],
    reply: () => [{ text: 'burst answer', calls: [{ id: 'burst-call', name: 'fixture_burst', arguments: {} }] }] }, storage);
  const views: View[] = [];
  const client = await app.attach(rootId, view => views.push(view), ctx);
  holdNext = true;
  const result = client.submit(input('collapse'), ctx);
  await burstDone.promise;
  hold.resolve();
  const settled = await result;
  assert.equal(settled.answer!.text, 'burst answer');
  assert.equal(views.findLast(view => view.completed)!.completed!.taskId, settled.answer!.taskId);
  assert.ok(views.length < 140, 'the native bounded queue collapsed frames while delivery was held');
});

test('review-3: handoff final survives idle attach and newer completion during its initial read', { timeout: 10000 }, async t => {
  const storage = new MemoryStorage(), read = storage.scanSubmissions.bind(storage);
  const delayedClient = createContextKey('handoff idle read');
  const reached = Promise.withResolvers<void>(), release = Promise.withResolvers<void>();
  t.after(() => release.resolve());
  let delayed = false;
  storage.scanSubmissions = async (...args) => {
    if (args[3].value(delayedClient) && !delayed) { delayed = true; reached.resolve(); await release.promise; }
    return read(...args);
  };
  const handoff = defineTool({ name: 'fixture_handoff', description: 'Native handoff', parameters: Type.Object({}),
    execute: async () => ({ output: [], control: { handoff: 'New native context.' } }) });
  const { app } = await open(t, { extensions: [defineExtension({ name: 'handoff', tools: [handoff] })], reply: (_request, n) => n === 1 ? [
    { text: 'HANDOFF_FINAL' }, { text: 'HANDOFF_FINAL', calls: [{ id: 'handoff', name: 'fixture_handoff', arguments: {} }] },
  ] : [{ text: 'NEWER_FINAL' }] }, storage);
  const client = await app.attach(rootId, () => {}, ctx);
  const first = await client.submit(input('handoff'), ctx);
  const idle: View[] = [];
  const normal = await app.attach(rootId, view => idle.push(view), ctx);
  const frames: View[] = [];
  const attaching = app.attach(rootId, view => frames.push(view), withContextValue(delayedClient, true, ctx));
  await reached.promise;
  const newer = await client.submit(input('newer'), ctx);
  release.resolve();
  const late = await attaching;
  await until(() => frames.some(view => view.completed?.entryId === newer.answer!.entryId));
  assert.equal(idle[0].pending, false);
  assert.deepEqual(idle[0].completed, first.answer);
  assert.equal(idle[0].response, undefined);
  assert.deepEqual(frames[0].completed, first.answer, 'initial frame must not borrow a newer future completion');
  const ids = frames.filter(view => view.completed).map(view => view.completed!.entryId);
  assert.ok(ids.every((id, index) => index === 0 || id >= ids[index - 1]));
  await Promise.all([normal.detach(), late.detach()]);
});

test('review-4: cancellation after settlement keeps known identity through queued reconciliation', { timeout: 10000 }, async t => {
  const storage = new MemoryStorage(), scan = storage.scanSubmissions.bind(storage);
  const entered = Promise.withResolvers<void>(), release = Promise.withResolvers<void>(), settled = Promise.withResolvers<SettledSubmissionRecord>();
  t.after(() => release.resolve());
  let holdNext = false;
  storage.scanSubmissions = async (...args) => {
    if (holdNext) { holdNext = false; entered.resolve(); await release.promise; }
    return scan(...args);
  };
  const originalOpen = Harness.open;
  t.mock.method(Harness, 'open', async (...args: Parameters<typeof originalOpen>) => {
    const harness = await originalOpen(...args), get = harness.conversation.bind(harness);
    harness.conversation = async (...args) => {
      const native = await get(...args);
      if (!native) return native;
      return new Proxy(native, { get(target, key) {
        if (key === 'submit') return async (...args: Parameters<Conversation['submit']>) => {
          const receipt = await target.submit(...args);
          return { id: receipt.id, status: receipt.status.bind(receipt), abort: receipt.abort.bind(receipt),
            wait: async (context: Context) => { const record = await receipt.wait(context); settled.resolve(record); return record; } };
        };
        const value = Reflect.get(target, key);
        return typeof value === 'function' ? value.bind(target) : value;
      } });
    };
    return harness;
  });
  const { app } = await open(t, {}, storage);
  const client = await app.attach(rootId, () => {}, ctx), wait = withCancel(ctx);
  holdNext = true;
  const pending = client.submit(input('settled then cancelled', 'known-request'), wait.context);
  await entered.promise;
  const receipt = await settled.promise;
  assert.equal(receipt.status, 'done');
  await new Promise(resolve => setImmediate(resolve));
  const rejected = assert.rejects(pending, error => hasFailureDetails(error) && error.code === 'SubmissionWaitFailed' &&
    error.requestId === 'known-request' && error.submissionId === receipt.id && !!error.cause);
  wait.cancel();
  release.resolve();
  await rejected;
  assert.equal((await storage.submission(receipt.id, ctx))!.status, 'done');
});

test('non-joining watch stop: detach drains a held projection without any late observer', { timeout: 10000 }, async t => {
  const storage = new MemoryStorage();
  const scan = storage.scanSubmissions.bind(storage);
  const hold = Promise.withResolvers<void>(), reached = Promise.withResolvers<void>();
  let holdNext = false;
  storage.scanSubmissions = async (...args) => {
    const result = await scan(...args);
    if (holdNext) { holdNext = false; reached.resolve(); await hold.promise; }
    return result;
  };
  const { app } = await open(t, {}, storage);
  const views: View[] = [];
  const client = await app.attach(rootId, view => views.push(view), ctx);
  holdNext = true;
  const pending = client.submit(input('drain'), ctx);
  const rejected = assert.rejects(pending);
  await reached.promise;
  let detached = false;
  const ending = client.detach().then(() => { detached = true; });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(detached, false, 'stop alone is not a join');
  const count = views.length;
  hold.resolve();
  await ending;
  await rejected;
  assert.equal(views.length, count);
});
