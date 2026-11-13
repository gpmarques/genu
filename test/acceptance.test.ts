import type { CaseContext as TestContext } from './fixtures/acceptance-case.ts';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, appendFile, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fork, spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import type { RecordedEvent, SettledRender, PersistedEvent } from './fixtures/provider.ts';

// A test-level prerequisite runs too late: module initialization can already fetch.
if (process.versions.bun !== '1.4.4') {
  process.stderr.write('genu requires Bun 1.4.4.\n');
  process.exit(1);
}
try { process.loadEnvFile('.env'); }
catch (error) {
  if (!(error !== null && typeof error === 'object' && 'code' in error && error.code === 'ENOENT')) {
    process.stderr.write('Acceptance bootstrap failed.\n');
    process.exit(1);
  }
}
const { testCase: test, assertBodyActive, sendInput, stopOwnedHost, OWNED_CLEANUP_MS } = await import('./fixtures/acceptance-case.ts');
const { BACKGROUND_CONTEXT: ctx } = await import('@earendil-works/chord/context');
const { openNodeSqliteStorage } = await import('@earendil-works/pi-durable/storage/sqlite/node');
const { ROOT_CONVERSATION_ID: rootId } = await import('@earendil-works/pi-durable');
const { assertTerminalStreaming, assertStages, isRecordedEvent } = await import('./fixtures/provider.ts');
type ViewEvent = Extract<RecordedEvent, {stage: 'view'}>;
type ResponseEvent = ViewEvent & {view: ViewEvent['view'] & {response: NonNullable<ViewEvent['view']['response']>}};
interface Host {
  child: ChildProcess; hostId: number | undefined; messages: RecordedEvent[];
  stdoutEvents: {at: number; stage: string; text: string}[];
  stdout: string; stderr: string; ended: boolean; directory: string; command: boolean;
  exit: Promise<void>; code?: number | null; signal?: NodeJS.Signals | null;
}

// Keep bootstrap causes internal, before artifacts, requests, or test registration.
try {
// Explicit acceptance only. This file never starts, restarts, or configures a model server.
const { loadHostModels } = await import('../src/chat.ts');
const configured = await loadHostModels(process.cwd(), process.env);
assert.ok(configured.agent.model);
const descriptor = configured.models.getModel(configured.agent.model.provider, configured.agent.model.modelId);
assert.ok(descriptor?.api === 'openai-completions', 'Acceptance requires an explicitly declared Completions model.');
const baseUrl = new URL(descriptor.baseUrl);
const authentication = await configured.models.getAuth(descriptor);
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(baseUrl.hostname), 'Acceptance permits only the user-managed localhost server.');
await mkdir('.test-output', { recursive: true });
const artifacts = await mkdtemp(resolve('.test-output/acceptance-'));
const logPath = join(artifacts, 'evidence.jsonl');
let logLane = Promise.resolve();
function record(event: object) {
  logLane = logLane.then(() => appendFile(logPath, JSON.stringify({ at: Date.now(), ...event }) + '\n'));
}
record({ stage: 'runtime', bun: process.versions.bun, node: process.version, artifacts, stdinTTY: !!process.stdin.isTTY, stdoutTTY: !!process.stdout.isTTY });
console.log(`Acceptance artifacts: ${artifacts}`);
console.log('Manual real-TTY verification is separate and still required. See README.md.');
let serverReady = false;
try {
  const response = await fetch(baseUrl.href.replace(/\/$/, '') + '/models', {
    headers: authentication?.auth.apiKey ? { Authorization: `Bearer ${authentication.auth.apiKey}` } : {},
    signal: AbortSignal.timeout(5000),
  });
  serverReady = response.ok;
  record({ stage: 'localhost-prerequisite', status: response.status });
} catch {
  record({ stage: 'localhost-prerequisite', result: 'unreachable' });
}
function requireServer() { assert.ok(serverReady, 'Blocked: the supplied localhost server is unavailable. No server changes or alternate providers are attempted.'); }

async function waitFor<T>(predicate: () => T, budget: number, label: string, host?: Host): Promise<NonNullable<T>> {
  const end = Date.now() + budget;
  while (Date.now() < end) {
    const value = predicate();
    if (value) return value;
    if (host?.ended) throw new Error(`${label}: host ended before the required evidence.`);
    await delay(15);
  }
  record({ stage: 'deadline-failed', label, budget });
  throw new Error(`${label}: ${budget}ms deadline exceeded (non-passing).`);
}
function normalized(text: string) { return text.replace(/\x1b\[[0-9;]*m/g, '').replace(/(^|\n)(?:agent|thinking|tool|you)> /g, '$1'); }
function renderedAnswers(text: string) {
  let mode: string | undefined, answer = '';
  for (const line of text.replace(/\x1b\[[0-9;]*m/g, '').split('\n')) {
    const label = line.match(/^(you|thinking|agent|tool)> ?(.*)$/);
    if (label) mode = label[1];
    if (mode === 'agent') answer += (label ? label[2] : line) + '\n';
  }
  return answer;
}
async function directory(name: string) { const path = join(artifacts, name); await mkdir(path); return path; }
function start(directory: string, command = false): Host {
  assertBodyActive();
  const child = command
    ? spawn(process.execPath, ['--no-env-file', '--no-install', 'run', '--silent', 'chat:resume:llama'], { env: { ...process.env, CHAT_DATA_DIR: directory, NO_COLOR: '1' } })
    : fork(new URL('./fixtures/reopen.ts', import.meta.url), [directory, 'real'], {
      silent: true, execArgv: ['--no-env-file', '--no-install'], env: { ...process.env, NO_COLOR: '1' },
    });
  const exit = once(child, 'exit').then(([code, signal]) => {
    state.ended = true; state.code = code; state.signal = signal;
    record({ directory, hostId: state.hostId, stage: 'host-exit', code, signal });
  });
  const state: Host = { child, hostId: child.pid, messages: [], stdoutEvents: [], stdout: '', stderr: '', ended: false, directory, command, exit };
  assert.ok(child.stdout && child.stderr && child.stdin);
  child.stdout.on('data', data => {
    const event = { at: Date.now(), stage: 'stdout', text: String(data) };
    state.stdout += data;
    state.stdoutEvents.push(event);
    record({ directory, ...event });
  });
  child.stderr.on('data', data => { state.stderr += data; record({ directory, stage: 'stderr', text: String(data) }); });
  child.on('message', message => {
    assert.ok(isRecordedEvent(message));
    const event = { ...message, hostId: state.hostId };
    state.messages.push(event);
    record({ directory, ...event });
  });
  return state;
}
async function stop(host: Host, signal?: NodeJS.Signals) {
  try { await stopOwnedHost(host, signal); }
  catch (error) {
    if (error instanceof Error && error.message === `owned process cleanup: ${OWNED_CLEANUP_MS}ms deadline exceeded (non-passing).`) {
      record({ stage: 'deadline-failed', label: 'owned process cleanup', budget: OWNED_CLEANUP_MS });
    }
    throw error;
  }
}
function manage(t: TestContext, host: Host) { t.after(async () => { if (!host.ended) await stop(host, 'SIGINT'); }); return host; }
async function ready(host: Host, budget = 60000) {
  await waitFor(() => host.stdout.endsWith('you> '), budget, 'prompt readiness', host);
  assertBodyActive();
}
async function settledRender(host: Host, since: number, budget: number, label: string): Promise<SettledRender> {
  const begin = Date.now();
  const persisted = await waitFor(() => host.messages.slice(since).find((message): message is PersistedEvent => message.stage === 'persisted' && message.status === 'done'),
    budget, `${label}: persisted settlement`, host);
  const completion = await waitFor(() => host.messages.slice(since).find((message): message is ViewEvent => message.stage === 'view' &&
    message.view.completed?.entryId === persisted.answer && !message.view.pending && !message.view.initial),
    Math.max(1, budget - (Date.now() - begin)), `${label}: completion view`, host);
  const answer = completion.view.completed!;
  assert.ok(answer.text.trim(), `${label}: empty or error-only answers do not pass.`);
  await waitFor(() => renderedAnswers(host.stdout).includes(answer.text), Math.max(1, budget - (Date.now() - begin)), `${label}: final render`, host);
  record({ stage: 'render', directory: host.directory, entryId: answer.entryId, taskId: answer.taskId });
  return { answer, persisted };
}
async function turn(host: Host, text: string, budget = 150000) {
  const since = host.messages.length;
  const start = Date.now();
  await sendInput(host.child.stdin!, text + '\n', () => ready(host, budget));
  const result = await settledRender(host, since, Math.max(1, budget - (Date.now() - start)), 'input');
  await ready(host, Math.max(1, budget - (Date.now() - start)));
  return { ...result, since };
}
// Fail automated prerequisites explicitly. Manual real-TTY proof remains a separate human procedure.
test('Bun 1.4.4 baseline runtime', () => assert.equal(process.versions.bun, '1.4.4', 'The active runtime baseline replaces the historically unverified Node 24 check.'));

test('P1-default-start: approved Bun command, stable default and fresh SQLite', { timeout: 180000 }, async t => {
  requireServer();
  const path = await directory('P1');
  const host = manage(t, start(path, true));
  await sendInput(host.child.stdin!, 'Reply with exactly GENU_START_OK.\n', () => ready(host));
  await waitFor(() => /agent>[^]*GENU_START_OK[^]*you> $/.test(host.stdout), 150000, 'P1 answer and readiness', host);
  await stop(host);
  const storage = await openNodeSqliteStorage(join(path, 'state.sqlite'));
  const first = await storage.conversation(rootId, ctx);
  const receipts = await storage.scanSubmissions({ conversationId: rootId }, 100, undefined, ctx);
  assert.equal(receipts.items.filter(receipt => receipt.status === 'done').length, 1);
  const answer = await storage.entry(receipts.items[0].answer!, ctx);
  const message = answer?.entry.model?.[0];
  assert.ok(message?.role === 'assistant');
  const text = message.content.filter(part => part.type === 'text').map(part => part.text).join('');
  await storage.close(ctx);
  assert.equal(first!.id, 1);
  const reopened = manage(t, start(path, true));
  await ready(reopened);
  assert.equal(normalized(reopened.stdout).split(text).length - 1, 1);
  assert.doesNotMatch(reopened.stdout, /thinking>|sign.?in|select.*conversation/i);
  await stop(reopened);
});

test('P2-readable-stream: multiple real thinking and answer partials before settlement', { timeout: 170000 }, async t => {
  requireServer();
  const host = manage(t, start(await directory('P2')));
  const result = await turn(host, 'Think through how to organize a small vegetable garden with sun and shade. Then give ten numbered practical steps, each one sentence.');
  const providerEnd = host.messages.slice(result.since).find(event => event.stage === 'provider-complete');
  assert.ok(providerEnd);
  const views = host.messages.slice(result.since).filter((event): event is ResponseEvent => event.stage === 'view' && !!event.view.response && event.at < providerEnd.at);
  for (const field of ['thinking', 'text'] as const) {
    const distinct = views.filter(event => event.view.response[field] && (field !== 'thinking' || !event.view.response.text))
      .filter((event, i, list) => i === 0 || event.view.response[field] !== list[i - 1].view.response[field]);
    assert.ok(distinct.length >= 2, `${field} needs two distinct live snapshots, not a final reveal.`);
    assert.ok(distinct.some((event, i) => i && event.at > distinct[i - 1].at && event.view.response[field].startsWith(distinct[i - 1].view.response[field]) &&
      event.view.response[field].length > distinct[i - 1].view.response[field].length), `${field} did not grow incrementally.`);
  }
  assertStages(host, result.since, result);
  assert.match(host.stdout, /thinking>/);
  assertTerminalStreaming(host.messages.filter(event => event.stage === 'terminal-output'), providerEnd.at, true);
  assertTerminalStreaming(host.stdoutEvents, providerEnd.at, true);
  assert.equal(renderedAnswers(host.stdout).split(result.answer.text).length - 1, 1);
  await stop(host);
});

test('P3-no-readable-thinking: real answer streams without supplied reasoning', { timeout: 170000 }, async t => {
  requireServer();
  const host = manage(t, start(await directory('P3')));
  const result = await turn(host, '/no_think Do not provide reasoning. Write the numbers one through sixty in words, separated by commas.');
  const views = host.messages.slice(result.since).filter((event): event is ResponseEvent => event.stage === 'view' && !!event.view.response);
  assert.ok(views.every(event => !event.view.response.thinking), 'This real response supplied readable thinking, so it cannot prove P3.');
  const texts = new Set(views.map(event => event.view.response.text).filter(Boolean));
  assert.ok(texts.size >= 2, 'Answer must stream before settlement.');
  assert.doesNotMatch(host.stdout, /thinking>/);
  const providerEnd = host.messages.slice(result.since).find(event => event.stage === 'provider-complete');
  assert.ok(providerEnd);
  assertTerminalStreaming(host.messages.filter(event => event.stage === 'terminal-output'), providerEnd.at, false);
  assertTerminalStreaming(host.stdoutEvents, providerEnd.at, false);
  assertStages(host, result.since, result);
  await stop(host);
});

test('P4-last-answer-and-context: three turns, idle replay once, context-dependent follow-up', { timeout: 650000 }, async t => {
  requireServer();
  const path = await directory('P4');
  const host = manage(t, start(path));
  await turn(host, 'Remember this exact code for later: GENU_BLUE_729. Reply briefly.');
  await turn(host, 'Also remember that the shape is a hexagon. Reply briefly.');
  const last = await turn(host, 'Reply with exactly LAST_COMPLETED_MARKER.');
  await stop(host);
  const reopened = manage(t, start(path));
  await ready(reopened);
  const initial = reopened.messages.find(message => message.stage === 'initial')!.view;
  assert.equal(initial.completed!.entryId, last.answer.entryId);
  assert.equal(normalized(reopened.stdout).split(last.answer.text).length - 1, 1);
  assert.doesNotMatch(reopened.stdout, /thinking>|GENU_BLUE_729|hexagon/);
  const follow = await turn(reopened, 'What exact code and shape did I ask you to remember? State both.');
  assert.match(follow.answer.text, /GENU_BLUE_729/);
  assert.match(follow.answer.text, /hexagon/i);
  await stop(reopened);
});

for (const signal of ['SIGINT', 'SIGKILL'] as const) {
  test(`P5-interruption-recovery ${signal}: no resubmission, settlement/render and follow-up`, { timeout: 390000 }, async t => {
    requireServer();
    const path = await directory(`P5-${signal}`);
    const interrupted = manage(t, start(path));
    const setupStart = Date.now();
    await sendInput(interrupted.child.stdin!, 'Plan a week-long walking trip. Think carefully about distance and rest, then give twenty detailed numbered suggestions.\n', () => ready(interrupted, 60000));
    await waitFor(() => interrupted.messages.find(message => message.stage === 'view' && message.view.response &&
      (message.view.response.thinking || message.view.response.text)), Math.max(1, 60000 - (Date.now() - setupStart)), 'interruption live point', interrupted);
    const admission = interrupted.messages.find(message => message.stage === 'persisted' && ['placed', 'queued'].includes(message.status));
    assert.ok(admission?.stage === 'persisted' && admission.requestId);
    assert.ok(!interrupted.messages.some(message => message.stage === 'persisted' && message.id === admission.id && message.status === 'done'));
    await stop(interrupted, signal);
    record({ stage: 'prior-host-confirmed-ended', directory: path });
    const recoveryStart = Date.now();
    const recovered = manage(t, start(path));
    const result = await settledRender(recovered, 0, 150000, 'recovery');
    assert.ok(Date.now() - recoveryStart <= 150000);
    const restored = recovered.messages.find(message => message.stage === 'restore');
    assert.ok(restored);
    assert.ok(restored.submissions.some(receipt => receipt.id === admission.id && receipt.requestId === admission.requestId));
    assert.equal(recovered.messages.find(message => message.stage === 'initial')!.view.pending, true);
    assert.ok(restored.at <= recovered.messages.find(message => message.stage === 'generation-request')!.at);
    assert.equal(result.persisted.id, admission.id);
    assertStages(recovered, 0, result);
    assert.equal(renderedAnswers(recovered.stdout).split(result.answer.text).length - 1, 1);
    const followStart = Date.now(); // Separate budget includes readiness, submission/admission, settlement and render.
    const follow = await turn(recovered, 'Reply with exactly RECOVERY_FOLLOWUP_OK.', 150000);
    assert.ok(Date.now() - followStart <= 150000);
    assert.match(follow.answer.text, /RECOVERY_FOLLOWUP_OK/);
    assertStages(recovered, follow.since, follow);
    await stop(recovered);
  });
}

test('P6-terminal-and-tools: real native read/write/edit/bash in a test-owned workspace', { timeout: 170000 }, async t => {
  requireServer();
  const path = await directory('P6');
  const host = manage(t, start(path));
  const result = await turn(host, 'Use your tools in this order: write marker.txt with exactly "alpha\\n" (\\n means exactly one LF newline character, six bytes total, no extra newline or blank line); read marker.txt; edit alpha to beta in marker.txt; run bash command "cat marker.txt". Do not use any other paths. After the tools finish, reply TOOL_OK.');
  const tools = host.messages.filter(message => message.stage === 'tool-result');
  for (const name of ['read', 'write', 'edit', 'bash']) assert.ok(tools.some(tool => tool.name === name && !tool.isError), `Missing successful native ${name}.`);
  assert.equal(await readFile(join(path, 'marker.txt'), 'utf8'), 'beta\n');
  assert.match(result.answer.text, /TOOL_OK/);
  await stop(host);
});

test.after(async () => { await logLane; });
} catch {
  process.stderr.write('Acceptance bootstrap failed.\n');
  process.exitCode = 1;
}
