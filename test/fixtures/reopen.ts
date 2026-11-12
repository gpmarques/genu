import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { BACKGROUND_CONTEXT as ctx } from '@earendil-works/chord/context';
import { createModels, createProvider } from '@earendil-works/pi-ai';
import { openAICompletionsApi } from '@earendil-works/pi-ai/api/openai-completions.lazy';
import { Harness, createRegistry, defineExtension, hook, GenerationTask, ToolTask } from '@earendil-works/pi-durable';
import { CodingTools } from '@earendil-works/pi-durable/tools';
import { runTerminal } from '../../src/terminal.ts';
import { openNodeSqliteStorage } from '@earendil-works/pi-durable/storage/sqlite/node';
import { openApplication, type Application } from '../../src/application.ts';
import { fixture, until, type FixtureEvent } from './provider.ts';
import assert from 'node:assert/strict';
import type { TaskId } from '@earendil-works/pi-durable';
import type { ProviderStreams } from '@earendil-works/pi-ai';

const [directoryArgument, modeArgument] = process.argv.slice(2);
assert.ok(directoryArgument && modeArgument, 'Fixture directory and mode are required.');
const directory = directoryArgument, mode = modeArgument;
const send = (message: FixtureEvent) => process.send?.({ at: Date.now(), ...message });
const deterministic = mode === 'real' ? undefined : fixture({ reply: () => ['crash', 'interrupt'].includes(mode)
  ? [{ text: 'unfinished' }, { text: 'never', delay: 60000 }]
  : [{ text: 'saved' }, { text: 'saved answer' }] });
const native = deterministic ?? realConfiguration();
native.agent.cwd = directory;
if (mode === 'missing-model') native.models.clearProviders();
if (mode === 'missing-cwd') {
  const open = Harness.open;
  Harness.open = async (...args) => {
    const harness = await open(...args);
    const root = await harness.root(ctx);
    await root.configure({ cwd: join(directory, 'missing-workspace') }, ctx);
    return harness;
  };
}
let application: Application | undefined;
try {
  const storage = await openNodeSqliteStorage(join(directory, 'state.sqlite'));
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
    if (view.response?.text) send({ stage: 'partial' });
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

function realConfiguration() {
  const baseUrl = (process.env.LLAMA_BASE_URL || 'http://127.0.0.1:8080/v1').replace(/\/+$/, '');
  const key = process.env.LLAMA_API_KEY || 'genu-local-no-auth';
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
  const api = openAICompletionsApi();
  const streams: ProviderStreams = {
    ...api,
    streamSimple(model, context, options) {
      const unresolved = intervals.filter(interval => !interval.closed);
      if (unresolved.length !== 1) throw new Error('No unique serial request interval.');
      const interval = unresolved[0]; // Immutable per-call association, not a global current task.
      return api.streamSimple(model, context, { ...options, onResponse: response => {
        send({ stage: 'http-response', taskId: interval.taskId, status: response.status });
      } });
    },
  };
  const models = createModels();
  models.setProvider(createProvider({ id: 'llama', baseUrl,
    auth: { apiKey: { name: 'Local server', resolve: async () => ({ auth: { apiKey: key } }) } },
    models: [{ id: 'qwen3.5-0.8b-bf16', name: 'Local Qwen', provider: 'llama', api: 'openai-completions',
      baseUrl, input: ['text'], reasoning: false, contextWindow: 16384, maxTokens: 2048,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }], api: streams }));
  const registry = createRegistry();
  registry.install(CodingTools);
  registry.install(defineExtension({ name: 'acceptance-observation', hooks: [recordRequest,
    hook(ToolTask, { afterTool(call, result) {
      send({ stage: 'tool-result', name: call.name, isError: result.isError === true });
    } }),
  ] }));
  return { models, registry, agent: { model: { provider: 'llama', modelId: 'qwen3.5-0.8b-bf16' }, cwd: directory } };
}
