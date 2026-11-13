import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { BACKGROUND_CONTEXT as ctx, withCancel, createContextKey, withContextValue, awaitWithContext } from '@earendil-works/chord/context';
import { MemoryStorage, ConversationBusy, defineExtension, defineTool, defineDoc, defineTask, Harness, LiveDoc, AgentDoc } from '@earendil-works/pi-durable';
import { openNodeSqliteStorage } from '@earendil-works/pi-durable/storage/sqlite/node';
import { Type } from '@earendil-works/pi-ai';
import type { Context } from '@earendil-works/chord';
import { NodeExecutionEnv } from '@earendil-works/pi-durable/env/node';
import { openApplication, isManagementFailure, type Application, type Input, type View } from '../src/application.ts';
import { fixture, until, assertStages, isRecordedEvent, type FixtureOptions, type FixtureStep, type RecordedEvent, type PersistedEvent } from './fixtures/provider.ts';
import { ROOT_CONVERSATION_ID as rootId, type JsonObject, type ConversationId, type TaskId, type EntryId, type SubmissionId, type SettledSubmissionRecord, type Conversation } from '@earendil-works/pi-durable';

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
  t.after(() => hold.resolve());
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
  hold.resolve(); // The Application retains raw admission independently of the cancelled waiter.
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
      get(target, key) {
        if (key === 'entry') return async () => undefined;
        const value = Reflect.get(target, key);
        return typeof value === 'function' ? value.bind(target) : value;
      },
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

const metadataDoc = defineDoc({ kind: 'genu.conversations', version: 1, scope: 'session',
  initial: (): { selectedId: number; items: Record<string, { title: string; deleted: boolean }> } => ({ selectedId: rootId, items: {} }) });
const parkedTask = defineTask({ name: 's2-parked', version: 1, initial: () => ({ phase: 'parked' as const }),
  phases: { parked: async () => { throw new Error('This unregistered fixture task must not dispatch.'); } },
  abort: async () => { throw new Error('This fixture must not abort.'); } });

test('s2: one SQLite store retains selection, context, latest answer, and two configured defaults', { timeout: 15000 }, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'genu-s2-store-'));
  const applications: Application[] = [];
  t.after(async () => { for (const app of applications) await app.close(ctx); await rm(directory, { recursive: true, force: true }); });
  const file = join(directory, 'one.sqlite');
  const a = fixture({ modelIds: ['a', 'b'], defaultModel: 'a', reply: () => [{ text: 'old answer' }] });
  const first = await openApplication({ ...a, storage: await openNodeSqliteStorage(file) }, ctx);
  applications.push(first);
  const root = await first.attach(first.defaultConversationId, () => {}, ctx);
  const answer = await root.submit(input('remember OLD_CONTEXT'), ctx);
  const empty: View[] = [];
  const newClient = await root.create('  Same name  ', view => empty.push(view), ctx);
  const createdId = newClient.conversationId;
  assert.notEqual(createdId, rootId);
  assert.equal(empty.length, 1);
  assert.equal(empty[0].completed, undefined);
  assert.equal(empty[0].response, undefined);
  assert.deepEqual(empty[0].conversation, { id: createdId, title: 'Same name' });
  assert.equal(first.defaultConversationId, createdId);
  assert.equal((await root.closed).reason, 'detached');
  const replay: View[] = [];
  const old = await newClient.open(rootId, view => replay.push(view), ctx);
  assert.deepEqual(replay[0].completed, answer.answer);
  assert.equal(replay[0].response, undefined);
  assert.equal(replay.filter(view => view.completed).length, 1);
  await first.close(ctx);

  const b = fixture({ modelIds: ['a', 'b'], defaultModel: 'b', reply: request => [{ text: `model ${request.modelId}` }] });
  const second = await openApplication({ ...b, storage: await openNodeSqliteStorage(file) }, ctx);
  applications.push(second);
  assert.equal(second.defaultConversationId, rootId);
  const restored = await second.attach(rootId, () => {}, ctx);
  assert.equal((await restored.submit(input('continue'), ctx)).answer!.text, 'model a');
  assert.match(JSON.stringify(b.requests[0].context.messages), /OLD_CONTEXT/);
  const fresh = await restored.create(undefined, () => {}, ctx);
  assert.equal((await fresh.submit(input('brand new'), ctx)).answer!.text, 'model b');
  assert.doesNotMatch(JSON.stringify(b.requests.at(-1)!.context.messages), /OLD_CONTEXT/);
  const listed = await fresh.list(ctx);
  assert.equal(listed.length, 3);
  assert.equal(listed.find(row => row.id === createdId)!.title, 'Same name');
  assert.equal(listed.find(row => row.id === fresh.conversationId)!.title, 'Untitled');
  await second.close(ctx);
  const third = await openApplication({ ...fixture({ modelIds: ['a', 'b'], defaultModel: 'b' }), storage: await openNodeSqliteStorage(file) }, ctx);
  applications.push(third);
  assert.equal(third.defaultConversationId, fresh.conversationId);
  assert.equal(old.conversationId, rootId);
  await third.close(ctx);
});

test('s2: Clients keep separate current IDs and viewers never persist startup selection', { timeout: 10000 }, async t => {
  const { app } = await open(t);
  const a = await app.attach(rootId, () => {}, ctx);
  const viewer = await app.attach(rootId, () => {}, ctx);
  const b = await a.create('duplicate', () => {}, ctx);
  assert.equal(viewer.conversationId, rootId);
  assert.equal(app.defaultConversationId, b.conversationId);
  const otherViewer = await app.attach(rootId, () => {}, ctx);
  assert.equal(app.defaultConversationId, b.conversationId);
  assert.equal((await viewer.list(ctx)).find(row => row.current)!.id, rootId);
  assert.equal((await b.list(ctx)).find(row => row.current)!.id, b.conversationId);
  await b.detach();
  assert.equal((await viewer.list(ctx)).find(row => row.id === b.conversationId)!.deleteRefusal, 'startup_selected');
  const replacement = await viewer.open(rootId, () => {}, ctx);
  assert.equal(app.defaultConversationId, rootId, 'opening current ID must deliberately select it again');
  assert.equal((await viewer.closed).reason, 'detached');
  assert.equal((await otherViewer.submit(input('independent'), ctx)).answer!.text, 'fixture answer');
  await replacement.detach();
});

test('s2: legacy list is noncreating and follows filtered-empty pages, owned rows, tombstones, and forks', { timeout: 15000 }, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'genu-s2-pages-'));
  let owner: Harness | Application | undefined;
  t.after(async () => { await owner?.close(ctx); await rm(directory, { recursive: true, force: true }); });
  const file = join(directory, 'pages.sqlite'), native = fixture();
  const harness = owner = await Harness.open(await openNodeSqliteStorage(file), native, ctx);
  const root = await harness.root(ctx, { agent: native.agent });
  const task = await root.commit(tx => tx.createTask(parkedTask, null, { ownership: { kind: 'conversation' } }), ctx);
  const owned = await harness.createConversation({ ownership: { kind: 'task', taskId: task } }, ctx);
  for (let index = 1; index < 520; index++) await harness.createConversation({ ownership: { kind: 'task', taskId: task } }, ctx);
  const entry = await root.commit(tx => tx.appendEntry(rootId, { kind: 'fixture' }), ctx);
  const forked = await root.fork(entry.id, { ownership: { kind: 'ownerless' } }, ctx);
  const hidden = await harness.createConversation({ ownership: { kind: 'ownerless' }, agent: native.agent }, ctx);
  await harness.commit(async tx => { (await tx.doc(metadataDoc)).items[String(hidden.id)] = { title: 'retained', deleted: true }; }, ctx);
  await harness.close(ctx);
  const app = owner = await openApplication({ ...native, storage: await openNodeSqliteStorage(file) }, ctx);
  const client = await app.attach(rootId, () => {}, ctx);
  assert.deepEqual((await client.list(ctx)).map(row => row.id), [rootId, forked.id]);
  await assert.rejects(client.open(owned.id, () => {}, ctx), error => isManagementFailure(error) && error.code === 'ConversationOwned');
  await assert.rejects(client.open(hidden.id, () => {}, ctx), error => isManagementFailure(error) && error.code === 'ConversationDeleted');
  await app.close(ctx);
  const retained = owner = await Harness.open(await openNodeSqliteStorage(file), native, ctx);
  assert.ok(await retained.conversation(hidden.id, ctx), 'logical deletion retains the native record');
  await retained.close(ctx);
  const pristine = await open(t);
  const reader = await pristine.app.attach(rootId, () => {}, ctx);
  await reader.list(ctx);
  assert.equal(await pristine.storage.findDocument({ kind: 'genu.conversations', scope: { kind: 'session' } }, 'current', ctx), undefined);
});

test('s2: candidate staging leaves source usable, emits nothing, and preserves borrowed lifetime', { timeout: 15000 }, async t => {
  const storage = new MemoryStorage(), scan = storage.scanSubmissions.bind(storage);
  const held = createContextKey<boolean>('s2 held lifetime');
  const reached = Promise.withResolvers<void>(), release = Promise.withResolvers<void>();
  t.after(() => release.resolve());
  let delay = false;
  storage.scanSubmissions = async (...args) => {
    if (delay && args[3].value(held)) { delay = false; reached.resolve(); await release.promise; }
    return scan(...args);
  };
  const { app } = await open(t, {}, storage);
  const borrowed = withCancel(withContextValue(held, true, ctx));
  const sourceViews: View[] = [], targetViews: View[] = [];
  const source = await app.attach(rootId, view => sourceViews.push(view), borrowed.context);
  const independent = await app.attach(rootId, () => {}, ctx);
  const command = withCancel(ctx);
  delay = true;
  const switching = source.create('target', view => targetViews.push(view), command.context);
  await reached.promise;
  assert.equal(targetViews.length, 0);
  assert.equal((await source.submit(input('during staging'), ctx)).answer!.text, 'fixture answer');
  assert.ok(sourceViews.some(view => view.completed));
  release.resolve();
  const target = await switching;
  assert.equal(targetViews[0].initial, true);
  assert.equal(targetViews[0].revision, 1);
  command.cancel();
  await source.detach();
  assert.equal((await target.submit(input('after command cancellation'), ctx)).answer!.text, 'fixture answer');
  borrowed.cancel();
  assert.equal((await target.closed).reason, 'detached');
  assert.equal((await independent.submit(input('independent lifetime'), ctx)).answer!.text, 'fixture answer');
});

test('s2: cancelled candidate and known acquisition failure preserve source and authentic errors', { timeout: 10000 }, async t => {
  const { app, storage } = await open(t);
  const source = await app.attach(rootId, () => {}, ctx);
  const command = withCancel(ctx); command.cancel();
  await assert.rejects(source.create('not created', () => {}, command.context), error => isManagementFailure(error) && error.code === 'Cancelled' && error.mutation === 'none');
  assert.equal((await source.list(ctx)).length, 1);
  for (const title of ['trailing newline\n', '\t', 'direction\u202e']) {
    await assert.rejects(source.create(title, () => {}, ctx), error => isManagementFailure(error) && error.code === 'InvalidInput' && error.mutation === 'none');
  }
  for (const id of [0, -1, 1.5, NaN, Number.MAX_SAFE_INTEGER + 1]) {
    await assert.rejects(source.open(id, () => {}, ctx), error => isManagementFailure(error) && error.code === 'InvalidInput' && error.mutation === 'none');
  }
  const scan = storage.scanSubmissions.bind(storage);
  let fail = true;
  storage.scanSubmissions = async (...args) => {
    if (fail) { fail = false; throw Object.assign(new Error('PRIVATE_NATIVE_TEXT'), { code: 'ModelUnavailable' }); }
    return scan(...args);
  };
  await assert.rejects(source.create('saved but not opened', () => {}, ctx), error => isManagementFailure(error) &&
    error.code === 'HostFailed' && error.mutation === 'committed' && !!error.createdId && error.selection?.state === 'unchanged' &&
    !error.message.includes('PRIVATE_NATIVE_TEXT') && error.cause instanceof Error && error.cause.message === 'PRIVATE_NATIVE_TEXT');
  assert.equal(app.defaultConversationId, rootId);
  assert.equal((await source.submit(input('source survived failure'), ctx)).answer!.text, 'fixture answer');
  assert.equal(isManagementFailure({ code: 'ModelUnavailable', message: 'fake' }), false);
});

test('s2: raw native admission retains the lane after caller cancellation', { timeout: 10000 }, async t => {
  const storage = new MemoryStorage(), commit = storage.commit.bind(storage);
  const reached = Promise.withResolvers<void>(), release = Promise.withResolvers<void>();
  t.after(() => release.resolve());
  let hold = false;
  storage.commit = async (writes, context) => {
    if (hold && writes.some(write => write.type === 'submission')) { hold = false; reached.resolve(); await release.promise; }
    return commit(writes, context);
  };
  const { app } = await open(t, {}, storage);
  const client = await app.attach(rootId, () => {}, ctx);
  hold = true;
  const wait = withCancel(ctx), submitted = client.submit(input('raw receipt'), wait.context);
  await reached.promise;
  wait.cancel();
  await assert.rejects(submitted, { code: 'AdmissionUncertain' });
  let listed = false;
  const listing = client.list(ctx).then(rows => { listed = true; return rows; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(listed, false, 'management cannot overtake raw settlement');
  release.resolve();
  await listing;
  const result = await client.submit(input('raw receipt'), ctx);
  assert.equal(result.receipt.status, 'done');
});

for (const kind of ['selected', 'unselected-queued', 'unselected-placed', 'owned-background', 'cwd', 'extension', 'tool', 'model-tool', 'deleted-owner'] as const) {
  test(`s2: paused startup validates ${kind} before any new dispatch`, { timeout: 10000 }, async t => {
    const directory = await mkdtemp(join(tmpdir(), 'genu-s2-preflight-'));
    let owner: Harness | undefined;
    t.after(async () => { await owner?.close(ctx); await rm(directory, { recursive: true, force: true }); });
    const file = join(directory, 'startup.sqlite'), saved = fixture({ modelIds: ['a', 'b'], defaultModel: 'b' });
    const seed = owner = await Harness.open(await openNodeSqliteStorage(file), saved, ctx);
    const root = await seed.root(ctx, { agent: saved.agent });
    const older = await seed.createConversation({ ownership: { kind: 'ownerless' }, agent: { ...saved.agent, model: { provider: 'fixture', modelId: 'a' } } }, ctx);
    let invalid = older;
    if (kind === 'owned-background' || kind === 'deleted-owner') {
      if (kind === 'owned-background') await older.configure({ model: saved.agent.model }, ctx);
      const owner = await older.commit(tx => tx.createTask(parkedTask, null, { ownership: { kind: 'conversation' }, background: true }), ctx);
      invalid = await seed.createConversation({ ownership: { kind: 'task', taskId: owner } }, ctx);
      await invalid.configure({ model: { provider: 'fixture', modelId: 'a' } }, ctx);
    }
    if (kind === 'cwd') await invalid.configure({ model: saved.agent.model, cwd: join(process.cwd(), 's2-missing-cwd') }, ctx);
    if (['extension', 'tool', 'model-tool'].includes(kind)) {
      await invalid.configure({ model: saved.agent.model }, ctx);
      await invalid.commit(async tx => {
        const doc = await tx.doc(AgentDoc, invalid.id);
        if (kind === 'extension') doc.extensions = { add: ['missing-extension'] };
        else if (kind === 'tool') doc.tools = ['missing-tool'];
        else doc.modelTools = { add: ['missing-model-tool'] };
      }, ctx);
    }
    await seed.commit(async tx => {
      if (kind === 'unselected-queued') await tx.createSubmission({ type: 'input', conversationId: invalid.id, status: 'queued' });
      if (kind === 'unselected-placed') {
        const entry = await tx.appendEntry(invalid.id, { kind: 'fixture' });
        await tx.createSubmission({ type: 'input', conversationId: invalid.id, status: 'placed', entry: entry.id });
      }
      if (kind === 'owned-background' || kind === 'deleted-owner') {
        await tx.createTask(parkedTask, null, { ownership: { kind: 'conversation' }, conversationId: invalid.id, background: true });
      }
      const doc = await tx.doc(metadataDoc);
      doc.selectedId = kind.startsWith('unselected') || kind === 'owned-background' || kind === 'deleted-owner' ? root.id : older.id;
      if (kind === 'deleted-owner') doc.items[String(older.id)] = { title: 'retained', deleted: true };
    }, ctx);
    const history = await seed.commit(tx => tx.appendEntry(invalid.id, { kind: 'fixture', data: { text: 'retain this history' } }), ctx);
    const agentBefore = await seed.snapshot(AgentDoc, invalid.id, ctx);
    await seed.close(ctx);
    const native = fixture({ modelIds: ['b'], defaultModel: 'b' });
    await assert.rejects(openApplication({ ...native, storage: await openNodeSqliteStorage(file) }, ctx), error => kind === 'cwd'
      ? hasFailureDetails(error) && error.code === 'ENOENT'
      : isManagementFailure(error) && error.code === (kind === 'extension' ? 'ExtensionUnavailable' :
        kind === 'tool' || kind === 'model-tool' ? 'ToolUnavailable' : kind === 'deleted-owner' ? 'ConversationDeleted' : 'ModelUnavailable'));
    assert.equal(native.requests.length, 0);
    const retained = owner = await Harness.open(await openNodeSqliteStorage(file), saved, ctx);
    assert.deepEqual(await retained.snapshot(AgentDoc, invalid.id, ctx), agentBefore);
    assert.deepEqual(await retained.commit(tx => tx.entry(history.id), ctx), history);
    await retained.close(ctx);
    assert.equal(agentBefore?.model?.modelId, ['cwd', 'extension', 'tool', 'model-tool'].includes(kind) ? 'b' : 'a');
  });
}

test('s2: cancellation during candidate acquisition discards only the candidate', { timeout: 10000 }, async t => {
  const storage = new MemoryStorage(), scan = storage.scanSubmissions.bind(storage);
  const reached = Promise.withResolvers<void>(), release = Promise.withResolvers<void>();
  t.after(() => release.resolve());
  let held = false;
  storage.scanSubmissions = async (...args) => {
    if (held && args[0].conversationId !== rootId) { held = false; reached.resolve(); await release.promise; }
    return scan(...args);
  };
  const { app } = await open(t, {}, storage);
  const source = await app.attach(rootId, () => {}, ctx), command = withCancel(ctx);
  const views: View[] = [];
  held = true;
  const creating = source.create('saved candidate', view => views.push(view), command.context);
  await reached.promise;
  command.cancel();
  await assert.rejects(creating, error => isManagementFailure(error) && error.code === 'Cancelled' &&
    error.mutation === 'committed' && !!error.createdId && error.selection?.state === 'unchanged');
  assert.equal((await source.submit(input('still active'), ctx)).answer!.text, 'fixture answer');
  release.resolve();
  assert.equal(views.length, 0);
  assert.equal(app.defaultConversationId, rootId);
  assert.equal((await source.list(ctx)).length, 2);
});

test('s2: concurrent opens have one winner and an independent Client remains active', { timeout: 10000 }, async t => {
  const storage = new MemoryStorage(), scan = storage.scanSubmissions.bind(storage);
  const reached = Promise.withResolvers<void>(), release = Promise.withResolvers<void>();
  t.after(() => release.resolve());
  let held = 0;
  storage.scanSubmissions = async (...args) => {
    if (held > 0) { if (--held === 0) reached.resolve(); await release.promise; }
    return scan(...args);
  };
  const { app } = await open(t, {}, storage);
  const source = await app.attach(rootId, () => {}, ctx), independent = await app.attach(rootId, () => {}, ctx);
  held = 2;
  const aViews: View[] = [], bViews: View[] = [];
  const a = source.open(rootId, view => aViews.push(view), ctx), b = source.open(rootId, view => bViews.push(view), ctx);
  await reached.promise;
  assert.equal(aViews.length + bViews.length, 0);
  release.resolve();
  const outcomes = await Promise.allSettled([a, b]);
  assert.equal(outcomes.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(aViews.length + bViews.length, 1);
  const rejected = outcomes.find(result => result.status === 'rejected');
  assert.ok(rejected?.status === 'rejected' && isManagementFailure(rejected.reason) && rejected.reason.code === 'ClientClosed');
  assert.equal((await independent.submit(input('unaffected'), ctx)).answer!.text, 'fixture answer');
});

test('s2: cancellation during raw selection reports uncertainty, then finishes committed handover', { timeout: 10000 }, async t => {
  const storage = new MemoryStorage(), commit = storage.commit.bind(storage);
  const reached = Promise.withResolvers<void>(), release = Promise.withResolvers<void>();
  t.after(() => release.resolve());
  let held = false;
  storage.commit = async (...args) => { if (held) { held = false; reached.resolve(); await release.promise; } return commit(...args); };
  const { app } = await open(t, {}, storage);
  const root = await app.attach(rootId, () => {}, ctx), target = await root.create('target', () => {}, ctx);
  const source = await target.open(rootId, () => {}, ctx), command = withCancel(ctx), views: View[] = [];
  held = true;
  const switching = source.open(target.conversationId, view => views.push(view), command.context);
  await reached.promise;
  assert.equal(app.defaultConversationId, rootId);
  command.cancel();
  await assert.rejects(switching, error => isManagementFailure(error) && error.code === 'Cancelled' &&
    error.mutation === 'uncertain' && error.selection?.state === 'uncertain');
  assert.equal(views.length, 0);
  release.resolve();
  await until(() => app.defaultConversationId === target.conversationId && views.length === 1);
  assert.equal((await source.closed).reason, 'detached');
  assert.equal(views[0].initial, true);
});

test('s2: postcommit cancellation joins old projection before activation and drops stale delivery', { timeout: 10000 }, async t => {
  const storage = new MemoryStorage(), scan = storage.scanSubmissions.bind(storage);
  const reached = Promise.withResolvers<void>(), release = Promise.withResolvers<void>();
  t.after(() => release.resolve());
  let held = false;
  storage.scanSubmissions = async (...args) => {
    if (held && args[0].conversationId === rootId) { held = false; reached.resolve(); await release.promise; }
    return scan(...args);
  };
  const { app, native } = await open(t, {}, storage);
  const root = await app.attach(rootId, () => {}, ctx), target = await root.create('target', () => {}, ctx);
  const sourceViews: View[] = [], views: View[] = [];
  const source = await target.open(rootId, view => sourceViews.push(view), ctx);
  held = true;
  const submitted = source.submit(input('old projection'), ctx), rejected = assert.rejects(submitted);
  await reached.promise;
  const command = withCancel(ctx), switching = source.open(target.conversationId, view => views.push(view), command.context);
  await until(() => app.defaultConversationId === target.conversationId);
  const sourceCount = sourceViews.length;
  assert.equal(views.length, 0, 'activation must wait for the source projector to join');
  command.cancel();
  await assert.rejects(switching, error => isManagementFailure(error) && error.mutation === 'committed' && error.selection?.state === 'committed');
  release.resolve();
  await rejected;
  await until(() => views.length === 1);
  assert.equal(sourceViews.length, sourceCount);
  assert.equal(native.requests.length, 1);
});

test('s2: uncertain native selection is fatal and close starts before joining a blocked acquisition', { timeout: 10000 }, async t => {
  const storage = new MemoryStorage(), commit = storage.commit.bind(storage);
  let fail = false;
  storage.commit = async (...args) => { if (fail) throw new Error('PRIVATE_COMMIT_FAILURE'); return commit(...args); };
  const { app } = await open(t, {}, storage);
  const root = await app.attach(rootId, () => {}, ctx), target = await root.create('target', () => {}, ctx);
  const source = await target.open(rootId, () => {}, ctx);
  fail = true;
  await assert.rejects(source.open(target.conversationId, () => {}, ctx), error => isManagementFailure(error) &&
    error.code === 'SelectionUncertain' && error.mutation === 'uncertain' && !error.message.includes('PRIVATE_COMMIT_FAILURE'));
  assert.ok(isManagementFailure(await app.failure));
  await app.close(ctx);

  const originalOpen = Harness.open;
  const reached = Promise.withResolvers<void>(), release = Promise.withResolvers<void>(), nativeClosing = Promise.withResolvers<void>();
  t.after(() => release.resolve());
  let hold = false;
  t.mock.method(Harness, 'open', async (...args: Parameters<typeof originalOpen>) => {
    const harness = await originalOpen(...args), get = harness.conversation.bind(harness), close = harness.close.bind(harness);
    harness.close = context => { nativeClosing.resolve(); return close(context); };
    harness.conversation = async (...args) => {
      const conversation = await get(...args);
      if (!conversation) return conversation;
      const watch = conversation.watch.bind(conversation);
      conversation.watch = async context => { if (hold) { hold = false; reached.resolve(); await release.promise; } return watch(context); };
      return conversation;
    };
    return harness;
  });
  const second = await open(t);
  const client = await second.app.attach(rootId, () => {}, ctx);
  hold = true;
  const opening = client.create('held', () => {}, ctx), rejected = assert.rejects(opening);
  await reached.promise;
  const closing = second.app.close(ctx);
  await nativeClosing.promise;
  release.resolve();
  await Promise.all([closing, rejected]);
  assert.equal((await client.closed).reason, 'host_closed');
});

test('s2: hidden idle root does not block a saved selection, but invalid metadata never falls back', { timeout: 10000 }, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'genu-s2-hidden-'));
  const file = join(directory, 'hidden.sqlite'), native = fixture();
  let owner: Harness | Application | undefined;
  t.after(async () => { await owner?.close(ctx); await rm(directory, { recursive: true, force: true }); });
  const seed = owner = await Harness.open(await openNodeSqliteStorage(file), native, ctx);
  const root = await seed.root(ctx, { agent: { ...native.agent, model: { provider: 'missing', modelId: 'missing' }, cwd: join(directory, 'missing') } });
  const visible = await seed.createConversation({ ownership: { kind: 'ownerless' }, agent: native.agent }, ctx);
  await seed.commit(async tx => { const doc = await tx.doc(metadataDoc); doc.selectedId = visible.id; doc.items[String(root.id)] = { title: 'hidden', deleted: true }; }, ctx);
  await seed.close(ctx);
  const app = owner = await openApplication({ ...native, storage: await openNodeSqliteStorage(file) }, ctx);
  assert.equal(app.defaultConversationId, visible.id);
  const client = await app.attach(visible.id, () => {}, ctx);
  assert.deepEqual((await client.list(ctx)).map(row => row.id), [visible.id]);
  await app.close(ctx);
  const corrupt = owner = await Harness.open(await openNodeSqliteStorage(file), native, ctx);
  await corrupt.commit(async tx => { (await tx.doc(metadataDoc)).selectedId = rootId; }, ctx);
  await corrupt.close(ctx);
  await assert.rejects(openApplication({ ...native, storage: await openNodeSqliteStorage(file) }, ctx), error => isManagementFailure(error) && error.code === 'ConversationDeleted');
  assert.equal(native.requests.length, 0);
});

test('s2: startup metadata validation rejects corrupt shapes and versions without fallback', { timeout: 10000 }, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'genu-s2-metadata-'));
  let owner: Harness | undefined;
  t.after(async () => { await owner?.close(ctx); await rm(directory, { recursive: true, force: true }); });
  const cases: { version: number; value: JsonObject; code: string }[] = [
    { version: 1, value: { selectedId: rootId, items: {}, unexpected: true }, code: 'MetadataInvalid' },
    { version: 1, value: { selectedId: rootId, items: { '01': { title: 'bad key', deleted: false } } }, code: 'MetadataInvalid' },
    { version: 1, value: { selectedId: rootId, items: { '1': { title: 'bad\ntitle', deleted: false } } }, code: 'MetadataInvalid' },
    { version: 1, value: { selectedId: rootId, items: { '1': { title: 'missing flag' } } }, code: 'MetadataInvalid' },
    { version: 1, value: { selectedId: rootId, items: { '1': { title: 'wrong flag', deleted: 'false' } } }, code: 'MetadataInvalid' },
    { version: 1, value: { selectedId: rootId, items: [] }, code: 'MetadataInvalid' },
    { version: 1, value: { selectedId: 1.5, items: {} }, code: 'MetadataInvalid' },
    { version: 1, value: { selectedId: 123456789, items: {} }, code: 'ConversationNotFound' },
    { version: 2, value: { selectedId: rootId, items: {} }, code: 'MetadataInvalid' },
  ];
  for (const [index, item] of cases.entries()) {
    const file = join(directory, `${index}.sqlite`), native = fixture();
    owner = await Harness.open(await openNodeSqliteStorage(file), native, ctx);
    await owner.root(ctx, { agent: native.agent });
    const token = defineDoc({ kind: 'genu.conversations', version: item.version, scope: 'session', initial: () => item.value });
    await owner.commit(tx => tx.doc(token), ctx);
    await owner.close(ctx);
    await assert.rejects(openApplication({ ...native, storage: await openNodeSqliteStorage(file) }, ctx), error => isManagementFailure(error) && error.code === item.code);
    assert.equal(native.requests.length, 0);
  }
});

test('s2: paused recovery reconciles an unselected input and routes owned problems to the ownerless ancestor', { timeout: 10000 }, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'genu-s2-recovery-'));
  let owner: Harness | Application | undefined;
  t.after(async () => { await owner?.close(ctx); await rm(directory, { recursive: true, force: true }); });
  const file = join(directory, 'recovery.sqlite'), gate = Promise.withResolvers<void>();
  const oldNative = fixture({ reply: () => [{ text: 'partial' }, { gate: gate.promise, text: 'never' }] });
  const seed = owner = await Harness.open(await openNodeSqliteStorage(file), oldNative, ctx);
  await seed.root(ctx, { agent: oldNative.agent });
  const older = await seed.createConversation({ ownership: { kind: 'ownerless' }, agent: oldNative.agent }, ctx);
  const admitted = await older.submit({ type: 'input', content: 'unselected saved input', requestId: 'recover-other' }, ctx);
  await until(() => oldNative.requests.length === 1);
  await seed.close(ctx);
  assert.ok(oldNative.requests[0].ended);
  const native = fixture({ reply: () => [{ text: 'recovered elsewhere' }] });
  const app = owner = await openApplication({ ...native, storage: await openNodeSqliteStorage(file) }, ctx);
  assert.equal(native.requests.length, 0);
  const root = await app.attach(rootId, () => {}, ctx);
  await until(() => native.requests.length === 1 && native.requests[0].ended);
  const views: View[] = [];
  const restored = await root.open(older.id, view => views.push(view), ctx);
  await until(() => views.some(view => view.completed?.text === 'recovered elsewhere'));
  assert.match(JSON.stringify(native.requests[0].context.messages), /unselected saved input/);
  assert.equal(admitted.id > 0, true);
  await restored.detach();
  await app.close(ctx);

  const blocked = owner = await Harness.open(await openNodeSqliteStorage(file), native, ctx);
  const parent = await blocked.createConversation({ ownership: { kind: 'ownerless' }, agent: native.agent }, ctx);
  const task = await parent.commit(tx => tx.createTask(parkedTask, null, { ownership: { kind: 'conversation' }, background: true }), ctx);
  const child = await blocked.createConversation({ ownership: { kind: 'task', taskId: task } }, ctx);
  await child.commit(tx => tx.createTask(parkedTask, null, { ownership: { kind: 'conversation' }, background: true }), ctx);
  await blocked.close(ctx);
  const routing = owner = await openApplication({ ...native, storage: await openNodeSqliteStorage(file) }, ctx);
  const selectedViews: View[] = [];
  const client = await routing.attach(routing.defaultConversationId, view => selectedViews.push(view), ctx);
  const rows = await client.list(ctx);
  assert.ok(rows.find(row => row.id === parent.id)!.problems.some(problem => problem.conversationId === child.id && problem.code === 'BlockedWork'));
  assert.ok(selectedViews.every(view => !view.problem), 'unrelated owned work must not become this Client\'s problem');
});

test('s2: committed source cleanup failure notifies fatal ownership, but observer failure stays local', { timeout: 10000 }, async t => {
  const originalOpen = Harness.open;
  let failStop = false;
  t.mock.method(Harness, 'open', async (...args: Parameters<typeof originalOpen>) => {
    const harness = await originalOpen(...args), get = harness.conversation.bind(harness);
    harness.conversation = async (...args) => {
      const conversation = await get(...args);
      if (!conversation) return conversation;
      const watch = conversation.watch.bind(conversation);
      conversation.watch = async context => {
        const handle = await watch(context), stop = handle.stop.bind(handle);
        handle.stop = async () => { const result = await stop(); if (failStop) { failStop = false; throw new Error('source join failed'); } return result; };
        return handle;
      };
      return conversation;
    };
    return harness;
  });
  const { app } = await open(t);
  const root = await app.attach(rootId, () => {}, ctx), target = await root.create('target', () => {}, ctx);
  const source = await target.open(rootId, () => {}, ctx);
  failStop = true;
  await assert.rejects(source.open(target.conversationId, () => {}, ctx), error => isManagementFailure(error) && error.code === 'HostFailed' &&
    error.mutation === 'committed' && error.selection?.state === 'committed');
  const fatal = await app.failure;
  assert.equal(fatal.mutation, 'committed');
  assert.equal(app.defaultConversationId, target.conversationId);
  await app.close(ctx);

  const second = await open(t);
  const a = await second.app.attach(rootId, () => {}, ctx), peer = await second.app.attach(rootId, () => {}, ctx);
  await assert.rejects(a.create('observer failure', () => { throw new Error('renderer failed'); }, ctx), error => isManagementFailure(error) && error.mutation === 'committed');
  assert.equal((await peer.submit(input('peer survives renderer'), ctx)).answer!.text, 'fixture answer');
});

test('s3: five operations share one SQLite store and retain logically deleted native history', { timeout: 15000 }, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'genu-s3-crud-'));
  let owner: Application | Harness | undefined;
  t.after(async () => { await owner?.close(ctx); await rm(directory, { recursive: true, force: true }); });
  const file = join(directory, 'one.sqlite'), native = fixture();
  const storage = await openNodeSqliteStorage(file);
  const app = owner = await openApplication({ ...native, storage }, ctx);
  const root = await app.attach(rootId, () => {}, ctx);
  const answered = await root.submit(input('remember retained parent context'), ctx);
  const agent = await storage.findDocument({ kind: 'pi.agent', scope: { kind: 'conversation', conversationId: rootId } }, 'current', ctx);
  assert.ok(agent);
  const before = { agent: await storage.document(agent.id, 'current', ctx),
    entries: await storage.scanEntries({ conversationId: rootId }, 256, undefined, ctx),
    receipts: await storage.scanSubmissions({ conversationId: rootId }, 256, undefined, ctx) };
  assert.deepEqual(await root.rename(rootId, '  Shared name  ', ctx), { id: rootId, title: 'Shared name' });
  const created = await root.create('Shared name', () => {}, ctx);
  const id = created.conversationId;
  assert.notEqual(id, rootId + 1, 'native IDs are not list positions');
  const replay: View[] = [];
  const reopened = await created.open(rootId, view => replay.push(view), ctx);
  assert.deepEqual(replay[0].completed, answered.answer);
  const selected = await reopened.open(id, () => {}, ctx);
  assert.equal((await selected.list(ctx)).filter(row => row.title === 'Shared name').length, 2);
  const provider = await storage.findDocument({ kind: 'pi.provider', scope: { kind: 'conversation', conversationId: rootId } }, 'current', ctx);
  assert.ok(provider);
  const retained = { record: await storage.conversation(rootId, ctx), provider: await storage.document(provider.id, 'current', ctx),
    tasks: await storage.scanTasks({ conversationId: rootId }, 256, undefined, ctx) };
  assert.deepEqual(await selected.delete({ id: rootId, title: 'Shared name' }, ctx), { id: rootId, title: 'Shared name' });
  assert.deepEqual({ record: await storage.conversation(rootId, ctx), provider: await storage.document(provider.id, 'current', ctx),
    tasks: await storage.scanTasks({ conversationId: rootId }, 256, undefined, ctx) }, retained);
  assert.deepEqual({ agent: await storage.document(agent.id, 'current', ctx),
    entries: await storage.scanEntries({ conversationId: rootId }, 256, undefined, ctx),
    receipts: await storage.scanSubmissions({ conversationId: rootId }, 256, undefined, ctx) }, before);
  assert.deepEqual((await selected.list(ctx)).map(row => row.id), [id]);
  await assert.rejects(selected.open(rootId, () => {}, ctx), error => isManagementFailure(error) && error.code === 'ConversationDeleted');
  await assert.rejects(selected.rename(rootId, 'not restored', ctx), error => isManagementFailure(error) && error.code === 'ConversationDeleted');
  await app.close(ctx);
  const saved = owner = await Harness.open(await openNodeSqliteStorage(file), native, ctx);
  assert.ok(await saved.conversation(rootId, ctx));
  assert.equal((await saved.snapshot(metadataDoc, ctx))!.items[String(rootId)].deleted, true);
  const parent = await saved.conversation(rootId, ctx);
  assert.ok(parent && answered.answer);
  const forked = await parent.fork(answered.answer.entryId, { ownership: { kind: 'ownerless' } }, ctx);
  await saved.close(ctx);
  const restarted = owner = await openApplication({ ...native, storage: await openNodeSqliteStorage(file) }, ctx);
  assert.equal(restarted.defaultConversationId, id, 'a hidden root must not replace startup selection');
  const client = await restarted.attach(id, () => {}, ctx);
  const fork = await client.open(forked.id, () => {}, ctx);
  await fork.submit(input('continue parent context'), ctx);
  assert.match(JSON.stringify(native.requests.at(-1)!.context.messages), /remember retained parent context/);
});

test('s3: rename trims safely, keeps selection and saved agent, and refreshes later views', { timeout: 10000 }, async t => {
  const { app, storage } = await open(t);
  const views: View[] = [];
  const client = await app.attach(rootId, view => views.push(view), ctx);
  const document = await storage.findDocument({ kind: 'pi.agent', scope: { kind: 'conversation', conversationId: rootId } }, 'current', ctx);
  assert.ok(document);
  const agent = await storage.document(document.id, 'current', ctx);
  for (const title of ['', '   ', 'line\n', '\ttitle', 'direction\u202e', '\u2028']) {
    await assert.rejects(client.rename(rootId, title, ctx), error => isManagementFailure(error) && error.code === 'InvalidInput' && error.mutation === 'none');
  }
  const cancelled = withCancel(ctx); cancelled.cancel();
  await assert.rejects(client.rename(rootId, 'not saved', cancelled.context), error => isManagementFailure(error) && error.code === 'Cancelled' && error.mutation === 'none');
  assert.equal(await storage.findDocument({ kind: 'genu.conversations', scope: { kind: 'session' } }, 'current', ctx), undefined);
  const commit = storage.commit.bind(storage);
  let commits = 0;
  storage.commit = async (...args) => { commits++; return commit(...args); };
  assert.deepEqual(await client.rename(rootId, 'Untitled', ctx), { id: rootId, title: 'Untitled' });
  assert.equal(commits, 0, 'same title does not create metadata');
  await client.rename(rootId, '  A  title  ', ctx);
  assert.equal(app.defaultConversationId, rootId);
  assert.deepEqual(await storage.document(document.id, 'current', ctx), agent);
  await client.submit(input('after rename'), ctx);
  assert.ok(views.slice(1).every(view => view.conversation.title === 'A  title'));
  const peer = await app.attach(rootId, () => {}, ctx);
  const snapshot = (await client.list(ctx))[0];
  await peer.rename(rootId, 'changed by peer', ctx);
  await assert.rejects(client.delete({ id: rootId, title: snapshot.title }, ctx), error => isManagementFailure(error) && error.code === 'TitleChanged' && error.mutation === 'none');
});

test('s3: deletion distinguishes current, startup selection, attached, changed title, missing, and deleted', { timeout: 10000 }, async t => {
  const { app } = await open(t);
  const current = await app.attach(rootId, () => {}, ctx), creator = await app.attach(rootId, () => {}, ctx);
  const target = await creator.create('target', () => {}, ctx), id = target.conversationId;
  await target.detach();
  const rows = await current.list(ctx);
  assert.equal(rows.find(row => row.id === rootId)!.deleteRefusal, 'current');
  assert.equal(rows.find(row => row.id === id)!.deleteRefusal, 'startup_selected');
  await assert.rejects(current.delete({ id: rootId, title: 'Untitled' }, ctx), error => isManagementFailure(error) && error.code === 'CurrentConversation');
  await assert.rejects(current.delete({ id, title: 'target' }, ctx), error => isManagementFailure(error) && error.code === 'StartupSelected');
  const selected = await current.open(rootId, () => {}, ctx);
  const viewer = await app.attach(id, () => {}, ctx);
  assert.equal((await selected.list(ctx)).find(row => row.id === id)!.deleteRefusal, 'attached');
  await assert.rejects(selected.delete({ id, title: 'target' }, ctx), error => isManagementFailure(error) && error.code === 'ConversationAttached');
  await viewer.rename(id, 'changed', ctx);
  await viewer.detach();
  await assert.rejects(selected.delete({ id, title: 'target' }, ctx), error => isManagementFailure(error) && error.code === 'TitleChanged');
  assert.equal((await selected.list(ctx)).find(row => row.id === id)!.deleteRefusal, null);
  const cancelled = withCancel(ctx); cancelled.cancel();
  await assert.rejects(selected.delete({ id, title: 'changed' }, cancelled.context), error => isManagementFailure(error) && error.code === 'Cancelled' && error.mutation === 'none');
  await selected.delete({ id, title: 'changed' }, ctx);
  await assert.rejects(selected.delete({ id, title: 'changed' }, ctx), error => isManagementFailure(error) && error.code === 'ConversationDeleted');
  await assert.rejects(selected.delete({ id: 123456789, title: 'missing' }, ctx), error => isManagementFailure(error) && error.code === 'ConversationNotFound');
  await assert.rejects(selected.rename(123456789, 'missing', ctx), error => isManagementFailure(error) && error.code === 'ConversationNotFound');
  await assert.rejects(current.rename(rootId, 'sealed source', ctx), error => isManagementFailure(error) && error.code === 'ClientClosed');
  for (const id of [0, -1, NaN, Number.MAX_SAFE_INTEGER + 1]) {
    await assert.rejects(selected.delete({ id, title: 'invalid' }, ctx), error => isManagementFailure(error) && error.code === 'InvalidInput');
  }
});

test('s3: a staged native acquisition pins its target against logical deletion', { timeout: 10000 }, async t => {
  const originalOpen = Harness.open, entered = Promise.withResolvers<void>(), release = Promise.withResolvers<void>();
  t.after(() => release.resolve());
  let hold: ConversationId | undefined;
  t.mock.method(Harness, 'open', async (...args: Parameters<typeof originalOpen>) => {
    const harness = await originalOpen(...args), get = harness.conversation.bind(harness);
    harness.conversation = async (...args) => {
      const conversation = await get(...args);
      if (!conversation) return conversation;
      const watch = conversation.watch.bind(conversation);
      conversation.watch = async context => { if (hold === conversation.id) { hold = undefined; entered.resolve(); await release.promise; } return watch(context); };
      return conversation;
    };
    return harness;
  });
  const { app } = await open(t);
  const root = await app.attach(rootId, () => {}, ctx), target = await root.create('target', () => {}, ctx);
  const source = await target.create('source', () => {}, ctx), peer = await app.attach(source.conversationId, () => {}, ctx);
  hold = target.conversationId;
  const views: View[] = [], command = withCancel(ctx);
  const opening = source.open(target.conversationId, view => views.push(view), command.context);
  await entered.promise;
  assert.equal((await peer.list(ctx)).find(row => row.id === target.conversationId)!.deleteRefusal, 'opening');
  await assert.rejects(peer.delete({ id: target.conversationId, title: 'target' }, ctx), error => isManagementFailure(error) && error.code === 'ConversationOpening');
  await peer.rename(target.conversationId, 'renamed while staged', ctx);
  release.resolve();
  const opened = await opening;
  assert.equal((await opened.list(ctx)).find(row => row.current)!.title, 'renamed while staged');
  assert.equal(views[0].conversation.title, 'renamed while staged');
});

test('s3: raw admission cannot be overtaken by delete after the private input waiter cancels', { timeout: 10000 }, async t => {
  const storage = new MemoryStorage(), commit = storage.commit.bind(storage);
  const entered = Promise.withResolvers<void>(), release = Promise.withResolvers<void>(), model = Promise.withResolvers<void>();
  t.after(() => { release.resolve(); model.resolve(); });
  let hold = false;
  storage.commit = async (writes, context) => {
    if (hold && writes.some(write => write.type === 'submission')) { hold = false; entered.resolve(); await release.promise; }
    return commit(writes, context);
  };
  const { app } = await open(t, { reply: () => [{ gate: model.promise, text: 'done' }] }, storage);
  const root = await app.attach(rootId, () => {}, ctx), worker = await root.create('worker', () => {}, ctx);
  const wait = withCancel(ctx);
  hold = true;
  const submitting = worker.submit(input('held admission'), wait.context);
  await entered.promise;
  wait.cancel();
  await assert.rejects(submitting, { code: 'AdmissionUncertain' });
  let settled = false;
  const deleting = worker.delete({ id: rootId, title: 'Untitled' }, ctx);
  const rejected = assert.rejects(deleting, error => isManagementFailure(error) && error.code === 'WorkPending').then(() => { settled = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(settled, false, 'deletion cannot pass the held raw native admission');
  release.resolve();
  await rejected;
  assert.equal((await worker.list(ctx)).find(row => row.id === rootId)!.deleteRefusal, 'work_pending');
  model.resolve();
  await worker.submit(input('held admission'), ctx);
  await worker.delete({ id: rootId, title: 'Untitled' }, ctx);
});

for (const kind of ['rename', 'delete'] as const) {
  test(`s3: ${kind} owns raw metadata settlement after cancellation`, { timeout: 10000 }, async t => {
    const storage = new MemoryStorage(), commit = storage.commit.bind(storage);
    const entered = Promise.withResolvers<void>(), release = Promise.withResolvers<void>();
    t.after(() => release.resolve());
    let hold = false;
    storage.commit = async (...args) => { if (hold) { hold = false; entered.resolve(); await release.promise; } return commit(...args); };
    const { app } = await open(t, {}, storage);
    const root = await app.attach(rootId, () => {}, ctx), source = await root.create('source', () => {}, ctx);
    hold = true;
    const wait = withCancel(ctx);
    const changing = kind === 'rename' ? source.rename(rootId, 'settled title', wait.context) : source.delete({ id: rootId, title: 'Untitled' }, wait.context);
    await entered.promise;
    wait.cancel();
    await assert.rejects(changing, error => isManagementFailure(error) && error.code === 'Cancelled' && error.mutation === 'uncertain');
    let listed = false;
    const listing = source.list(ctx).then(rows => { listed = true; return rows; });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(listed, false);
    release.resolve();
    const rows = await listing;
    if (kind === 'rename') assert.equal(rows.find(row => row.id === rootId)!.title, 'settled title');
    else assert.equal(rows.some(row => row.id === rootId), false);
    assert.equal(app.defaultConversationId, source.conversationId);
    assert.equal((await source.submit(input('usable after metadata wait cancellation'), ctx)).answer!.text, 'fixture answer');
  });
}

for (const kind of ['blocked', 'background', 'waiting', 'completing', 'queued-input', 'placed-input', 'queued-write'] as const) {
  test(`s3: all-store ${kind} work refuses deletion of an idle unrelated Conversation`, { timeout: 10000 }, async t => {
    const directory = await mkdtemp(join(tmpdir(), 'genu-s3-busy-'));
    let owner: Application | Harness | undefined;
    t.after(async () => { await owner?.close(ctx); await rm(directory, { recursive: true, force: true }); });
    const file = join(directory, 'busy.sqlite'), ready = Promise.withResolvers<void>();
    // Fixture phases create real native states, then return. They keep no post-terminal writers or escaped handles.
    const phase = defineTask<null, { phase: 'start' }, null, {}>({ name: 's3-state', version: 1, initial: () => ({ phase: 'start' }),
      phases: { start: async (task, runtime, context) => {
        await runtime.commit(async tx => {
          const child = await tx.createTask(parkedTask, null, { ownership: { kind: 'task', taskId: task.id } });
          return kind === 'waiting'
            ? { status: 'waiting', checkpoint: { phase: 'start' }, on: [child], policy: 'allSettled' }
            : undefined;
        }, context);
        if (kind === 'completing') await runtime.commit(() => ({ status: 'terminal', outcome: { status: 'completed', result: null } }), context);
        ready.resolve();
      } },
      abort: async (_task, runtime, context) => { await runtime.commit(() => ({ status: 'terminal', outcome: { status: 'aborted' } }), context); },
    });
    const native = fixture({ extensions: [defineExtension({ name: 's3-state-fixture', tasks: [phase] })] });
    const seed = owner = await Harness.open(await openNodeSqliteStorage(file), native, ctx);
    await seed.root(ctx, { agent: native.agent });
    const sourceRecord = await seed.createConversation({ ownership: { kind: 'ownerless' }, agent: native.agent }, ctx);
    const busy = await seed.createConversation({ ownership: { kind: 'ownerless' }, agent: native.agent }, ctx);
    let owned: Conversation | undefined;
    if (kind === 'waiting' || kind === 'completing') {
      await busy.commit(tx => tx.createTask(phase, null, { ownership: { kind: 'conversation' } }), ctx);
      seed.resume();
      await ready.promise;
    } else if (kind === 'blocked' || kind === 'background') {
      const task = await busy.commit(tx => tx.createTask(parkedTask, null, { ownership: { kind: 'conversation' }, background: kind === 'background' }), ctx);
      owned = await seed.createConversation({ ownership: { kind: 'task', taskId: task } }, ctx);
    } else {
      await busy.commit(async tx => {
        if (kind === 'placed-input') {
          const entry = await tx.appendEntry(busy.id, { kind: 'fixture' });
          await tx.createSubmission({ type: 'input', conversationId: busy.id, status: 'placed', entry: entry.id });
        } else await tx.createSubmission({ type: kind === 'queued-write' ? 'write' : 'input', conversationId: busy.id, status: 'queued' });
      }, ctx);
    }
    await seed.commit(async tx => { (await tx.doc(metadataDoc)).selectedId = sourceRecord.id; }, ctx);
    await seed.close(ctx);
    const storage = await openNodeSqliteStorage(file);
    const app = owner = await openApplication({ ...native, storage }, ctx);
    const client = await app.attach(sourceRecord.id, () => {}, ctx);
    const tasks = (await storage.scanTasks({ conversationId: busy.id }, 256, undefined, ctx)).items;
    const receipts = (await storage.scanSubmissions({ conversationId: busy.id }, 256, undefined, ctx)).items;
    if (kind === 'waiting' || kind === 'completing') assert.ok(tasks.some(task => task.state.status === kind));
    if (kind === 'background') assert.ok(tasks.some(task => task.background));
    if (kind.startsWith('queued') || kind === 'placed-input') { assert.equal(tasks.length, 0); assert.equal(receipts.length, 1); }
    assert.equal((await client.list(ctx)).find(row => row.id === rootId)!.deleteRefusal, 'work_pending');
    await assert.rejects(client.delete({ id: rootId, title: 'Untitled' }, ctx), error => isManagementFailure(error) && error.code === 'WorkPending' && error.mutation === 'none');
    assert.deepEqual(await client.rename(rootId, 'rename remains available', ctx), { id: rootId, title: 'rename remains available' });
    assert.deepEqual((await storage.scanTasks({ conversationId: busy.id }, 256, undefined, ctx)).items, tasks);
    assert.deepEqual((await storage.scanSubmissions({ conversationId: busy.id }, 256, undefined, ctx)).items, receipts);
    if (owned) {
      await assert.rejects(client.rename(owned.id, 'owned', ctx), error => isManagementFailure(error) && error.code === 'ConversationOwned');
      await assert.rejects(client.delete({ id: owned.id, title: 'Untitled' }, ctx), error => isManagementFailure(error) && error.code === 'ConversationOwned');
    }
    assert.equal(native.requests.length, 0);
  });
}

test('s3: an unknown post-write failure reports uncertainty and retains durable metadata', { timeout: 10000 }, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'genu-s3-uncertain-'));
  let owner: Application | Harness | undefined;
  t.after(async () => { await owner?.close(ctx); await rm(directory, { recursive: true, force: true }); });
  const file = join(directory, 'uncertain.sqlite'), storage = await openNodeSqliteStorage(file), native = fixture();
  const app = owner = await openApplication({ ...native, storage }, ctx);
  const root = await app.attach(rootId, () => {}, ctx), source = await root.create('source', () => {}, ctx);
  const commit = storage.commit.bind(storage), cause = new Error('PRIVATE_POST_WRITE_CAUSE');
  storage.commit = async (...args) => { await commit(...args); throw cause; };
  await assert.rejects(source.delete({ id: rootId, title: 'Untitled' }, ctx), error => isManagementFailure(error) && error.mutation === 'uncertain' &&
    !error.message.includes('PRIVATE_POST_WRITE_CAUSE'));
  const fatal = await app.failure;
  assert.equal(fatal.mutation, 'uncertain');
  assert.equal(fatal.cause, cause);
  await app.close(ctx);
  const retained = owner = await Harness.open(await openNodeSqliteStorage(file), native, ctx);
  const saved = await retained.snapshot(metadataDoc, ctx);
  assert.equal(saved!.items[String(rootId)].deleted, true, 'uncertainty must not pretend the committed tombstone rolled back');
  assert.equal(saved!.selectedId, source.conversationId);
  assert.ok(await retained.conversation(rootId, ctx));
});
