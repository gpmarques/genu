import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { createModels, createProvider, createAssistantMessageEventStream } from '@earendil-works/pi-ai';
import { BACKGROUND_CONTEXT, withAbortSignal, awaitWithContext } from '@earendil-works/chord/context';
import { createRegistry } from '@earendil-works/pi-durable';
import { CodingTools } from '@earendil-works/pi-durable/tools';

/** Newly authored deterministic Adapter at the native provider Interface. No HTTP or external models. */
export function fixture({ reply = () => [{ text: 'fixture answer' }], extensions = [] } = {}) {
  const requests = [];
  const model = {
    id: 'fixture', name: 'Fixture', provider: 'fixture', api: 'fixture', baseUrl: 'http://unused.invalid',
    input: ['text'], reasoning: false, contextWindow: 16384, maxTokens: 2048,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  };
  function stream(_model, context, options) {
    const events = createAssistantMessageEventStream();
    const request = { context: structuredClone(context), signal: options.signal, ended: false };
    requests.push(request);
    const partial = {
      role: 'assistant', content: [], api: model.api, provider: model.provider, model: model.id,
      stopReason: 'stop', timestamp: Date.now(),
      usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
    };
    void (async () => {
      try {
        events.push({ type: 'start', partial });
        for (const step of await reply(request, requests.length)) {
          if (step.gate) await awaitWithContext(step.gate, withAbortSignal(options.signal, BACKGROUND_CONTEXT));
          await delay(step.delay ?? 130, undefined, { signal: options.signal });
          if (step.content) partial.content = structuredClone(step.content);
          else partial.content = [
            ...(step.thinking === undefined ? [] : [{ type: 'thinking', thinking: step.thinking, ...(step.redacted ? { redacted: true } : {}) }]),
            ...(step.opaque ? [{ type: 'thinking', thinking: '', thinkingSignature: 'opaque-not-displayable' }] : []),
            ...(step.text === undefined ? [] : [{ type: 'text', text: step.text }]),
            ...(step.calls ?? []).map(call => ({ type: 'toolCall', ...call })),
          ];
          if (step.error) { partial.stopReason = 'error'; partial.errorMessage = step.error; break; }
          if (step.calls) partial.stopReason = 'toolUse';
          events.push({ type: step.thinking !== undefined ? 'thinking_delta' : 'text_delta', contentIndex: 0, delta: '', partial });
        }
        events.push(partial.stopReason === 'error'
          ? { type: 'error', reason: 'error', error: partial }
          : { type: 'done', reason: partial.stopReason, message: partial });
      } catch (error) {
        partial.stopReason = options.signal.aborted ? 'aborted' : 'error';
        partial.errorMessage = error.message;
        events.push({ type: 'error', reason: partial.stopReason, error: partial });
      } finally { request.ended = true; events.end(); }
    })();
    return events;
  }
  const models = createModels();
  models.setProvider(createProvider({
    id: 'fixture', models: [model], api: { stream, streamSimple: stream },
    auth: { apiKey: { name: 'Fixture', resolve: async () => ({ auth: { apiKey: 'fixture-only' } }) } },
  }));
  const registry = createRegistry();
  registry.install(CodingTools);
  for (const extension of extensions) registry.install(extension);
  return { models, registry, requests,
    agent: { model: { provider: model.provider, modelId: model.id }, cwd: process.cwd() } };
}

export function assertStages(host, since, result) {
  const own = event => event.hostId === host.hostId;
  const events = host.messages.slice(since).filter(own);
  const settled = events.indexOf(result.persisted);
  assert.ok(host.hostId !== undefined && settled >= 0, 'Settlement must belong to the selected host.');
  assert.equal(result.persisted.status, 'done');
  assert.equal(result.persisted.answer, result.answer.entryId);
  const requestIndex = events.findLastIndex((event, index) => index < settled && event.stage === 'generation-request');
  const request = events[requestIndex];
  assert.ok(request, 'Missing generation request for this settlement.');
  assert.equal(request.taskId, result.answer.taskId);
  const httpIndex = events.findIndex((event, index) => index > requestIndex && index < settled && event.stage === 'http-response');
  const http = events[httpIndex];
  assert.ok(http, 'Missing HTTP response for this request.');
  assert.equal(http.taskId, request.taskId);
  assert.equal(http.status, 200);
  const endIndex = events.findIndex((event, index) => index > httpIndex && index < settled && event.stage === 'provider-complete');
  const end = endIndex < 0 ? undefined : events[endIndex];
  if (end) assert.equal(end.taskId, request.taskId);
  const readable = event => [event.view.response.thinking ?? '', event.view.response.text ?? ''].map(text => text.trim());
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
export function assertTerminalStreaming(events, completedAt, readableThinking) {
  const prefixes = ['you> ', 'thinking> ', 'agent> ', 'tool> '];
  function presented(text) {
    const channels = { thinking: '', agent: '' };
    const lines = text.replace(/\x1b\[[0-9;]*m/g, '').split('\n');
    let channel;
    for (let index = 0; index < lines.length; index++) {
      const line = lines[index];
      // A split label is not model content, and a formatting newline is not thinking growth.
      if (index === lines.length - 1 && prefixes.some(prefix => prefix.startsWith(line))) continue;
      const label = line.match(/^(you|thinking|agent|tool)> (.*)$/);
      if (label) channel = label[1];
      if (channel in channels) channels[channel] += (label ? label[2] : line) + '\n';
    }
    return { thinking: channels.thinking.trimEnd(), agent: channels.agent.trimEnd() };
  }
  const samples = { thinking: [], agent: [] };
  let text = '';
  for (const event of events) {
    text += event.text;
    const value = presented(text);
    if (event.at >= completedAt) continue;
    for (const channel of ['thinking', 'agent']) {
      if (channel === 'thinking' && value.agent) continue;
      const prior = samples[channel].at(-1);
      if (value[channel] && value[channel] !== prior?.text) samples[channel].push({ at: event.at, text: value[channel] });
    }
  }
  function growing(channel) {
    return samples[channel].some((sample, index, all) => index > 0 && sample.at > all[index - 1].at &&
      sample.text.length > all[index - 1].text.length && sample.text.startsWith(all[index - 1].text));
  }
  if (readableThinking) assert.ok(growing('thinking'), 'Terminal thinking must grow in two timed deliveries before the answer and provider completion.');
  else assert.equal(presented(text).thinking, '', 'Terminal must not invent thinking.');
  assert.ok(growing('agent'), 'Terminal answer must grow in two timed deliveries before provider completion.');
  return samples;
}

export async function until(predicate, milliseconds = 5000) {
  const deadline = Date.now() + milliseconds;
  while (!predicate()) {
    if (Date.now() >= deadline) throw new Error('Fixture observation deadline exceeded.');
    await delay(10);
  }
}
