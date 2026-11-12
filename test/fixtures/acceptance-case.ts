import nativeTest from 'node:test';
import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import type { ChildProcess } from 'node:child_process';
import type { Writable } from 'node:stream';

export const OWNED_CLEANUP_MS = 15000;
// P1/P4/each P5 register two hooks. Each stop owns its own cleanup deadline.
const WRAPPER_CLEANUP_MS = 2 * OWNED_CLEANUP_MS;
const WRAPPER_BOOKKEEPING_MS = 5000;

type Cleanup = () => void | Promise<void>;
export interface CaseContext { after(cleanup: Cleanup): void }
type Body = (context: CaseContext) => void | Promise<void>;
const bodyScope = new AsyncLocalStorage<{ deadline: number; controller: AbortController; timeoutError: Error }>();

export function assertBodyActive() {
  const scope = bodyScope.getStore();
  if (!scope) return;
  if (performance.now() >= scope.deadline) scope.controller.abort(scope.timeoutError);
  scope.controller.signal.throwIfAborted();
}

export async function sendInput(input: Pick<Writable, 'write'>, text: string, ready: () => Promise<void>) {
  await ready();
  assertBodyActive();
  input.write(text);
}

export async function runCase(timeout: number, body: Body) {
  const cleanups: Cleanup[] = [], errors: unknown[] = [];
  const controller = new AbortController();
  const timeoutError = new Error(`test timed out after ${timeout}ms`);
  const scope = { deadline: performance.now() + timeout, controller, timeoutError };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => { controller.abort(timeoutError); reject(timeoutError); }, timeout);
  });
  try {
    await Promise.race([expired, bodyScope.run(scope, async () => body({ after(cleanup) { cleanups.push(cleanup); } }))]);
    if (performance.now() >= scope.deadline) throw timeoutError;
  } catch (error) { errors.push(error); }
  finally {
    clearTimeout(timer);
    controller.abort(new Error('Acceptance body ended.'));
  }
  // Cleanup is outside the body scope, including after timeout/assertion failure.
  for (const cleanup of cleanups) {
    try { await cleanup(); } catch (error) { errors.push(error); }
  }
  if (errors.length === 1) throw errors[0];
  if (errors.length > 1) throw new AggregateError(errors, 'Acceptance body/cleanup failed.');
}

function register(name: string, body: Body): Promise<void>;
function register(name: string, options: { timeout: number }, body: Body): Promise<void>;
function register(name: string, options: { timeout: number } | Body, body?: Body): Promise<void> {
  if (typeof options === 'function') return nativeTest(name, options);
  assert.ok(body);
  return nativeTest(name, { timeout: options.timeout + WRAPPER_CLEANUP_MS + WRAPPER_BOOKKEEPING_MS },
    () => runCase(options.timeout, body));
}
export const testCase = Object.assign(register, { after: nativeTest.after });

export interface OwnedHost {
  child: ChildProcess; ended: boolean; exit: Promise<void>;
  code?: number | null; stderr: string;
}

export async function stopOwnedHost(host: OwnedHost, signal?: NodeJS.Signals, budget = OWNED_CLEANUP_MS) {
  if (!host.ended) {
    if (signal) host.child.kill(signal);
    else host.child.stdin!.end('/quit\n');
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([host.exit, new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`owned process cleanup: ${budget}ms deadline exceeded (non-passing).`)), budget);
      })]);
    } catch (error) { host.child.kill('SIGKILL'); await host.exit; throw error; }
    finally { clearTimeout(timer); }
  }
  await host.exit;
  if (signal !== 'SIGKILL') assert.equal(host.code, 0, host.stderr);
}
