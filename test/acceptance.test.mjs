import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, appendFile, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fork, spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { BACKGROUND_CONTEXT as ctx } from '@earendil-works/chord/context';
import { openNodeSqliteStorage } from '@earendil-works/pi-durable/storage/sqlite/node';
import { assertTerminalStreaming, assertStages } from './fixtures/provider.mjs';

// Explicit acceptance only. This file never starts, restarts, or configures a model server.
const baseUrl = new URL(process.env.LLAMA_BASE_URL || 'http://127.0.0.1:8080/v1');
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(baseUrl.hostname), 'Acceptance permits only the user-managed localhost server.');
await mkdir('.test-output', { recursive: true });
const artifacts = await mkdtemp(resolve('.test-output/acceptance-'));
const logPath = join(artifacts, 'evidence.jsonl');
let logLane = Promise.resolve();
function record(event) {
  logLane = logLane.then(() => appendFile(logPath, JSON.stringify({ at: Date.now(), ...event }) + '\n'));
}
record({ stage: 'runtime', node: process.version, artifacts, stdinTTY: !!process.stdin.isTTY, stdoutTTY: !!process.stdout.isTTY });
console.log(`Acceptance artifacts: ${artifacts}`);
console.log('Manual real-TTY verification is separate and still required. See README.md.');
let serverReady = false;
try {
  const response = await fetch(baseUrl.href.replace(/\/$/, '') + '/models', {
    headers: process.env.LLAMA_API_KEY ? { Authorization: `Bearer ${process.env.LLAMA_API_KEY}` } : {},
    signal: AbortSignal.timeout(5000),
  });
  serverReady = response.ok;
  record({ stage: 'localhost-prerequisite', status: response.status });
} catch {
  record({ stage: 'localhost-prerequisite', result: 'unreachable' });
}
function requireServer() { assert.ok(serverReady, 'Blocked: the supplied localhost server is unavailable. No server changes or alternate providers are attempted.'); }

async function waitFor(predicate, budget, label, host) {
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
function normalized(text) { return text.replace(/\x1b\[[0-9;]*m/g, '').replace(/(^|\n)(?:agent|thinking|tool|you)> /g, '$1'); }
function renderedAnswers(text) {
  let mode, answer = '';
  for (const line of text.replace(/\x1b\[[0-9;]*m/g, '').split('\n')) {
    const label = line.match(/^(you|thinking|agent|tool)> ?(.*)$/);
    if (label) mode = label[1];
    if (mode === 'agent') answer += (label ? label[2] : line) + '\n';
  }
  return answer;
}
async function directory(name) { const path = join(artifacts, name); await mkdir(path); return path; }
function start(directory, command = false) {
  const child = command
    ? spawn('npm', ['run', 'chat:resume:llama', '--silent'], { env: { ...process.env, CHAT_DATA_DIR: directory, NO_COLOR: '1' } })
    : fork(new URL('./fixtures/reopen.mjs', import.meta.url), [directory, 'real'], {
      silent: true, env: { ...process.env, NO_COLOR: '1' },
    });
  const state = { child, hostId: child.pid, messages: [], stdoutEvents: [], stdout: '', stderr: '', ended: false, directory, command };
  state.exit = once(child, 'exit').then(([code, signal]) => {
    state.ended = true; state.code = code; state.signal = signal;
    record({ directory, hostId: state.hostId, stage: 'host-exit', code, signal });
  });
  child.stdout.on('data', data => {
    const event = { at: Date.now(), stage: 'stdout', text: String(data) };
    state.stdout += data;
    state.stdoutEvents.push(event);
    record({ directory, ...event });
  });
  child.stderr.on('data', data => { state.stderr += data; record({ directory, stage: 'stderr', text: String(data) }); });
  child.on('message', message => {
    const event = { ...message, hostId: state.hostId };
    state.messages.push(event);
    record({ directory, ...event });
  });
  return state;
}
async function stop(host, signal) {
  if (!host.ended) {
    if (signal) host.child.kill(signal);
    else host.child.stdin.end('/quit\n');
    try { await waitFor(() => host.ended, 15000, 'owned process cleanup'); }
    catch (error) { host.child.kill('SIGKILL'); await host.exit; throw error; }
  }
  await host.exit; // Confirm old host exit before the same store can reopen.
  if (signal !== 'SIGKILL') assert.equal(host.code, 0, host.stderr);
}
function manage(t, host) { t.after(async () => { if (!host.ended) await stop(host, 'SIGINT'); }); return host; }
async function ready(host, budget = 60000) {
  await waitFor(() => host.stdout.endsWith('you> '), budget, 'prompt readiness', host);
}
async function settledRender(host, since, budget, label) {
  const begin = Date.now();
  const persisted = await waitFor(() => host.messages.slice(since).find(message => message.stage === 'persisted' && message.status === 'done'),
    budget, `${label}: persisted settlement`, host);
  const completion = await waitFor(() => host.messages.slice(since).find(message => message.stage === 'view' &&
    message.view.completed?.entryId === persisted.answer && !message.view.pending && !message.view.initial),
    Math.max(1, budget - (Date.now() - begin)), `${label}: completion view`, host);
  const answer = completion.view.completed;
  assert.ok(answer.text.trim(), `${label}: empty or error-only answers do not pass.`);
  await waitFor(() => renderedAnswers(host.stdout).includes(answer.text), Math.max(1, budget - (Date.now() - begin)), `${label}: final render`, host);
  record({ stage: 'render', directory: host.directory, entryId: answer.entryId, taskId: answer.taskId });
  return { answer, persisted };
}
async function turn(host, text, budget = 150000) {
  const since = host.messages.length;
  const start = Date.now();
  await ready(host, budget);
  host.child.stdin.write(text + '\n');
  const result = await settledRender(host, since, Math.max(1, budget - (Date.now() - start)), 'input');
  await ready(host, Math.max(1, budget - (Date.now() - start)));
  return { ...result, since };
}
// Fail automated prerequisites explicitly. Manual real-TTY proof remains a separate human procedure.
test('Node 24 baseline runtime', () => assert.equal(process.versions.node.split('.')[0], '24', 'Run this acceptance command on Node 24 too. No runtime is provisioned by the test.'));

test('P1-default-start: approved npm command, stable default and fresh SQLite', { timeout: 180000 }, async t => {
  requireServer();
  const path = await directory('P1');
  const host = manage(t, start(path, true));
  await ready(host);
  host.child.stdin.write('Reply with exactly GENU_START_OK.\n');
  await waitFor(() => /agent>[^]*GENU_START_OK[^]*you> $/.test(host.stdout), 150000, 'P1 answer and readiness', host);
  await stop(host);
  const storage = await openNodeSqliteStorage(join(path, 'state.sqlite'));
  const first = await storage.conversation(1, ctx);
  const receipts = await storage.scanSubmissions({ conversationId: 1 }, 100, undefined, ctx);
  assert.equal(receipts.items.filter(receipt => receipt.status === 'done').length, 1);
  const answer = await storage.entry(receipts.items[0].answer, ctx);
  const text = answer.entry.model[0].content.filter(part => part.type === 'text').map(part => part.text).join('');
  await storage.close(ctx);
  assert.equal(first.id, 1);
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
  const views = host.messages.slice(result.since).filter(event => event.stage === 'view' && event.view.response && event.at < providerEnd.at);
  for (const field of ['thinking', 'text']) {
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
  const views = host.messages.slice(result.since).filter(event => event.stage === 'view' && event.view.response);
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
  const initial = reopened.messages.find(message => message.stage === 'initial').view;
  assert.equal(initial.completed.entryId, last.answer.entryId);
  assert.equal(normalized(reopened.stdout).split(last.answer.text).length - 1, 1);
  assert.doesNotMatch(reopened.stdout, /thinking>|GENU_BLUE_729|hexagon/);
  const follow = await turn(reopened, 'What exact code and shape did I ask you to remember? State both.');
  assert.match(follow.answer.text, /GENU_BLUE_729/);
  assert.match(follow.answer.text, /hexagon/i);
  await stop(reopened);
});

for (const signal of ['SIGINT', 'SIGKILL']) {
  test(`P5-interruption-recovery ${signal}: no resubmission, settlement/render and follow-up`, { timeout: 390000 }, async t => {
    requireServer();
    const path = await directory(`P5-${signal}`);
    const interrupted = manage(t, start(path));
    const setupStart = Date.now();
    await ready(interrupted, 60000);
    interrupted.child.stdin.write('Plan a week-long walking trip. Think carefully about distance and rest, then give twenty detailed numbered suggestions.\n');
    await waitFor(() => interrupted.messages.find(message => message.stage === 'view' && message.view.response &&
      (message.view.response.thinking || message.view.response.text)), Math.max(1, 60000 - (Date.now() - setupStart)), 'interruption live point', interrupted);
    const admission = interrupted.messages.find(message => message.stage === 'persisted' && ['placed', 'queued'].includes(message.status));
    assert.ok(admission?.requestId);
    assert.ok(!interrupted.messages.some(message => message.stage === 'persisted' && message.id === admission.id && message.status === 'done'));
    await stop(interrupted, signal);
    record({ stage: 'prior-host-confirmed-ended', directory: path });
    const recoveryStart = Date.now();
    const recovered = manage(t, start(path));
    const result = await settledRender(recovered, 0, 150000, 'recovery');
    assert.ok(Date.now() - recoveryStart <= 150000);
    const restored = recovered.messages.find(message => message.stage === 'restore');
    assert.ok(restored.submissions.some(receipt => receipt.id === admission.id && receipt.requestId === admission.requestId));
    assert.equal(recovered.messages.find(message => message.stage === 'initial').view.pending, true);
    assert.ok(restored.at <= recovered.messages.find(message => message.stage === 'generation-request').at);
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
