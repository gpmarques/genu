import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { createModels, createProvider, createAssistantMessageEventStream } from '@earendil-works/pi-ai';
import { BACKGROUND_CONTEXT, withAbortSignal, awaitWithContext } from '@earendil-works/chord/context';
import { createRegistry } from '@earendil-works/pi-durable';
import { CodingTools } from '@earendil-works/pi-durable/tools';
import type { AssistantMessage, ProviderStreams, TranscriptContext, ToolCall, Model } from '@earendil-works/pi-ai';
import type { Extension, SubmissionRecord, SubmissionId, EntryId, TaskId, HarnessInspection } from '@earendil-works/pi-durable';
import type { Answer, View } from '../../src/application.ts';

export function hostCatalog(baseUrl = 'http://127.0.0.1:8080/v1') {
  const models: Model<'openai-completions'>[] = ['model-a', 'model-b'].map(id => ({
    id, name: id, provider: 'local', api: 'openai-completions', baseUrl,
    input: ['text'], reasoning: false, contextWindow: 16384, maxTokens: 2048,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  }));
  return { default: { provider: 'local', modelId: 'model-a' }, builtinProviders: [],
    providers: [{ id: 'local', apiKeyEnv: null }], models };
}

export type FixtureRequest = { modelId: string; context: TranscriptContext; signal: AbortSignal; ended: boolean };
export type FixtureStep = { text?: string; thinking?: string; redacted?: boolean; opaque?: boolean;
  calls?: Omit<ToolCall, 'type'>[]; content?: AssistantMessage['content']; gate?: Promise<unknown>; delay?: number; error?: string };
export type FixtureOptions = { reply?: (request: FixtureRequest, ordinal: number) => FixtureStep[] | Promise<FixtureStep[]>; extensions?: Extension[];
  modelIds?: readonly string[]; defaultModel?: string };
type TraceView = Pick<View, 'initial'> & Partial<Pick<View, 'completed' | 'pending'>> & {
  response?: Pick<NonNullable<View['response']>, 'taskId' | 'thinking' | 'text'>;
};
export type FixtureEvent =
  | { stage: 'initial'; view: TraceView }
  | { stage: 'view'; view: TraceView }
  | { stage: 'partial' }
  | { stage: 'persisted'; id?: SubmissionId; requestId?: string; status: SubmissionRecord['status']; answer?: EntryId; reason?: unknown }
  | { stage: 'generation-request'; taskId: TaskId }
  | { stage: 'provider-complete'; taskId: TaskId }
  | { stage: 'http-response'; taskId: TaskId; status: number }
  | { stage: 'restore'; scheduling: HarnessInspection['scheduling']; tasks: {id: TaskId; state: string}[]; submissions: Pick<SubmissionRecord, 'id' | 'requestId' | 'status'>[] }
  | { stage: 'settled'; answer: Answer }
  | { stage: 'tool-result'; name: string; isError: boolean }
  | { stage: 'terminal-output'; text: string }
  | { stage: 'expected-open-failure'; code: string };
export type RecordedEvent = FixtureEvent & { at: number; hostId?: number };
export type PersistedEvent = Extract<RecordedEvent, {stage: 'persisted'}>;
export type TraceHost = {hostId: number | undefined; messages: RecordedEvent[]};
export type SettledRender = {answer: Answer; persisted: PersistedEvent};
function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}
function answer(value: unknown): value is Answer {
  return object(value) && typeof value.entryId === 'number' && typeof value.taskId === 'number' && typeof value.text === 'string';
}
function traceView(value: unknown): value is TraceView {
  if (!object(value) || typeof value.initial !== 'boolean') return false;
  if (value.pending !== undefined && typeof value.pending !== 'boolean') return false;
  if (value.completed !== undefined && !answer(value.completed)) return false;
  const response = value.response;
  return response === undefined || (object(response) && typeof response.taskId === 'number' && typeof response.thinking === 'string' && typeof response.text === 'string');
}
function receipt(value: unknown) {
  return object(value) && typeof value.id === 'number' &&
    (value.requestId === undefined || typeof value.requestId === 'string') &&
    ['queued', 'placed', 'done', 'unanswered'].includes(String(value.status));
}
export function isRecordedEvent(value: unknown): value is RecordedEvent {
  if (!object(value) || typeof value.at !== 'number' || (value.hostId !== undefined && typeof value.hostId !== 'number')) return false;
  switch (value.stage) {
    case 'initial': case 'view': return traceView(value.view);
    case 'partial': return true;
    case 'persisted': return ['queued', 'placed', 'done', 'unanswered'].includes(String(value.status)) &&
      (value.id === undefined || typeof value.id === 'number') && (value.answer === undefined || typeof value.answer === 'number') &&
      (value.requestId === undefined || typeof value.requestId === 'string');
    case 'generation-request': case 'provider-complete': return typeof value.taskId === 'number';
    case 'http-response': return typeof value.taskId === 'number' && typeof value.status === 'number';
    case 'settled': return answer(value.answer);
    case 'tool-result': return typeof value.name === 'string' && typeof value.isError === 'boolean';
    case 'terminal-output': return typeof value.text === 'string';
    case 'expected-open-failure': return typeof value.code === 'string';
    case 'restore': return ['paused', 'running', 'closing'].includes(String(value.scheduling)) &&
      Array.isArray(value.tasks) && value.tasks.every((task: unknown) => object(task) && typeof task.id === 'number' && typeof task.state === 'string') &&
      Array.isArray(value.submissions) && value.submissions.every(receipt);
    default: return false;
  }
}

/** Newly authored deterministic Adapter at the native provider Interface. No HTTP or external models. */
export function fixture({ reply = () => [{ text: 'fixture answer' }], extensions = [], modelIds = ['fixture'], defaultModel = modelIds[0] }: FixtureOptions = {}) {
  const requests: FixtureRequest[] = [];
  const model: Model<'fixture'> = {
    id: 'fixture', name: 'Fixture', provider: 'fixture', api: 'fixture', baseUrl: 'http://unused.invalid',
    input: ['text'], reasoning: false, contextWindow: 16384, maxTokens: 2048,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  };
  const stream: ProviderStreams['streamSimple'] = (_model, context, options) => {
    assert.ok(options?.signal, 'Native fixture requests require a cancellation signal.');
    const signal = options.signal;
    const events = createAssistantMessageEventStream();
    const request = { modelId: _model.id, context: structuredClone(context), signal, ended: false };
    requests.push(request);
    const partial: AssistantMessage = {
      role: 'assistant', content: [], api: _model.api, provider: _model.provider, model: _model.id,
      stopReason: 'stop', timestamp: Date.now(),
      usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
    };
    void (async () => {
      try {
        events.push({ type: 'start', partial });
        for (const step of await reply(request, requests.length)) {
          if (step.gate) await awaitWithContext(step.gate, withAbortSignal(signal, BACKGROUND_CONTEXT));
          await delay(step.delay ?? 130, undefined, { signal });
          if (step.content) partial.content = structuredClone(step.content);
          else partial.content = [
            ...(step.thinking === undefined ? [] : [{ type: 'thinking' as const, thinking: step.thinking, ...(step.redacted ? { redacted: true } : {}) }]),
            ...(step.opaque ? [{ type: 'thinking' as const, thinking: '', thinkingSignature: 'opaque-not-displayable' }] : []),
            ...(step.text === undefined ? [] : [{ type: 'text' as const, text: step.text }]),
            ...(step.calls ?? []).map(call => ({ type: 'toolCall' as const, ...call })),
          ];
          if (step.error) { partial.stopReason = 'error'; partial.errorMessage = step.error; break; }
          if (step.calls) partial.stopReason = 'toolUse';
          events.push({ type: step.thinking !== undefined ? 'thinking_delta' : 'text_delta', contentIndex: 0, delta: '', partial });
        }
        assert.ok(partial.stopReason === 'error' || partial.stopReason === 'stop' || partial.stopReason === 'toolUse');
        events.push(partial.stopReason === 'error'
          ? { type: 'error', reason: 'error', error: partial }
          : { type: 'done', reason: partial.stopReason, message: partial });
      } catch (error) {
        partial.stopReason = signal.aborted ? 'aborted' : 'error';
        partial.errorMessage = error instanceof Error ? error.message : undefined;
        events.push({ type: 'error', reason: partial.stopReason, error: partial });
      } finally { request.ended = true; events.end(); }
    })();
    return events;
  };
  const models = createModels();
  models.setProvider(createProvider({
    id: 'fixture', models: modelIds.map(id => ({ ...model, id })), api: { stream, streamSimple: stream },
    auth: { apiKey: { name: 'Fixture', resolve: async () => ({ auth: { apiKey: 'fixture-only' } }) } },
  }));
  const registry = createRegistry();
  registry.install(CodingTools);
  for (const extension of extensions) registry.install(extension);
  return { models, registry, requests,
    agent: { model: { provider: model.provider, modelId: defaultModel }, cwd: process.cwd() } };
}

export function assertStages(host: TraceHost, since: number, result: {answer: Pick<Answer, 'entryId' | 'taskId'>; persisted: PersistedEvent}) {
  const own = (event: RecordedEvent) => event.hostId === host.hostId;
  const events = host.messages.slice(since).filter(own);
  const settled = events.indexOf(result.persisted);
  assert.ok(host.hostId !== undefined && settled >= 0, 'Settlement must belong to the selected host.');
  assert.equal(result.persisted.status, 'done');
  assert.equal(result.persisted.answer, result.answer.entryId);
  const requestIndex = events.findLastIndex((event, index) => index < settled && event.stage === 'generation-request');
  const request = events[requestIndex];
  assert.ok(request?.stage === 'generation-request', 'Missing generation request for this settlement.');
  assert.equal(request.taskId, result.answer.taskId);
  const httpIndex = events.findIndex((event, index) => index > requestIndex && index < settled && event.stage === 'http-response');
  const http = events[httpIndex];
  assert.ok(http?.stage === 'http-response', 'Missing HTTP response for this request.');
  assert.equal(http.taskId, request.taskId);
  assert.equal(http.status, 200);
  const endIndex = events.findIndex((event, index) => index > httpIndex && index < settled && event.stage === 'provider-complete');
  const end = endIndex < 0 ? undefined : events[endIndex];
  if (end) { assert.equal(end.stage, 'provider-complete'); assert.ok('taskId' in end); assert.equal(end.taskId, request.taskId); }
  const readable = (event: RecordedEvent) => event.stage === 'view' && event.view.response
    ? [event.view.response.thinking ?? '', event.view.response.text ?? ''].map(text => text.trim()) : ['', ''];
  const previous = [new Set(), new Set()];
  // Include restored/pre-request state even when it precedes `since`, and all content seen before HTTP receipt.
  for (const event of host.messages.slice(0, host.messages.indexOf(http) + 1)) {
    if (own(event) && event.stage === 'view' && event.view.response?.taskId === request.taskId) {
      readable(event).forEach((text, index) => previous[index].add(text));
    }
  }
  const content = events.slice(httpIndex + 1, endIndex < 0 ? settled : endIndex).find(event =>
    event.stage === 'view' && !event.view.initial && event.view.response?.taskId === request.taskId &&
    event.at >= http.at && readable(event).some((text, index) => text && !previous[index].has(text)));
  assert.ok(content, 'Missing changed readable content in the selected host/request interval.');
  assert.ok(request.at <= http.at && http.at <= content.at && content.at <= result.persisted.at);
  if (end) assert.ok(content.at <= end.at && end.at <= result.persisted.at);
  return { request, http, content, persisted: result.persisted };
}

/** Check actual timestamped Terminal bytes, independently of native observer snapshots. */
export function assertTerminalStreaming(events: {at: number; text: string}[], completedAt: number, readableThinking: boolean) {
  const prefixes = ['you> ', 'thinking> ', 'agent> ', 'tool> '];
  function presented(text: string) {
    const channels = { thinking: '', agent: '' };
    const lines = text.replace(/\x1b\[[0-9;]*m/g, '').split('\n');
    let channel: string | undefined;
    for (let index = 0; index < lines.length; index++) {
      const line = lines[index];
      // A split label is not model content, and a formatting newline is not thinking growth.
      if (index === lines.length - 1 && prefixes.some(prefix => prefix.startsWith(line))) continue;
      const label = line.match(/^(you|thinking|agent|tool)> (.*)$/);
      if (label) channel = label[1];
      if (channel === 'thinking' || channel === 'agent') channels[channel] += (label ? label[2] : line) + '\n';
    }
    return { thinking: channels.thinking.trimEnd(), agent: channels.agent.trimEnd() };
  }
  const samples: Record<'thinking' | 'agent', {at: number; text: string}[]> = { thinking: [], agent: [] };
  let text = '';
  for (const event of events) {
    text += event.text;
    const value = presented(text);
    if (event.at >= completedAt) continue;
    for (const channel of ['thinking', 'agent'] as const) {
      if (channel === 'thinking' && value.agent) continue;
      const prior = samples[channel].at(-1);
      if (value[channel] && value[channel] !== prior?.text) samples[channel].push({ at: event.at, text: value[channel] });
    }
  }
  function growing(channel: 'thinking' | 'agent') {
    return samples[channel].some((sample, index, all) => index > 0 && sample.at > all[index - 1].at &&
      sample.text.length > all[index - 1].text.length && sample.text.startsWith(all[index - 1].text));
  }
  if (readableThinking) assert.ok(growing('thinking'), 'Terminal thinking must grow in two timed deliveries before the answer and provider completion.');
  else assert.equal(presented(text).thinking, '', 'Terminal must not invent thinking.');
  assert.ok(growing('agent'), 'Terminal answer must grow in two timed deliveries before provider completion.');
  return samples;
}

export async function until(predicate: () => unknown, milliseconds = 5000) {
  const deadline = Date.now() + milliseconds;
  while (!predicate()) {
    if (Date.now() >= deadline) throw new Error('Fixture observation deadline exceeded.');
    await delay(10);
  }
}
