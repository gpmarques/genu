import { fork, type ChildProcess } from 'node:child_process';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { testCase, stopOwnedHost, type OwnedHost } from './acceptance-case.ts';

export interface FixtureHost extends OwnedHost {
  ready: Promise<void>; signal?: NodeJS.Signals | null;
}
export function ownedHost(stopDelay: number | 'ignore', report: (event: object) => void = () => {}): FixtureHost {
  const child: ChildProcess = fork(new URL(import.meta.url), ['host', String(stopDelay)], {
    silent: true, execArgv: ['--no-env-file', '--no-install'],
  });
  const ready = new Promise<void>((resolve, reject) => {
    child.once('message', message => {
      if (message && typeof message === 'object' && 'stage' in message && message.stage === 'ready') resolve();
      else reject(new Error('Unexpected owned fixture readiness.'));
    });
    child.once('error', reject);
  });
  const exit = new Promise<void>((resolve, reject) => {
    child.once('exit', (code, signal) => {
      host.ended = true; host.code = code; host.signal = signal;
      report({ stage: 'owned-exit', pid: child.pid, code, signal }); resolve();
    });
    child.once('error', reject);
  });
  const host: FixtureHost = { child, ready, exit, ended: false, stderr: '' };
  child.stderr!.on('data', data => { host.stderr += String(data); });
  return host;
}

if (process.argv[2] === 'host') {
  process.on('SIGINT', () => {
    if (process.argv[3] !== 'ignore') setTimeout(() => process.exit(0), Number(process.argv[3]));
  });
  process.stdin.on('data', data => {
    if (String(data).includes('/quit\n') && process.argv[3] !== 'ignore') setTimeout(() => process.exit(0), Number(process.argv[3]));
  });
  setInterval(() => {}, 1000);
  process.send?.({ stage: 'ready' });
} else if (process.env.GENU_RUNNER_SCENARIO) {
  const scenario = process.env.GENU_RUNNER_SCENARIO;
  const began = performance.now();
  const report = (event: object) => console.log(JSON.stringify({ elapsed: performance.now() - began, ...event }));
  testCase(`synthetic ${scenario}`, { timeout: scenario === 'pass' ? 6000 : 1200 }, async t => {
    const host = ownedHost(scenario === 'cleanup-timeout' ? 'ignore' : scenario === 'pass' ? 1200 : 100, report);
    t.after(async () => {
      report({ stage: 'cleanup-start' });
      await stopOwnedHost(host, 'SIGINT', scenario === 'cleanup-timeout' ? 350 : 5000);
      report({ stage: 'cleanup-complete' });
      if (scenario === 'both-errors') throw new Error('CLEANUP_ONE');
    });
    if (scenario === 'both-errors' || scenario === 'cleanup-timeout') {
      const second = ownedHost(scenario === 'cleanup-timeout' ? 'ignore' : 100, report);
      t.after(async () => {
        report({ stage: 'second-cleanup-start' });
        await stopOwnedHost(second, 'SIGINT', scenario === 'cleanup-timeout' ? 350 : 5000);
        report({ stage: 'second-cleanup-complete' });
        if (scenario === 'both-errors') throw new Error('CLEANUP_TWO');
      });
      await Promise.all([host.ready, second.ready]);
      if (scenario === 'both-errors') assert.fail('BODY_ASSERTION');
    }
    await host.ready;
    if (scenario === 'quit-and-kill') {
      await stopOwnedHost(host);
      await stopOwnedHost(host);
      const killed = ownedHost('ignore', report);
      t.after(() => stopOwnedHost(killed, 'SIGKILL'));
      await killed.ready;
      await stopOwnedHost(killed, 'SIGKILL');
    }
    if (scenario === 'pass') await delay(5200);
    if (scenario === 'body-timeout') await delay(2200);
    report({ stage: 'body-complete' });
  });
}
