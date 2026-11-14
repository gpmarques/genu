import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Writable } from 'node:stream';
import { setTimeout as delay } from 'node:timers/promises';
import { runCase, assertBodyActive, sendInput, OWNED_CLEANUP_MS } from './fixtures/acceptance-case.ts';
import { assertStages, assertTerminalStreaming, type RecordedEvent, type PersistedEvent } from './fixtures/provider.ts';
import type { TaskId, EntryId } from '@earendil-works/pi-durable';

await mkdir('.test-output', { recursive: true });
const artifacts = await mkdtemp(resolve('.test-output/runner-'));
console.log(`Runner artifacts: ${artifacts}`);
interface Event { stage: string; [key: string]: unknown }
function isEvent(value: unknown): value is Event {
  return !!value && typeof value === 'object' && 'stage' in value && typeof value.stage === 'string';
}
function events(stdout: string): Event[] {
  return stdout.split('\n').filter(line => line.startsWith('{')).map(line => {
    const value: unknown = JSON.parse(line);
    assert.ok(isEvent(value));
    return value;
  });
}
async function scenario(t: TestContext, name: string) {
  const args = ['test', '--no-env-file', '--no-install', fileURLToPath(new URL('./fixtures/runner.ts', import.meta.url))];
  const child = spawn(process.execPath, args, {
    detached: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GENU_RUNNER_SCENARIO: name, BUN_OPTIONS: '', NODE_OPTIONS: '', NODE_PATH: '' },
  });
  let stdout = '', stderr = '';
  child.stdout!.on('data', data => { stdout += String(data); });
  child.stderr!.on('data', data => { stderr += String(data); });
  const kill = () => { if (child.pid) { try { process.kill(-child.pid, 'SIGKILL'); } catch {} } };
  const closed = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve, reject) => {
    child.once('error', reject);
    child.once('close', (code, signal) => resolve({ code, signal }));
  });
  const watchdog = setTimeout(kill, 15000);
  t.after(async () => { clearTimeout(watchdog); kill(); await closed; });
  const result = await closed;
  clearTimeout(watchdog);
  await Promise.all([
    writeFile(join(artifacts, name + '.stdout'), stdout),
    writeFile(join(artifacts, name + '.stderr'), stderr),
    writeFile(join(artifacts, name + '.json'), JSON.stringify({ command: process.execPath, args, ...result, watchdogMs: 15000 })),
  ]);
  assert.equal(result.signal, null, stderr);
  return { ...result, stdout, stderr, events: events(stdout) };
}

test('runner: body completes in budget and cleanup can finish after that budget', { timeout: 20000 }, async t => {
  const result = await scenario(t, 'pass');
  assert.equal(result.code, 0, result.stderr);
  const body = result.events.find(event => event.stage === 'body-complete');
  const cleanup = result.events.find(event => event.stage === 'cleanup-complete');
  assert.ok(body && typeof body.elapsed === 'number' && body.elapsed < 6000);
  assert.ok(cleanup && typeof cleanup.elapsed === 'number' && cleanup.elapsed > 6000);
  assert.equal(result.events.filter(event => event.stage === 'owned-exit' && event.code === 0).length, 1);
});

test('runner: original body deadline fails but owned cleanup still finishes', { timeout: 20000 }, async t => {
  const result = await scenario(t, 'body-timeout');
  assert.equal(result.code, 1);
  assert.match(result.stderr, /test timed out after 1200ms/);
  assert.ok(result.events.some(event => event.stage === 'cleanup-complete'));
  assert.ok(!result.events.some(event => event.stage === 'body-complete'));
  assert.equal(result.events.filter(event => event.stage === 'owned-exit' && event.code === 0).length, 1);
});

test('runner: each cleanup keeps its deadline and joins forced owned exit', { timeout: 20000 }, async t => {
  const result = await scenario(t, 'cleanup-timeout');
  assert.equal(OWNED_CLEANUP_MS, 15000);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /owned process cleanup: 350ms deadline exceeded/);
  assert.ok(result.events.some(event => event.stage === 'body-complete'));
  const exits = result.events.filter(event => event.stage === 'owned-exit' && event.signal === 'SIGKILL');
  assert.equal(exits.length, 2);
  const secondStart = result.events.find(event => event.stage === 'second-cleanup-start');
  assert.ok(secondStart && typeof secondStart.elapsed === 'number');
  assert.ok(typeof exits[0].elapsed === 'number' && exits[0].elapsed > 300);
  assert.ok(typeof exits[1].elapsed === 'number' && exits[1].elapsed - secondStart.elapsed > 300);
  assert.ok(!result.events.some(event => event.stage === 'cleanup-complete' || event.stage === 'second-cleanup-complete'));
});

test('runner: body assertion and failures from both cleanup hooks survive', { timeout: 20000 }, async t => {
  const result = await scenario(t, 'both-errors');
  assert.equal(result.code, 1);
  assert.match(result.stderr, /BODY_ASSERTION/);
  assert.match(result.stderr, /CLEANUP_ONE/);
  assert.match(result.stderr, /CLEANUP_TWO/);
  assert.ok(result.events.some(event => event.stage === 'second-cleanup-complete'));
  assert.equal(result.events.filter(event => event.stage === 'owned-exit' && event.code === 0).length, 2);
});

test('runner: quit, repeated stop and explicit kill all join the owned exit', { timeout: 20000 }, async t => {
  const result = await scenario(t, 'quit-and-kill');
  assert.equal(result.code, 0, result.stderr);
  assert.equal(result.events.filter(event => event.stage === 'owned-exit' && event.code === 0).length, 1);
  assert.equal(result.events.filter(event => event.stage === 'owned-exit' && event.signal === 'SIGKILL').length, 1);
  assert.ok(result.events.some(event => event.stage === 'cleanup-complete'));
});

test('runner: primary and cleanup errors keep identity and order', async () => {
  const primary = new Error('primary'), first = new Error('first cleanup'), second = new Error('second cleanup');
  await assert.rejects(runCase(1000, () => { throw primary; }), (error: unknown) => error === primary);
  await assert.rejects(runCase(1000, t => { t.after(() => { throw first; }); }), (error: unknown) => error === first);
  await assert.rejects(runCase(1000, t => {
    t.after(() => { throw first; }); t.after(() => { throw second; }); throw primary;
  }), (error: unknown) => {
    assert.ok(error instanceof AggregateError);
    assert.deepEqual(error.errors, [primary, first, second]);
    return true;
  });
});

test('runner: shared readiness/write boundary blocks expiry before timer delivery', async () => {
  const writes: string[] = [];
  const input = new Writable({ write(chunk, _encoding, callback) { writes.push(String(chunk)); callback(); } });
  let readyChecked = false, timerDelivered = false, blockedBeforeTimer = false, cleaned = false;
  const timer = setTimeout(() => { timerDelivered = true; }, 0);
  try {
    await assert.rejects(runCase(100, async t => {
      t.after(() => { input.end('/quit\n'); cleaned = true; });
      const pending = sendInput(input, 'must-not-write\n', async () => {
        await Promise.resolve();
        assertBodyActive(); readyChecked = true;
      });
      queueMicrotask(() => {
        assert.equal(readyChecked, true);
        const until = performance.now() + 180;
        while (performance.now() < until) {}
      });
      try { await pending; } catch (error) { blockedBeforeTimer = !timerDelivered; throw error; }
    }), /test timed out after 100ms/);
    assert.equal(blockedBeforeTimer, true);
    assert.equal(cleaned, true);
    assert.deepEqual(writes, ['/quit\n']);
    await writeFile(join(artifacts, 'write-boundary-expired.json'), JSON.stringify({
      bodyBudgetMs: 100, readyChecked, blockedBeforeTimer, cleaned, writes,
      liveEntryImported: false, modelCalls: 0,
    }, null, 2));
  } finally { clearTimeout(timer); input.destroy(); }
});

test('runner: shared readiness/write boundary preserves legitimate input bytes', async () => {
  const writes: string[] = [];
  const input = new Writable({ write(chunk, _encoding, callback) { writes.push(String(chunk)); callback(); } });
  try {
    await runCase(1000, async () => {
      await sendInput(input, 'legitimate input\n', async () => { await Promise.resolve(); assertBodyActive(); });
    });
    assert.deepEqual(writes, ['legitimate input\n']);
    await writeFile(join(artifacts, 'write-boundary-positive.json'), JSON.stringify({
      bodyBudgetMs: 1000, writes, liveEntryImported: false, modelCalls: 0,
    }, null, 2));
  } finally { input.destroy(); }
});

test('runner: timed-out continuations cannot admit later work', async () => {
  const continued = Promise.withResolvers<void>();
  let admitted = false, blocked: unknown;
  await assert.rejects(runCase(300, async () => {
    await delay(600);
    try { assertBodyActive(); admitted = true; } catch (error) { blocked = error; }
    finally { continued.resolve(); }
  }), /test timed out after 300ms/);
  await continued.promise;
  assert.equal(admitted, false);
  assert.ok(blocked instanceof Error);
  assert.match(blocked.message, /test timed out after 300ms/);
});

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
