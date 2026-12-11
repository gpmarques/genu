import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { BACKGROUND_CONTEXT as ctx } from '@earendil-works/chord/context';
import { loadHostModels } from '../../src/chat.ts';
import { Harness, createRegistry, defineExtension, defineTool, hook, GenerationTask, ToolTask } from '@earendil-works/pi-durable';
import { Type } from '@earendil-works/pi-ai';
import { CodingTools } from '@earendil-works/pi-durable/tools';
import { runTerminal } from '../../src/terminal.ts';
import { openNodeSqliteStorage } from '@earendil-works/pi-durable/storage/sqlite/node';
import { openApplication, type Application } from '../../src/application.ts';
import { fixture, until, type FixtureEvent } from './provider.ts';
import assert from 'node:assert/strict';
import type { TaskId } from '@earendil-works/pi-durable';

const [directoryArgument, modeArgument, workspace] = process.argv.slice(2);
assert.ok(directoryArgument && modeArgument, 'Fixture directory and mode are required.');
const directory = directoryArgument, mode = modeArgument;
const send = (message: FixtureEvent) => process.send?.({ at: Date.now(), ...message });
let application: Application | undefined;
let toolHarness: Harness | undefined;
const toolEntered = Promise.withResolvers<void>();
try {
  const deterministic = mode === 'real' ? undefined : fixture({ reply: () => ['crash', 'interrupt'].includes(mode)
    ? [{ text: 'unfinished' }, { text: 'never', delay: 60000 }]
    : [{ text: 'saved' }, { text: 'saved answer' }] });
  const configured = mode.startsWith('crash-tool') ? toolCrashConfiguration() : deterministic ?? await realConfiguration();
  const native = { ...configured, agent: { ...configured.agent, cwd: workspace ?? directory } };
  if (mode === 'missing-model') { assert.ok(deterministic); deterministic.models.clearProviders(); }
  if (mode === 'missing-cwd') {
    const open = Harness.open;
    Harness.open = async (...args) => {
      const harness = await open(...args);
      const root = await harness.root(ctx);
      await root.configure({ cwd: join(directory, 'missing-workspace') }, ctx);
      return harness;
    };
  }
  const storage = await openNodeSqliteStorage(join(directory, 'state.sqlite'));
  if (mode === 'crash-tool-reset' || mode === 'crash-tool-result-with-queued') {
    const open = Harness.open;
    Harness.open = async (...args) => toolHarness = await open(...args);
  }
  if (mode === 'real') {
    const commit = storage.commit.bind(storage);
    storage.commit = async (writes, context) => {
      const sequence = await commit(writes, context);
      for (const write of writes) {
        if (write.type === 'submission' && write.value.type === 'input') {
          const { id, requestId, status } = write.value;
          const answer = 'answer' in write.value ? write.value.answer : undefined;
          const reason = 'reason' in write.value ? write.value.reason : undefined;
          send({ stage: 'persisted', id, requestId, status, answer, reason });
        }
      }
      return sequence;
    };
    const open = Harness.open;
    Harness.open = async (...args) => {
      const harness = await open(...args);
      const inspection = await harness.inspect(ctx);
      send({ stage: 'restore', scheduling: inspection.scheduling,
        tasks: inspection.tasks.map(task => ({ id: task.record.id, state: task.state.kind })),
        submissions: inspection.submissions.map(({ id, requestId, status }) => ({ id, requestId, status })) });
      return harness;
    };
  }
  application = await openApplication({ ...native, storage }, ctx);
  let recovered = false;
  const client = await application.attach(application.defaultConversationId, view => {
    if (mode === 'real') send({ stage: 'view', view });
    if (view.initial) send({ stage: 'initial', view });
    if (view.response?.text && !mode.startsWith('crash-tool')) send({ stage: 'partial' });
    if (!view.initial && view.completed && !view.pending) recovered = true;
  }, ctx);
  if (mode === 'real') {
    const write = process.stdout.write;
    process.stdout.write = function (chunk: string | Uint8Array, encodingOrCallback?: BufferEncoding | ((error?: Error | null) => void), callback?: (error?: Error | null) => void) {
      send({ stage: 'terminal-output', text: String(chunk) });
      return typeof encodingOrCallback === 'string'
        ? write.call(this, chunk, encodingOrCallback, callback)
        : write.call(this, chunk, undefined, encodingOrCallback);
    };
    try { await runTerminal(application, { input: process.stdin, output: process.stdout }, ctx); }
    finally { process.stdout.write = write; }
  }
  if (mode === 'complete') await client.submit({ text: 'remember fixture context', requestId: 'first' }, ctx);
  if (mode === 'crash') await client.submit({ text: 'interrupted', requestId: 'surviving-input' }, ctx);
  if (mode.startsWith('crash-tool')) {
    if (mode === 'crash-tool-result-with-queued') {
      await toolEntered.promise;
      const conversation = await toolHarness!.conversation(client.conversationId, ctx);
      await conversation!.submit({ type: 'input', content: 'unrelated fixture input', requestId: 'unrelated-fixture' }, ctx);
      send({ stage: 'partial' });
      await new Promise<never>(() => {});
    } else if (mode !== 'crash-tool-result') {
      const wait = client.submit({ text: 'tool crash input', requestId: 'original-tool-input' }, ctx);
      void wait.catch(() => {});
      await toolEntered.promise;
      if (mode === 'crash-tool-reset') {
        const conversation = await toolHarness!.conversation(client.conversationId, ctx);
        await conversation!.reset('Reset fixture context', ctx);
      }
      send({ stage: 'partial' });
      await wait;
    } else await new Promise<never>(() => {});
  }
  if (mode === 'interrupt') {
    const opened = application;
    process.once('SIGINT', () => { void opened.close(ctx).catch(() => { process.exitCode = 1; }); });
    await client.submit({ text: 'interrupted', requestId: 'graceful-input' }, ctx);
  }
  if (mode === 'recover') {
    await until(() => recovered);
    // The native provider receives saved user messages rather than a reconstructed display transcript.
    assert.ok(deterministic);
    if (!JSON.stringify(deterministic.requests[0].context).includes('interrupted')) throw new Error('Saved input context is missing.');
    const result = await client.submit({ text: 'follow up', requestId: randomUUID() }, ctx);
    if (!result.answer) throw new Error('Missing follow-up answer.');
    send({ stage: 'settled', answer: result.answer });
  }
  await client.detach();
} catch (error) {
  const code = error !== null && typeof error === 'object' && 'code' in error ? error.code : undefined;
  if ((mode === 'missing-model' && code === 'ModelUnavailable') ||
      (mode === 'missing-cwd' && code === 'ENOENT') ||
      (mode === 'interrupt' && code === 'SubmissionWaitFailed')) {
    assert.equal(typeof code, 'string');
    send({ stage: 'expected-open-failure', code: String(code) });
  } else {
    process.stderr.write(mode === 'real' ? 'Acceptance host failed.\n' : `${error instanceof Error ? error.stack : undefined}\n`);
    process.exitCode = 1;
  }
} finally {
  if (application) await application.close(ctx);
  process.disconnect?.();
}

function toolCrashConfiguration() {
  const held = new Promise<never>(() => {});
  const unsafe = defineTool({ name: 'fixture_unsafe', description: 'Hold a harmless unsafe call', parameters: Type.Object({}),
    replay: 'unsafe', async execute() { toolEntered.resolve(); return held; } });
  const handoff = defineTool({ name: 'fixture_handoff', description: 'Hand off fixture context', parameters: Type.Object({}), replay: 'safe',
    execute: async () => ({ output: [], control: { handoff: 'Handoff fixture context' } }) });
  return fixture({ extensions: [defineExtension({ name: 'fixture-tool-crash', tools: [unsafe, handoff] })], reply(request) {
    if (mode === 'crash-tool-result' || mode === 'crash-tool-result-with-queued') {
      // Reaching the next request proves native recovery recorded the previous result and handed over the run.
      assert.ok(request.context.messages.some(message => message.role === 'toolResult' && message.toolCallId === 'unsafe' && message.isError));
      if (mode === 'crash-tool-result') send({ stage: 'partial' });
      else toolEntered.resolve();
      return [{ text: 'held follow-up', gate: held }];
    }
    const calls = [{ id: 'unsafe', name: unsafe.name, arguments: {} }];
    if (mode === 'crash-tool-handoff') calls.push({ id: 'handoff', name: handoff.name, arguments: {} });
    return [{ text: 'TOOL_CALLING_ASSISTANT', calls }];
  } });
}

async function realConfiguration() {
  const { models, agent } = await loadHostModels(process.cwd(), process.env);
  const intervals: {taskId: TaskId; closed: boolean}[] = [];
  const recordRequest = hook(GenerationTask, {
    beforeRequest(_request, api) {
      if (intervals.some(interval => !interval.closed)) throw new Error('Overlapping acceptance requests cannot be attributed.');
      intervals.push({ taskId: api.taskId, closed: false });
      send({ stage: 'generation-request', taskId: api.taskId });
    },
    afterResponse(_message, api) {
      const unresolved = intervals.filter(interval => !interval.closed);
      if (unresolved.length !== 1 || unresolved[0].taskId !== api.taskId) throw new Error('Ambiguous acceptance response.');
      unresolved[0].closed = true;
      send({ stage: 'provider-complete', taskId: api.taskId });
    },
  });
  const streamSimple = models.streamSimple.bind(models);
  models.streamSimple = (model, context, options) => {
    const unresolved = intervals.filter(interval => !interval.closed);
    if (unresolved.length !== 1) throw new Error('No unique serial request interval.');
    const interval = unresolved[0]; // Immutable per-call association, not a global current task.
    return streamSimple(model, context, { ...options, onResponse: (response, responseModel) => {
      send({ stage: 'http-response', taskId: interval.taskId, status: response.status });
      return options?.onResponse?.(response, responseModel);
    } });
  };
  const registry = createRegistry();
  registry.install(CodingTools);
  registry.install(defineExtension({ name: 'acceptance-observation', hooks: [recordRequest,
    hook(ToolTask, { afterTool(call, result) {
      send({ stage: 'tool-result', name: call.name, isError: result.isError === true });
    } }),
  ] }));
  return { models, registry, agent };
}
