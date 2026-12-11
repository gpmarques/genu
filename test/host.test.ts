import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough, Writable } from 'node:stream';
import { mkdtemp, rm, mkdir, cp, copyFile, writeFile, symlink, link, readFile, realpath, stat, readdir, rename } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, delimiter, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, fork, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { BACKGROUND_CONTEXT as ctx } from '@earendil-works/chord/context';
import { AgentDoc, Harness, defineDoc, defineExtension, defineTool, ROOT_CONVERSATION_ID as rootId,
  type ConversationId, type DocumentId, type EntryId, type SubmissionId, type TaskId } from '@earendil-works/pi-durable';
import { createReadTool } from '@earendil-works/pi-durable/tools';
import { InMemoryCredentialStore, Type } from '@earendil-works/pi-ai';
import { fixture, hostCatalog, until, isRecordedEvent, type RecordedEvent } from './fixtures/provider.ts';
import { openApplication } from '../src/application.ts';
import { runTerminal } from '../src/terminal.ts';

const interruptionWarning = 'A tool call was interrupted. Genu cannot confirm what changed.\n';

test('installed help runs from a separate workspace without creating state', { skip: process.platform === 'win32' }, async t => {
  const directory = await realpath(await mkdtemp(join(tmpdir(), 'genu installed ')));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const home = join(directory, 'home');
  const bin = join(home, '.local', 'bin');
  const install = join(home, '.local', 'share', 'genu');
  const workspace = join(directory, 'workspace');
  await mkdir(bin, { recursive: true });
  await mkdir(install, { recursive: true });
  await mkdir(workspace);
  const project = fileURLToPath(new URL('..', import.meta.url));
  await symlink(join(project, 'bin', 'genu'), join(bin, 'genu'));
  await symlink(process.execPath, join(bin, 'bun'));
  await cp(join(project, 'src'), join(install, 'src'), { recursive: true });
  const guide = join(install, 'README.md');
  await copyFile(join(project, 'README.md'), guide);
  await writeFile(join(workspace, '.env'), 'GENU_TEST_DOTENV=not-for-installed-genu\n');
  await writeFile(join(workspace, 'bunfig.toml'), 'preload = ["./caller-preload.mjs"]\n');
  await writeFile(join(workspace, 'caller-preload.mjs'), `import { writeFileSync } from 'node:fs';
writeFileSync('caller-preload-ran', '');
console.log('CALLER_PRELOAD_RAN');`);
  await writeFile(join(workspace, 'probe.mjs'), `import { writeFileSync } from 'node:fs';
writeFileSync('launch.json', JSON.stringify({ cwd: process.cwd(), argv: process.argv.slice(1),
  flags: process.execArgv, loadedDotenv: 'GENU_TEST_DOTENV' in process.env }));`);
  const run = (...args: string[]) => spawnSync('/bin/sh', ['-c', 'exec genu "$@"', 'sh', ...args], {
    cwd: workspace, encoding: 'utf8', timeout: 5000,
    // Keep the runtime's transpiler cache separate from the state this fixture checks.
    env: { HOME: home, PATH: bin, BUN_RUNTIME_TRANSPILER_CACHE_PATH: join(directory, 'cache'),
      BUN_OPTIONS: '--preload=./probe.mjs', CHAT_DATA_DIR: join(workspace, 'shell-state') },
  });
  const result = run('--help');
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  assert.match(result.stdout, /^Usage: genu\n       genu --help\n       genu chats \[--all\] \[text\]\n       genu --resume \[text\]\n/);
  assert.match(result.stdout, /Tab switches scope, Up\/Down move, Enter opens, Esc\/Ctrl\+C cancel\./);
  assert.ok(result.stdout.includes(`For model setup, read “Connect a model” in ${join(install, 'README.md')}.`));
  const launch = JSON.parse(await readFile(join(workspace, 'launch.json'), 'utf8'));
  const entry = join(install, 'src', 'cli.ts');
  assert.equal(launch.cwd, workspace);
  assert.deepEqual(launch.argv, [entry, '--help']);
  assert.ok(launch.flags.includes('--no-env-file'));
  assert.ok(launch.flags.includes('--no-install'));
  assert.equal(launch.loadedDotenv, false);
  assert.deepEqual(await readdir(home), ['.local']);
  const setupError = 'Genu did not open a chat. Model setup is missing or invalid. Run genu --help for model setup.';
  expectError(run(), 1, setupError);
  assert.equal(existsSync(join(home, '.config')), false);

  function expectError(result: ReturnType<typeof run>, status: number, message: string) {
    assert.ifError(result.error);
    assert.equal(result.status, status, result.stderr);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr, `${message}\n`);
  }
  const ttyError = 'genu --resume needs an interactive terminal. Run genu chats to list saved chats without one.';
  expectError(run('--resume', 'saved text'), 1, ttyError);
  expectError(run('--resume', '--', '-saved'), 1, ttyError);
  for (const args of [['chats', '--'], ['chats', '--all', '--all'], ['chats', 'a', 'b'], ['chats', '--', ' '],
    ['chats', 'line\nbreak'], ['chats', 'direction\u202e'], ['--resume', '--'], ['--resume', '-saved'], ['--resume', 'a', 'b'],
    ['open', '1'], ['--workspace', 'Atlas'], ['--help', 'extra argument']]) {
    expectError(run(...args), 2, 'Invalid command. Run genu --help.');
  }
  const reinstallError = 'Genu could not find its installed files. Repeat the install steps in the Genu README.';
  await t.test('missing installed guide', async () => {
    await rm(guide);
    try { expectError(run('--help'), 1, reinstallError); }
    finally { await copyFile(join(project, 'README.md'), guide); }
  });
  await t.test('valid catalog with no installed runtime dependencies', async () => {
    const catalog = join(home, '.config/genu/models.json');
    await mkdir(dirname(catalog), { recursive: true });
    await writeFile(catalog, '{');
    expectError(run(), 1, setupError);
    await writeFile(catalog, JSON.stringify(hostCatalog()));
    expectError(run(), 1, reinstallError);
  });
  const helper = join(install, 'src', 'conversations.ts');
  await rm(helper);
  expectError(run('--help'), 1, reinstallError);
  expectError(run(), 1, reinstallError);
  await copyFile(join(project, 'src', 'conversations.ts'), helper);
  await rm(entry);
  expectError(run('--help'), 1, reinstallError);
  await copyFile(join(project, 'src', 'cli.ts'), entry);
  const bun = join(bin, 'bun');
  const runtimeError = 'Genu requires Bun 1.4.4 on PATH. Install that version, then try again.';
  await rm(bun);
  expectError(run('--help'), 1, runtimeError);
  await writeFile(bun, '#!/bin/sh\nprintf "1.4.3\\n"\nprintf "GATE_DUMMY_SECRET\\n" >&2\n', { mode: 0o755 });
  expectError(run('--help'), 1, runtimeError);

  assert.deepEqual((await readdir(join(home, '.local'))).sort(), ['bin', 'share']);
  assert.deepEqual((await readdir(install)).sort(), ['README.md', 'src']);
  assert.deepEqual((await readdir(workspace)).sort(), ['.env', 'bunfig.toml', 'caller-preload.mjs', 'launch.json', 'probe.mjs']);
});

// Only the Bun PTY fixture needs this part of the runtime API.
const { Bun } = globalThis as typeof globalThis & { Bun: {
  stringWidth(text: string): number;
  spawn(command: string[], options: {
    cwd: string; env: NodeJS.ProcessEnv;
    terminal: { cols: number; rows: number; data(terminal: unknown, data: Uint8Array): void };
  }): { exited: Promise<number>; kill(signal: NodeJS.Signals): void; terminal: { write(data: string): void; close(): void } };
} };

async function installedFixture(t: TestContext) {
  const directory = await realpath(await mkdtemp(join(tmpdir(), 'genu installed ')));
  const home = join(directory, 'home');
  const project = fileURLToPath(new URL('..', import.meta.url));
  const install = join(home, '.local/share/genu');
  const bin = join(home, '.local/bin');
  const catalog = join(home, '.config/genu/models.json');
  const root = join(home, '.local/state/genu/workspaces');
  const hosts: { child: ReturnType<typeof spawn>; closed: Promise<unknown> }[] = [];
  t.after(async () => {
    for (const { child } of hosts) if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await Promise.all(hosts.map(host => host.closed));
    await rm(directory, { recursive: true, force: true });
  });
  for (const path of [install, bin, dirname(catalog)]) await mkdir(path, { recursive: true });
  await cp(join(project, 'src'), join(install, 'src'), { recursive: true });
  for (const name of ['package.json', 'bun.lock', 'README.md', 'models.example.json']) await copyFile(join(project, name), join(install, name));
  await copyFile(join(project, 'bin/genu'), join(bin, 'genu'));
  await symlink(process.execPath, join(bin, 'bun'));
  // Keep the automated suite offline. The guide's frozen install is checked separately.
  await symlink(join(project, 'node_modules'), join(install, 'node_modules'));
  const stateDir = (folder: string) => join(root, createHash('sha256').update(folder).digest('hex'));
  const legacy = join(directory, 'legacy');
  function launch(cwd: string, overrides: NodeJS.ProcessEnv = {}, ...args: string[]) {
    return start('/bin/sh', ['-c', 'exec genu "$@"', 'sh', ...args], cwd, overrides);
  }
  function launchSource(cwd: string, overrides: NodeJS.ProcessEnv) {
    return start(process.execPath, ['--config=/dev/null', '--no-env-file', '--no-install', join(project, 'src/chat.ts')], cwd, overrides);
  }
  function start(command: string, args: string[], cwd: string, overrides: NodeJS.ProcessEnv) {
    const child = spawn(command, args, { cwd,
      env: { HOME: home, PATH: bin, NO_COLOR: '1', CHAT_DATA_DIR: legacy, ...overrides } });
    let stdout = '', stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    const closed = once(child, 'close');
    const timer = setTimeout(() => child.kill('SIGKILL'), 15000);
    void closed.then(() => clearTimeout(timer), () => clearTimeout(timer));
    hosts.push({ child, closed });
    return { child, closed, get stdout() { return stdout; }, get stderr() { return stderr; },
      send(line: string) { child.stdin.write(`${line}\n`); },
      async see(text: string, from = 0) {
        await until(() => stdout.slice(from).includes(text) || child.exitCode !== null || child.signalCode !== null);
        assert.ok(stdout.slice(from).includes(text), `Expected ${JSON.stringify(text)}. stdout: ${stdout}\nstderr: ${stderr}`);
      },
      async quit() { child.stdin.end('/quit\n'); assert.deepEqual(await closed, [0, null], stderr); },
    };
  }
  function picker(cwd: string, overrides: NodeJS.ProcessEnv = {}, redirect = '', size = { cols: 160, rows: 24 }, ...args: string[]) {
    const decoder = new TextDecoder();
    let output = '', done = false;
    const child = Bun.spawn(['/bin/sh', '-c', `exec genu --resume "$@" ${redirect}`, 'sh', ...args], { cwd,
      env: { HOME: home, PATH: bin, NO_COLOR: '1', ...overrides },
      terminal: { ...size, data(_terminal, data) { output += decoder.decode(data, { stream: true }); } } });
    const timer = setTimeout(() => child.kill('SIGKILL'), 10000);
    void child.exited.then(() => { done = true; clearTimeout(timer); });
    t.after(async () => {
      if (!done) child.kill('SIGKILL');
      await child.exited;
      child.terminal.close();
    });
    const read = () => output.replaceAll('\r\n', '\n');
    return { exited: child.exited, signal(signal: NodeJS.Signals) { child.kill(signal); },
      send(keys: string) { child.terminal.write(keys); }, get output() { return read(); },
      async see(text: string, from = 0) {
        const message = () => `Expected ${JSON.stringify(text)}. PTY: ${read()}`;
        try { await until(() => read().slice(from).includes(text) || done, 2000); }
        catch (cause) { throw new Error(message(), { cause }); }
        assert.ok(read().slice(from).includes(text), message());
      },
    };
  }
  return { directory, home, catalog, root, stateDir, launch, launchSource, legacy, picker };
}

for (const launch of ['source', 'installed'] as const) {
  test(`recovery/folded-reset: ${launch} reports once at the native write cutoff`,
    { timeout: 20000, skip: process.platform === 'win32' }, async t => {
      const installed = await installedFixture(t);
      const catalog = hostCatalog('http://127.0.0.1:1/v1');
      catalog.default = { provider: 'fixture', modelId: 'fixture' };
      catalog.providers[0].id = 'fixture';
      catalog.models = [{ ...catalog.models[0], provider: 'fixture', id: 'fixture' }];
      await writeFile(installed.catalog, JSON.stringify(catalog));
      const preload = join(installed.directory, 'folded-reset.mjs');
      await writeFile(preload, `import assert from 'node:assert/strict';
import { appendFileSync } from 'node:fs';
import { Harness, defineExtension, defineTool, ToolResultEntry } from ${JSON.stringify(import.meta.resolve('@earendil-works/pi-durable'))};
import { Type } from ${JSON.stringify(import.meta.resolve('@earendil-works/pi-ai'))};
import { fixture } from ${JSON.stringify(new URL('./fixtures/provider.ts', import.meta.url).href)};
const { FOLDED_MODE: mode, FOLDED_TRACE: trace } = process.env;
const reset = ['queued', 'backpressure', 'throw', 'late'].includes(mode);
const record = event => appendFileSync(trace, event + '\\n');
globalThis.fetch = () => { record('unexpected fetch'); throw new Error('Offline fixture'); };
const unsafe = defineTool({ name: 'fixture_unsafe', description: 'Must not replay', parameters: Type.Object({}), replay: 'unsafe',
  async execute() { record('unexpected replay'); throw new Error('Unsafe tool replayed'); } });
const handoff = defineTool({ name: 'fixture_handoff', description: 'Hand off fixture context', parameters: Type.Object({}), replay: 'safe',
  execute: async () => ({ output: [], control: { handoff: 'Handoff fixture context' } }) });
const open = Harness.open;
Harness.open = async (storage, options, context) => {
  options.registry.install(defineExtension({ name: 'fixture-tool-crash', tools: [unsafe, handoff] }));
  if (mode === 'unrelated' || mode === 'after-ready') {
    const held = fixture({ reply: () => [{ gate: new Promise(() => {}) }] }).models;
    options.models.streamSimple = held.streamSimple.bind(held);
  }
  const harness = await open(storage, options, context);
  if (mode === 'unrelated') {
    const { submissions } = await harness.inspect(context);
    const unrelated = submissions.find(record => record.requestId === 'unrelated-fixture');
    assert.equal(unrelated?.status, 'queued');
    const getSubmission = harness.submission.bind(harness);
    harness.submission = async (...args) => {
      const handle = await getSubmission(...args);
      if (handle?.id === unrelated.id) handle.wait = async () => {
        record('unrelated receipt failed');
        throw new Error('Unrelated queued receipt failed');
      };
      return handle;
    };
  }
  if (mode === 'cancelled') {
    const close = harness.close.bind(harness);
    harness.close = async context => {
      await close(context);
      throw new Error('Cleanup failed after cancellation');
    };
  }
  const get = harness.conversation.bind(harness);
  harness.conversation = async (...args) => {
    const conversation = await get(...args);
    if (!conversation) return;
    let postReadyInput = false;
    if (mode === 'after-ready') {
      const submit = conversation.submit.bind(conversation);
      conversation.submit = (draft, context) => {
        if (draft.content === 'fail after readiness') postReadyInput = true;
        return submit(draft, context);
      };
    }
    const watch = conversation.watch.bind(conversation);
    conversation.watch = async context => {
      if (mode === 'before-view') {
        record('selected watch failed');
        throw new Error('Selected watch failed before first view');
      }
      if (mode === 'cancelled') {
        record('cancelled before view');
        setImmediate(() => process.kill(process.pid, 'SIGTERM'));
        return new Promise((_, reject) => context.abortSignal.addEventListener('abort', () => reject(context.abortSignal.reason), { once: true }));
      }
      const handle = await watch(context), start = handle.start.bind(handle);
      if (mode === 'after-ready') handle.start = listener => start(async (...update) => {
        if (postReadyInput) {
          record('post-ready watch failed');
          throw new Error('Watch failed after a new input');
        }
        await listener(...update);
      });
      if (!reset) return handle;
      const held = Promise.withResolvers();
      void handle.closed.then(held.resolve);
      handle.start = () => start(async frame => {
        if (frame.entries[0]?.kind !== 'pi.reset') { record('folded'); return; }
        assert.equal(frame.entries[0].head, frame.entries[0].id);
        assert.ok(frame.entries.every(entry => !ToolResultEntry.is(entry)));
        record('cut');
        await held.promise;
      });
      return handle;
    };
    return conversation;
  };
  return harness;
};
const write = process.stdout.write.bind(process.stdout);
let releaseWrite;
process.once('beforeExit', () => releaseWrite?.());
process.stdout.write = (chunk, callback) => {
  if (!reset || mode === 'queued') {
    // Do not acknowledge the earlier write until Host can exit on its own.
    record('held');
    write(chunk);
    releaseWrite = callback;
    return false;
  }
  if (String(chunk) !== ${JSON.stringify(interruptionWarning)}) return write(chunk, callback);
  record('accepted');
  write(chunk);
  if (mode === 'throw') throw new Error('Ambiguous stdout write');
  if (mode === 'late') setImmediate(() => { record('late error'); callback(new Error('Late stdout callback error')); });
  else releaseWrite = callback;
  return false;
};
`);
      const diagnostic = launch === 'source'
        ? 'genu failed (1 operation/cleanup error). No input was automatically resubmitted.\n'
        : 'Genu could not finish the chat session. Run genu --help. No input was automatically resubmitted.\n';
      for (const mode of ['queued', 'backpressure', 'throw', 'late', 'before-view', 'cancelled', 'unrelated', 'after-ready'] as const) {
        const reset = mode === 'queued' || mode === 'backpressure' || mode === 'throw' || mode === 'late';
        const workspace = join(installed.directory, mode);
        await mkdir(workspace);
        const state = launch === 'source' ? join(workspace, 'state') : installed.stateDir(workspace);
        await mkdir(state, { recursive: true });
        await crashRecoveryFixture(state, workspace, installed.home,
          reset ? 'crash-tool-reset' : mode === 'after-ready' ? 'crash-tool-handoff' : 'crash-tool-intent');
        if (!reset && mode !== 'after-ready') {
          await crashRecoveryFixture(state, workspace, installed.home, mode === 'unrelated' ? 'crash-tool-result-with-queued' : 'crash-tool-result');
        }
        const { openNodeSqliteStorage } = await import('@earendil-works/pi-durable/storage/sqlite/node');
        async function receipts() {
          const storage = await openNodeSqliteStorage(join(state, 'state.sqlite'));
          try { return (await storage.scanSubmissions({ conversationId: rootId }, 16, undefined, ctx)).items; }
          finally { await storage.close(ctx); }
        }
        const original = (await receipts()).find(record => record.requestId === 'original-tool-input');
        assert.equal(original?.status, 'placed');
        const trace = join(workspace, 'trace');
        const host = (launch === 'source' ? installed.launchSource : installed.launch)(workspace, {
          GENU_MODELS_FILE: installed.catalog, CHAT_DATA_DIR: state, TMPDIR: tmpdir(),
          BUN_OPTIONS: '--preload=../folded-reset.mjs', FOLDED_TRACE: trace, FOLDED_MODE: mode,
        });
        host.child.stdin.end(mode === 'after-ready' ? 'fail after readiness\n' : undefined);
        assert.deepEqual(await host.closed, [1, null], `${mode}: ${host.stdout}\n${host.stderr}`);
        assert.ok(existsSync(trace), `${mode}: ${host.stdout}\n${host.stderr}`);
        const events = (await readFile(trace, 'utf8')).trim().split('\n');
        assert.ok(!events.some(event => event.startsWith('unexpected')), events.join('\n'));
        const accepted = reset && mode !== 'queued';
        assert.equal(events.filter(event => event === 'accepted').length, accepted ? 1 : 0);
        if (reset) {
          assert.ok(events.includes('folded') && events.includes('cut'), events.join('\n'));
          assert.equal(events.filter(event => event === 'held').length, mode === 'queued' ? 1 : 0);
          if (mode === 'late') assert.ok(events.includes('late error'));
          const inputs = (await receipts()).filter(record => record.type === 'input');
          assert.equal(inputs.length, 1);
          const [receipt] = inputs;
          assert.equal(receipt.id, original.id);
          assert.equal(receipt.status, 'unanswered');
          assert.equal(receipt.reason, 'reset');
          assert.equal(receipt.answer, undefined);
        } else {
          const expectedEvent = { 'before-view': 'selected watch failed', cancelled: 'cancelled before view',
            unrelated: 'unrelated receipt failed', 'after-ready': 'post-ready watch failed' }[mode];
          assert.ok(events.includes(expectedEvent), events.join('\n'));
        }
        assert.equal(host.stdout.split(interruptionWarning).length - 1, accepted ? 1 : 0);
        const fallback = mode === 'queued' || mode === 'before-view';
        assert.equal(host.stderr, (fallback ? interruptionWarning : '') + diagnostic, mode);
      }
    });
}

async function crashRecoveryFixture(state: string, workspace: string, home: string, mode: string) {
  const child = fork(new URL('./fixtures/reopen.ts', import.meta.url), [state, mode, workspace], {
    cwd: workspace, env: { HOME: home, TMPDIR: tmpdir() }, silent: true,
    execArgv: ['--config=/dev/null', '--no-env-file', '--no-install'],
  });
  let stderr = '', partial = false;
  child.stderr!.on('data', data => { stderr += data; });
  child.on('message', message => { if (isRecordedEvent(message) && message.stage === 'partial') partial = true; });
  const closed = once(child, 'close');
  try {
    await until(() => partial || child.exitCode !== null || child.signalCode !== null);
    assert.ok(partial, stderr);
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await closed;
  }
  assert.equal(child.signalCode, 'SIGKILL');
}

test('installed chat isolates live workspaces and recovers the saved Atlas input after SIGKILL',
  { skip: process.platform === 'win32', timeout: 24000 }, async t => {
    const installed = await installedFixture(t);
    const atlas = join(installed.directory, 'Atlas'), cedar = join(installed.directory, 'Cedar\u202e');
    const alias = join(installed.directory, 'Atlas alias');
    for (const folder of [atlas, cedar]) {
      await mkdir(folder);
      await writeFile(join(folder, '.env'), 'GENU_MODELS_FILE=not-the-shared-catalog.json\n');
    }
    await symlink(atlas, alias);
    const requests: { model: string; prompt: string; body: string }[] = [];
    const interrupted = 'Atlas interrupted input';
    let modelError: unknown;
    const server = createServer(async (request, response) => {
      try {
        assert.equal(request.url, '/v1/chat/completions');
        let text = '';
        for await (const chunk of request) text += chunk;
        const body = JSON.parse(text) as { model: string; messages: { role: string; content: string }[] };
        const prompt = body.messages.findLast(message => message.role === 'user')!.content;
        assert.equal(typeof prompt, 'string');
        requests.push({ model: body.model, prompt, body: text });
        const event = (delta: object, finish_reason: string | null) => `data: ${JSON.stringify({ id: 'test-owned',
          object: 'chat.completion.chunk', created: 0, model: body.model, choices: [{ index: 0, delta, finish_reason }] })}\n\n`;
        response.writeHead(200, { 'Content-Type': 'text/event-stream' });
        if (prompt === interrupted && requests.filter(item => item.prompt === interrupted).length === 1) {
          response.write(event({ role: 'assistant', content: 'Transient generation text' }, null));
          return;
        }
        response.end(event({ role: 'assistant', content: `Reply to ${prompt}` }, null) + event({}, 'stop') + 'data: [DONE]\n\n');
      } catch (error) { modelError ??= error; response.writeHead(500); response.end(); }
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(async () => { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); });
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const catalog = hostCatalog(`http://127.0.0.1:${address.port}/v1`);
    await writeFile(installed.catalog, JSON.stringify(catalog));
    const a = installed.launch(alias), c = installed.launch(cedar);
    await Promise.all([a.see('you> '), c.see('you> ')]);
    for (const [host, folder] of [[a, atlas], [c, join(installed.directory, 'Cedar\\u{202e}')]] as const) {
      assert.ok(host.stdout.includes(`Workspace: ${folder}\nModel: local/model-a\nType /help for chat commands.\nyou> `), host.stdout);
      assert.match(host.stdout, /conversation> 1: Untitled \(current\)/);
    }
    assert.ok(!c.stdout.includes('\u202e'));
    a.send('/help');
    await a.see('/quit                 Close this chat window.');
    a.send('/help extra');
    await a.see('Type /help for details.');
    assert.equal(requests.length, 0);
    for (const same of [atlas, alias]) {
      const duplicate = installed.launch(same);
      assert.deepEqual(await duplicate.closed, [1, null], duplicate.stderr);
      assert.equal(duplicate.stdout, '');
      assert.equal(duplicate.stderr, 'This workspace has a chat open in another terminal. Use that window, or type /quit there and try again.\n');
    }
    a.send('Atlas first input');
    c.send('Cedar first input');
    await Promise.all([a.see('agent> Reply to Atlas first input'), c.see('agent> Reply to Cedar first input')]);
    const atlasList = `Workspace: ${atlas}\nID   Title\n1    Untitled\n`;
    const cedarList = `Workspace: ${installed.directory}/Cedar\\u{202e}\nID   Title\n1    Untitled\n`;
    async function list(folder: string, output: string, ...args: string[]) {
      const reader = installed.launch(folder, { GENU_MODELS_FILE: 'missing-catalog.json' }, 'chats', ...args);
      assert.deepEqual(await reader.closed, [0, null], reader.stderr);
      assert.equal(reader.stderr, '');
      assert.equal(reader.stdout, output);
    }
    await list(alias, atlasList);
    await list(cedar, cedarList);
    await list(cedar, `${atlasList}\n${cedarList}`, '--all');
    await list(cedar, `${atlasList}    Reply: Reply to Atlas first input\n\n${cedarList}    Reply: Reply to Cedar first input\n`,
      '--all', 'rEpLy TO');
    assert.equal(requests.length, 2);
    const busy = installed.picker(cedar);
    await busy.see('Current workspace');
    busy.send('\t');
    await busy.see('All workspaces');
    busy.send('\x1b[A\r');
    await busy.see('This workspace has a chat open in another terminal.');
    assert.equal(await busy.exited, 1);
    assert.ok(!busy.output.includes('you> '));
    assert.equal(requests.length, 2);
    a.send(interrupted);
    await a.see('Transient generation text');
    const noMatch = 'No matching chats in this workspace. Try genu chats --all with the same text.\n';
    await list(atlas, noMatch, 'Transient generation text');
    a.child.kill('SIGKILL');
    assert.deepEqual(await a.closed, [null, 'SIGKILL']);
    const atlasFile = join(installed.stateDir(atlas), 'state.sqlite');
    assert.ok(existsSync(`${atlasFile}.owner.sqlite`));
    const { openNodeSqliteStorage } = await import('@earendil-works/pi-durable/storage/sqlite/node');
    async function atlasReceipts() {
      const storage = await openNodeSqliteStorage(atlasFile);
      try { return (await storage.scanSubmissions({ conversationId: rootId }, 10, undefined, ctx)).items; }
      finally { await storage.close(ctx); }
    }
    await list(atlas, `${atlasList}    Reply: Reply to Atlas first input\n`, 'Reply to Atlas first');
    await list(atlas, `${atlasList}    Prompt: Atlas interrupted input\n`, 'interrupted input');
    const admitted = await atlasReceipts();
    const unfinished = admitted.find(receipt => receipt.status === 'placed');
    assert.equal(admitted.length, 2);
    assert.ok(unfinished && unfinished.type === 'input' && unfinished.entry && unfinished.requestId);
    c.send('Cedar still active');
    await c.see('agent> Reply to Cedar still active');
    assert.equal(requests.filter(item => item.prompt === interrupted).length, 1);
    assert.ok(requests.filter(item => item.prompt.startsWith('Cedar')).every(item => !item.body.includes('Atlas')));

    catalog.default.modelId = 'model-b';
    await writeFile(installed.catalog, JSON.stringify(catalog));
    const resume = installed.launch(atlas);
    await resume.see('agent> Reply to Atlas interrupted input'); // No stdin input before recovery.
    await resume.see('you> ');
    assert.ok(resume.stdout.includes(`Workspace: ${atlas}\nModel: local/model-a\n`));
    assert.deepEqual(requests.filter(item => item.prompt === interrupted).map(item => item.model), ['model-a', 'model-a']);
    resume.send('/new Fresh selection');
    await resume.see(`Workspace: ${atlas}\nModel: local/model-b\n`);
    await resume.quit();
    await c.quit();
    assert.equal(modelError, undefined);
    const settled = await atlasReceipts();
    assert.equal(settled.length, 2);
    assert.ok(settled.some(receipt => receipt.id === unfinished.id && receipt.status === 'done' &&
      receipt.type === 'input' && receipt.requestId === unfinished.requestId && receipt.entry === unfinished.entry));
    assert.ok(existsSync(join(installed.stateDir(cedar), 'state.sqlite')));
    assert.equal(existsSync(installed.legacy), false);

    await writeFile(join(atlas, 'alternate.json'), JSON.stringify({ ...catalog, default: { provider: 'local', modelId: 'model-a' },
      models: catalog.models.filter(model => model.id === 'model-a') }));
    const refused = installed.launch(atlas, { GENU_MODELS_FILE: './alternate.json' });
    assert.deepEqual(await refused.closed, [1, null], refused.stderr);
    assert.equal(refused.stdout, '');
    assert.equal(refused.stderr, 'The saved model is not configured. Keep its provider and model IDs. Run genu --help for model setup.\n');
    const selected = installed.launch(atlas);
    await selected.see('you> ');
    const selectedId = /conversation> (\d+): Fresh selection \(current\)/.exec(selected.stdout)?.[1];
    assert.ok(selectedId);
    assert.ok(selected.stdout.includes(`Workspace: ${atlas}\nModel: local/model-b\n`));
    await selected.quit();
    const files = [atlasFile, join(installed.stateDir(cedar), 'state.sqlite')];
    function savedRecords() {
      return files.map(file => {
        const db = new DatabaseSync(file);
        try {
          db.exec('PRAGMA query_only = ON');
          return ['durable_metadata', 'record_ids', 'conversations', 'documents', 'document_revisions', 'entries', 'submissions', 'tasks']
            .map(table => db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all());
        } finally { db.close(); }
      });
    }
    const before = savedRecords();
    for (const file of files) await rm(`${file}.owner.sqlite`);
    await list(cedar, cedarList);
    await list(cedar, `${atlasList.replace('1    Untitled', `${selectedId}    Fresh selection\n1    Untitled`)}\n${cedarList}`, '--all');
    await list(cedar, `${atlasList}    Reply: Reply to Atlas first input\n\n${cedarList}    Reply: Reply to Cedar first input\n`,
      '--all', 'first input');
    assert.deepEqual(savedRecords(), before);
    for (const file of files) assert.equal(existsSync(`${file}.owner.sqlite`), false);
    assert.equal(requests.length, 5);

    const liveCedar = installed.launch(cedar);
    await liveCedar.see('you> ');
    const picker = installed.picker(cedar);
    await picker.see(`› Untitled  ${installed.directory}/Cedar\\u{202e}`);
    assert.ok(!picker.output.includes(atlas) && !picker.output.includes('\u202e'));
    assert.equal(existsSync(`${atlasFile}.owner.sqlite`), false);
    picker.send('\t');
    await picker.see('All workspaces');
    await picker.see(`  Untitled  ${atlas}`);
    await picker.see(`› Untitled  ${installed.directory}/Cedar\\u{202e}`);
    const lateStore = join(installed.root, 'f'.repeat(64));
    await mkdir(lateStore);
    await writeFile(join(lateStore, 'state.sqlite'), 'A later Tab or filter must not open this store.');
    let from = picker.output.length;
    picker.send('\t');
    await picker.see('Current workspace', from);
    assert.ok(!picker.output.slice(from).includes(atlas));
    from = picker.output.length;
    picker.send('\tFRESH');
    await picker.see(`Filter: FRESH\n› Fresh selection  ${atlas}\n`, from);
    from = picker.output.length;
    picker.send('\x7f'.repeat(5) + 'ATLAS.\r');
    await picker.see('No matching chats.', from);
    assert.equal(existsSync(`${atlasFile}.owner.sqlite`), false);
    from = picker.output.length;
    picker.send('\x7f');
    await picker.see(`› Fresh selection  ${atlas}`, from);
    from = picker.output.length;
    picker.send('\x1b[B');
    await picker.see(`› Untitled  ${atlas}`, from);
    await rm(lateStore, { recursive: true });
    picker.send('\rdiscarded picker keys\r');
    const location = `Workspace: ${atlas}\nShell folder: ${installed.directory}/Cedar\\u{202e}\nModel: local/`;
    await picker.see(`${location}model-a\n`);
    await picker.see(' you>');
    from = picker.output.length;
    picker.send('Atlas first line after picker\r');
    liveCedar.send('Cedar independent after picker');
    await Promise.all([picker.see('agent> Reply to Atlas first line after picker'), liveCedar.see('agent> Reply to Cedar independent after picker')]);
    assert.deepEqual(requests.slice(5).map(({ model, prompt }) => [model, prompt]).sort(), [
      ['model-a', 'Atlas first line after picker'], ['model-a', 'Cedar independent after picker'],
    ]);
    await picker.see(' you>', from);
    from = picker.output.length;
    picker.send('/new Picked note\r');
    await picker.see('Picked note (current)', from);
    await picker.see(`${location}model-b\n`, from);
    await picker.see(' you>', from);
    picker.send('/quit\r');
    assert.equal(await picker.exited, 0);
    await liveCedar.quit();
    const reopened = installed.launch(atlas);
    await reopened.see('Picked note (current)');
    await reopened.quit();

    const seeded = installed.picker(cedar, {}, '', { cols: 24, rows: 8 }, 'Reply to Atlas first');
    await seeded.see('No matching chats.');
    seeded.send('\t');
    await seeded.see('Reply: Reply to Atlas');
    const bounded = seeded.output.split('\x1b[H\x1b[2J').at(-1)!.split('\n');
    assert.ok(bounded.length <= 8 && bounded.every(line => Bun.stringWidth(line) < 24), JSON.stringify(bounded));
    await mkdir(lateStore);
    await writeFile(join(lateStore, 'state.sqlite'), 'A filter or later Tab must not reopen this scope.');
    from = seeded.output.length;
    seeded.send('not-here\r');
    await seeded.see('No matching chats.', from);
    from = seeded.output.length;
    seeded.send('\x7f'.repeat(8));
    await seeded.see('Reply: Reply to Atlas', from);
    from = seeded.output.length;
    seeded.send('\t');
    await seeded.see('Scope: local', from);
    from = seeded.output.length;
    seeded.send('\t');
    await seeded.see('Reply: Reply to Atlas', from);
    await rm(lateStore, { recursive: true });
    seeded.send('\r');
    await seeded.see(`${location}model-a\n`);
    await seeded.see(' you>');
    seeded.send('/quit\r');
    assert.equal(await seeded.exited, 0);
  });

test('installed list uses only supported visible native chats, without creating missing stores',
  { skip: process.platform === 'win32', timeout: 12000 }, async t => {
    const installed = await installedFixture(t);
    const folder = join(installed.directory, 'Atlas');
    const other = join(installed.directory, 'Elsewhere');
    await mkdir(folder);
    await mkdir(other);
    async function list(cwd: string, status: number, stdout: string, stderr: string, ...args: string[]) {
      const reader = installed.launch(cwd, { GENU_MODELS_FILE: 'missing-catalog.json' }, 'chats', ...args);
      assert.deepEqual(await reader.closed, [status, null], reader.stderr || reader.stdout);
      assert.equal(reader.stdout, stdout);
      assert.equal(reader.stderr, stderr);
    }
    const emptyLocal = 'No saved chats in this workspace. Run genu to start one, or genu chats --all to list every workspace.\n';
    const emptyAll = 'No saved chats. Run genu in a workspace to start one.\n';
    await list(folder, 0, emptyLocal, '');
    await list(other, 0, emptyAll, '', '--all');
    await list(folder, 0, 'No matching chats in this workspace. Try genu chats --all with the same text.\n', '', '--', '-none');
    await list(other, 0, 'No matching chats. Try different text or run genu chats --all.\n', '', '--all', '--', '-none');
    assert.equal(existsSync(installed.root), false);

    const directory = installed.stateDir(folder);
    const file = join(directory, 'state.sqlite');
    const absent = installed.stateDir(other);
    await mkdir(directory, { recursive: true });
    await mkdir(absent);
    await writeFile(join(installed.root, 'not-a-managed-store'), 'ignore this file');
    await list(other, 0, emptyLocal, '');
    await list(other, 0, emptyAll, '', '--all');
    assert.deepEqual(await readdir(absent), []);
    assert.deepEqual(await readdir(directory), []);

    const { openNodeSqliteStorage } = await import('@earendil-works/pi-durable/storage/sqlite/node');
    const storage = await openNodeSqliteStorage(file);
    const longTitle = '🪴'.repeat(251);
    try {
      const deleted = await storage.mintId<ConversationId>();
      const owned = await storage.mintId<ConversationId>();
      const owner = await storage.mintId<TaskId>();
      const metadata = await storage.mintId<DocumentId>();
      const agent = await storage.mintId<DocumentId>();
      await storage.commit([
        { type: 'conversation', value: { id: rootId } },
        { type: 'conversation', value: { id: deleted } },
        { type: 'conversation', value: { id: owned, owner: { taskId: owner, conversationId: rootId } } },
        { type: 'document.create', record: { id: metadata, kind: 'genu.conversations', scope: { kind: 'session' } },
          content: { version: 1, kind: 'base', value: { selectedId: rootId, items: {
            [deleted]: { title: 'Deleted chat', deleted: true }, [owned]: { title: 'Owned chat', deleted: false },
          } } } },
        { type: 'document.create', record: { id: agent, kind: 'pi.agent', scope: { kind: 'conversation', conversationId: rootId },
          history: 'rewindable', fork: 'asOf' }, content: { version: 1, kind: 'base', value: { cwd: other } } },
      ], ctx);
      await storage.commit([
        { type: 'document.change', id: metadata, content: { version: 1, kind: 'delta', ops: [['s', ['items', '1'], { title: longTitle, deleted: false }]] } },
        { type: 'document.change', id: agent, content: { version: 1, kind: 'base', value: { cwd: folder } } },
      ], ctx);
    } finally { await storage.close(ctx); }
    const output = `Workspace: ${folder}\nID   Title\n1    ${'🪴'.repeat(239)}…\n`;
    await list(folder, 0, output, '');
    await rm(folder, { recursive: true });
    await list(other, 0, output, '', '--all'); // A missing saved folder is still listed.
    assert.deepEqual(await readdir(absent), []);
    assert.equal(existsSync(`${file}.owner.sqlite`), false);

    const badDir = join(installed.root, 'f'.repeat(64));
    await mkdir(badDir);
    const badFile = join(badDir, 'state.sqlite');
    const unsupported = 'Genu does not recognize a chat store layout or saved record. Use the Genu version that saved it. No chats were changed.\n';
    const allHint = 'To search one workspace, run genu chats there.\n';
    const current = new DatabaseSync(file);
    try {
      const snapshot = current.prepare('SELECT * FROM documents ORDER BY id');
      const original = current.prepare('SELECT record FROM documents WHERE kind = ?');
      const change = current.prepare('UPDATE documents SET record = json_set(record, ?, json(?)) WHERE kind = ?');
      const restore = current.prepare('UPDATE documents SET record = ? WHERE kind = ?');
      for (const [kind, field, value] of [
        ['pi.agent', '$.retiredAt', '1'],
        ['genu.conversations', '$.scope', '{"kind":"conversation","conversationId":1}'],
      ]) {
        const address = JSON.stringify(kind);
        const record = original.get(address)?.record;
        assert.ok(typeof record === 'string');
        change.run(field, value, address); // Leave the indexed address and lifecycle untouched.
        const before = snapshot.all();
        await list(other, 1, '', unsupported + allHint, '--all');
        assert.deepEqual(snapshot.all(), before);
        restore.run(record, address);
      }
    } finally { current.close(); }
    await writeFile(badFile, 'This is not SQLite.');
    await list(other, 1, '', unsupported + allHint, '--all');
    await rm(badFile);
    await (await openNodeSqliteStorage(badFile)).close(ctx);
    const bad = new DatabaseSync(badFile);
    try {
      bad.exec('UPDATE durable_schema SET version = 2');
      await list(other, 1, '', unsupported + allHint, '--all');
      bad.exec('UPDATE durable_schema SET version = 1; DROP TABLE document_revisions; ' +
        'CREATE VIEW document_revisions AS SELECT 1 AS document_id, 1 AS seq, 1 AS version, \'base\' AS kind, \'{}\' AS content');
      await list(other, 1, '', unsupported + allHint, '--all');
    } finally { bad.close(); }
    await rm(badDir, { recursive: true });
    const misplaced = join(absent, 'state.sqlite');
    await copyFile(file, misplaced);
    await list(other, 1, '', unsupported);
    await list(other, 1, '', unsupported + allHint, '--all');
  });

test('installed search finds receipt-linked text outside current context and excludes other saved text',
  { skip: process.platform === 'win32', timeout: 12000 }, async t => {
    const installed = await installedFixture(t);
    const atlas = join(installed.directory, 'Atlas'), cedar = join(installed.directory, 'Cedar');
    const fileFor = (folder: string) => join(installed.stateDir(folder), 'state.sqlite');
    for (const folder of [atlas, cedar]) {
      await mkdir(folder);
      await mkdir(installed.stateDir(folder), { recursive: true });
    }
    const { openNodeSqliteStorage } = await import('@earendil-works/pi-durable/storage/sqlite/node');
    const cut = defineTool({ name: 'fixture_cut', description: 'Cut the active context', parameters: Type.Object({}),
      execute: async () => ({ output: [{ type: 'text', text: 'TOOL_RESULT_ONLY' }], control: { handoff: 'HANDOFF_ONLY' } }) });
    const reply = `${'🪴'.repeat(220)}\n\t -[Märker].+\u001b\u202e\u2028 ${'葉'.repeat(220)}`;
    const releaseLater = Promise.withResolvers<void>();
    const native = fixture({ extensions: [defineExtension({ name: 'cut', tools: [cut] })], reply: (_request, n) => n === 1 ? [{
      thinking: 'THINKING_ONLY', text: reply,
      calls: [{ id: 'cut', name: 'fixture_cut', arguments: { marker: 'TOOL_ARGUMENT_ONLY' } }],
    }] : n === 2 ? [{ text: 'Märker in a newer receipt', gate: releaseLater.promise }] : n === 3 ? [{ text: 'Shared later answer' }] :
      n === 4 ? [{ text: 'FAILED_PARTIAL_ONLY', error: 'Fixture failure' }] : [{ text: 'DELETED_OR_OWNED_REPLY' }] });
    const file = fileFor(cedar);
    const harness = await Harness.open(await openNodeSqliteStorage(file), native, ctx);
    let answer: EntryId, receipt: SubmissionId, prompt: EntryId, passiveEntry: EntryId, forkId: ConversationId;
    try {
      const agent = { ...native.agent, cwd: cedar };
      const root = await harness.root(ctx, { agent });
      const passive = await root.submit({ type: 'write', entry: { kind: 'pi.user',
        model: [{ role: 'user', content: 'PASSIVE_ONLY', timestamp: Date.now() }] } }, ctx);
      const passiveResult = await passive.wait(ctx);
      assert.ok(passiveResult.status === 'done' && passiveResult.type === 'write');
      passiveEntry = passiveResult.entry;
      const first = await root.submit({ type: 'input', content: 'Old prompt [a.b]', requestId: 'old-prompt' }, ctx);
      const settled = await first.wait(ctx);
      assert.ok(settled.status === 'done' && settled.type === 'input');
      ({ id: receipt, answer, entry: prompt } = settled);
      const active = await root.context(ctx);
      assert.ok(active.entries.some(entry => entry.kind === 'pi.reset'));
      assert.ok(active.entries.every(entry => entry.id !== prompt && entry.id !== answer));
      const fork = await root.fork(answer, { ownership: { kind: 'ownerless' } }, ctx);
      forkId = fork.id;
      assert.ok((await fork.context(ctx)).entries.some(entry => entry.id === answer));
      const later = await root.submit({ type: 'input', content: 'Newer prompt Märker', requestId: 'new-prompt' }, ctx);
      const steer = await root.submit({ type: 'input', content: 'Steer the later turn', whenBusy: 'steer' }, ctx);
      const follow = await root.submit({ type: 'input', content: 'Follow up the later turn' }, ctx);
      releaseLater.resolve();
      const [laterResult, a, b] = await Promise.all([later.wait(ctx), steer.wait(ctx), follow.wait(ctx)]);
      assert.ok(laterResult.status === 'done' && laterResult.type === 'input');
      assert.ok(a.status === 'done' && a.type === 'input' && b.status === 'done' && b.type === 'input' && a.answer === b.answer);
      const summary = await root.submit({ type: 'write', entry: { kind: 'pi.compaction', head: laterResult.entry,
        model: [{ role: 'user', content: 'SUMMARY_ONLY', timestamp: Date.now() }] } }, ctx);
      assert.equal((await summary.wait(ctx)).status, 'done');
      const unanswered = await root.submit({ type: 'input', content: 'An unanswered prompt' }, ctx);
      assert.equal((await unanswered.wait(ctx)).status, 'unanswered');
      const deleted = await harness.createConversation({ ownership: { kind: 'ownerless' }, agent }, ctx);
      const deletedInput = await deleted.submit({ type: 'input', content: 'DELETED_ONLY' }, ctx);
      assert.equal((await deletedInput.wait(ctx)).status, 'done');
      const metadata = defineDoc<{ selectedId: number; items: Record<string, { title: string; deleted: boolean }> }>({
        kind: 'genu.conversations', scope: 'session', version: 1, initial: () => ({ selectedId: rootId, items: {} }),
      });
      await harness.commit(async tx => { Object.assign((await tx.doc(metadata)).items, {
        [rootId]: { title: 'Märker [a.b] notes', deleted: false }, [deleted.id]: { title: 'Deleted', deleted: true },
      }); }, ctx);
      // Native storage below adds owned and queued rows without scheduling the fixture task.
    } finally { releaseLater.resolve(); await harness.close(ctx); }
    const storage = await openNodeSqliteStorage(file);
    try {
      const owned = await storage.mintId<ConversationId>(), owner = await storage.mintId<TaskId>();
      const entry = await storage.mintId<EntryId>(), ownedReceipt = await storage.mintId<SubmissionId>();
      const queued = await storage.mintId<SubmissionId>();
      await storage.commit([
        { type: 'conversation', value: { id: owned, owner: { taskId: owner, conversationId: rootId } } },
        { type: 'entry', value: { id: entry, conversationId: owned, kind: 'pi.user',
          model: [{ role: 'user', content: 'OWNED_ONLY', timestamp: 1 }] } },
        { type: 'submission', value: { id: ownedReceipt, conversationId: owned, type: 'input', status: 'placed', entry } },
        { type: 'submission', value: { id: queued, conversationId: rootId, type: 'input', status: 'queued', requestId: 'QUEUED_ONLY' } },
      ], ctx);
    } finally { await storage.close(ctx); }
    const good = await Harness.open(await openNodeSqliteStorage(fileFor(atlas)), native, ctx);
    try { await good.root(ctx, { agent: { ...native.agent, cwd: atlas } }); }
    finally { await good.close(ctx); }

    const noMatch = 'No matching chats in this workspace. Try genu chats --all with the same text.\n';
    const unsupported = 'Genu does not recognize a chat store layout or saved record. Use the Genu version that saved it. No chats were changed.\n';
    const title = `Workspace: ${cedar}\nID   Title\n1    Märker [a.b] notes\n`;
    async function list(args: string[], status = 0, stderr = '') {
      const reader = installed.launch(cedar, { GENU_MODELS_FILE: 'missing-catalog.json' }, 'chats', ...args);
      assert.deepEqual(await reader.closed, [status, null], reader.stderr || reader.stdout);
      assert.equal(reader.stderr, stderr);
      return reader.stdout;
    }
    assert.equal(await list(['[A.B]']), `${title}    Prompt: Old prompt [a.b]\n`);
    assert.equal(await list([' A.B ']), noMatch);
    assert.equal(await list(['MÄRKER']), `${title}    Reply: Märker in a newer receipt\n`);
    assert.equal(await list([' MÄRKER ']), noMatch, 'outer spaces are literal');
    assert.equal(await list(['nOtEs']), title);
    assert.equal(await list(['unanswered prompt']), `${title}    Prompt: An unanswered prompt\n`);
    assert.equal(await list(['Shared later answer']), `${title}    Reply: Shared later answer\n`);
    assert.equal(await list(['marker']), noMatch, 'accents are not normalized');
    const output = await list(['--', '-[märker].+']);
    assert.ok(output.startsWith(`${title}    Reply: …`) && output.endsWith('…\n'), output);
    assert.match(output, /-\[Märker\]\.\+\\u\{1b\}\\u\{202e\}\\u\{2028\} 葉/);
    assert.ok(Array.from(output.split('    Reply: ')[1].trimEnd()).length <= 160);
    assert.ok(!output.includes('\x1b') && !output.includes('\u202e') && !output.includes('\t'));
    assert.equal(await list(['-bad'], 2, 'Invalid command. Run genu --help.\n'), '');
    for (const hidden of ['THINKING_ONLY', 'TOOL_RESULT_ONLY', 'TOOL_ARGUMENT_ONLY', 'HANDOFF_ONLY', 'PASSIVE_ONLY',
      'SUMMARY_ONLY', 'FAILED_PARTIAL_ONLY', 'DELETED_ONLY', 'DELETED_OR_OWNED_REPLY', 'OWNED_ONLY', 'QUEUED_ONLY']) {
      assert.equal(await list([hidden]), noMatch, hidden);
    }
    const metadataList = `Workspace: ${cedar}\nID   Title\n${forkId}    Untitled\n1    Märker [a.b] notes\n`;
    assert.equal(await list(['cEdAr']), metadataList);
    const picker = installed.picker(cedar, { GENU_MODELS_FILE: 'missing-catalog.json' }, '', { cols: 24, rows: 8 }, '--', '-[märker].+');
    await picker.see('Search: -[märker].+');
    await picker.see('Reply: ');
    const frame = picker.output.split('\x1b[H\x1b[2J').at(-1)!.split('\n');
    const excerptRow = frame.find(line => line.trimStart().startsWith('Reply: '));
    assert.ok(excerptRow && excerptRow.includes('-[Märker].+'), `Late match must be visible: ${JSON.stringify(frame)}`);
    assert.ok(!/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(excerptRow));
    assert.ok(frame.length <= 8 && frame.every(line => Bun.stringWidth(line) < 24), JSON.stringify(frame));
    assert.equal(existsSync(`${file}.owner.sqlite`), false);
    picker.send('\x03');
    await picker.see('No chat opened.');
    assert.equal(await picker.exited, 0);
    assert.equal(existsSync(`${file}.owner.sqlite`), false);

    const db = new DatabaseSync(file);
    try {
      const allError = unsupported + 'To search one workspace, run genu chats there.\n';
      for (const [table, id, field, value] of [
        ['submissions', receipt, '$.status', '"placed"'], ['submissions', receipt, '$.requestId', '"changed"'],
        ['submissions', receipt, '$.answer', '999999'], ['entries', prompt, '$.id', '999999'],
        ['submissions', receipt, '$.entry', String(passiveEntry)],
        ['entries', answer, '$.byTaskId', '0'], ['entries', answer, '$.byTaskId', String(answer)],
        ['entries', answer, '$.byTaskId', String(answer + 1)], ['entries', answer, '$.model[0].stopReason', '"aborted"'],
      ] as const) {
        const row = db.prepare(`SELECT record FROM ${table} WHERE id = ?`).get(id);
        assert.ok(typeof row?.record === 'string');
        db.prepare(`UPDATE ${table} SET record = json_set(record, ?, json(?)) WHERE id = ?`).run(field, value, id);
        assert.equal(await list([]), metadataList, 'metadata listing must not read a message or receipt');
        assert.equal(await list(['--all', 'Untitled'], 1, allError), '', 'a good group must not print before failure');
        db.prepare(`UPDATE ${table} SET record = ? WHERE id = ?`).run(row.record, id);
      }
      db.prepare('UPDATE entries SET conversation_id = ?, record = json_set(record, \'$.conversationId\', ?) WHERE id = ?')
        .run(forkId, forkId, answer);
      assert.equal(await list(['--all', 'Untitled'], 1, allError), '', 'both IDs agree but the answer belongs to another chat');
      db.exec('DROP TABLE entries; CREATE VIEW entries AS SELECT 1 AS id, 1 AS conversation_id, NULL AS head, \'{}\' AS record');
      assert.equal(await list([]), metadataList);
      assert.equal(await list(['--all', 'Untitled'], 1, allError), '', 'a similar-looking view is not a native table');
      db.exec(`DROP VIEW entries; CREATE TABLE entries (id INTEGER PRIMARY KEY, conversation_id INTEGER NOT NULL,
        head INTEGER, commit_seq INTEGER NOT NULL, record TEXT NOT NULL) STRICT;
        DROP TABLE submissions; CREATE TABLE submissions (id INTEGER PRIMARY KEY, conversation_id INTEGER,
        request_id TEXT, status TEXT NOT NULL, record TEXT NOT NULL) STRICT`);
      assert.equal(await list(['--all', 'Untitled'], 1, allError), '', 'a nullable search scope is not the native table');
    } finally { db.close(); }
  });

test('compaction/terminal-order: installed PTY shows a plain line during the native wait',
  { skip: process.platform === 'win32', timeout: 15000 }, async t => {
    const installed = await installedFixture(t);
    const folder = join(installed.directory, 'Compaction');
    await mkdir(folder);
    const releaseSummary = Promise.withResolvers<void>();
    const requests: string[] = [];
    const notice = 'Summarizing older messages before replying.';
    const seed = 'Seed reply: ' + 'word '.repeat(15000);
    let summaryRequested = false;
    const server = createServer(async (request, response) => {
      let body = '';
      for await (const chunk of request) body += chunk;
      requests.push(body);
      const { model, messages } = JSON.parse(body) as { model: string; messages: { role: string; content: string }[] };
      const summary = messages[0]?.content.includes('context summarization assistant');
      const first = requests.length === 1;
      const event = (fields: object) => `data: ${JSON.stringify({ id: 'pty-fixture',
        object: 'chat.completion.chunk', created: 0, model, ...fields })}\n\n`;
      response.writeHead(200, { 'Content-Type': 'text/event-stream' });
      if (summary) { summaryRequested = true; await releaseSummary.promise; }
      const content = first ? seed : summary ? 'PTY fixture summary' : 'PTY fixture reply';
      response.end(event({ choices: [{ index: 0, delta: { role: 'assistant', content }, finish_reason: null }] }) +
        event({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
          usage: { prompt_tokens: first ? 22000 : 2, completion_tokens: 1, total_tokens: first ? 22001 : 3 } }) + 'data: [DONE]\n\n');
    });
    t.after(async () => {
      releaseSummary.resolve(); server.closeAllConnections();
      await new Promise<void>(resolve => server.close(() => resolve()));
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const catalog = hostCatalog(`http://127.0.0.1:${address.port}/v1`);
    for (const model of catalog.models) model.contextWindow = 32768;
    await writeFile(installed.catalog, JSON.stringify(catalog));
    const primer = installed.launch(folder);
    primer.send('seed history');
    await primer.see(seed.trimEnd());
    await primer.quit();

    const pty = installed.picker(folder);
    await pty.see('› Untitled');
    pty.send('\r');
    await pty.see('you>');
    const start = pty.output.length;
    pty.send('reply after compaction\r');
    await until(() => summaryRequested);
    await until(() => pty.output.slice(start).includes(`${notice}\n`), 1500).catch(cause => {
      throw new Error(`The PTY did not receive a plain notice during the held summary. Tail: ${JSON.stringify(pty.output.slice(-500))}`, { cause });
    });
    assert.equal(requests.length, 2, 'the reply is still blocked');
    releaseSummary.resolve();
    await pty.see('agent> PTY fixture reply\n', start);
    await pty.see('you>', pty.output.indexOf('agent> PTY fixture reply', start));
    pty.send('/quit\r');
    assert.equal(await pty.exited, 0);
    const tail = pty.output.slice(start);
    assert.equal(tail.split(notice).length - 1, 1);
    assert.ok(tail.indexOf(notice) < tail.indexOf('agent> PTY fixture reply'));
    assert.equal(requests.length, 3);
    assert.ok(requests.every(request => !request.includes(notice)));
  });

test('installed picker cancellation and missing terminals open no chat resources',
  { skip: process.platform === 'win32', timeout: 15000 }, async t => {
    const installed = await installedFixture(t);
    const folder = join(installed.directory, 'Workspace');
    await mkdir(folder);
    await writeFile(join(folder, 'observe.mjs'), `
const events = [[process.stdin, ['data', 'keypress', 'end', 'close', 'error']], [process.stdout, ['error']],
  [process, ['SIGINT', 'SIGTERM', 'SIGHUP']]];
const listeners = () => events.flatMap(([stream, names]) => names.flatMap(name => stream.listeners(name)));
const baseline = listeners();
const raw = Boolean(process.stdin.isRaw);
const setRawMode = process.stdin.setRawMode;
process.stdin.setRawMode = function (enabled) {
  const result = setRawMode.call(this, enabled);
  if (enabled === raw) {
    const after = listeners();
    const clean = after.length === baseline.length && after.every((listener, i) => listener === baseline[i]);
    process.stdout.write('Picker terminal restored: ' + (Boolean(this.isRaw) === raw && clean) + '\\n');
  }
  return result;
};
`);
    for (const cancel of ['\x1b', '\x03', '\x04', 'SIGTERM'] as const) {
      const picker = installed.picker(folder, { BUN_OPTIONS: '--preload=./observe.mjs' });
      await picker.see('No matching chats.');
      picker.send('\r');
      if (cancel === 'SIGTERM') picker.signal(cancel);
      else picker.send(cancel);
      await picker.see('No chat opened.');
      await picker.see('Picker terminal restored: true');
      assert.equal(await picker.exited, 0);
      assert.equal(existsSync(installed.root), false);
    }
    const directory = installed.stateDir(folder);
    await mkdir(directory, { recursive: true });
    const file = join(directory, 'state.sqlite');
    await writeFile(file, 'unreadable test store');
    await copyFile(join(folder, 'observe.mjs'), join(installed.directory, 'observe.mjs'));
    const unreadable = installed.picker(installed.directory, { BUN_OPTIONS: '--preload=./observe.mjs' });
    await unreadable.see('No matching chats.');
    unreadable.send('\t');
    await unreadable.see('Picker terminal restored: true');
    await unreadable.see('Genu does not recognize a chat store layout or saved record.');
    assert.equal(await unreadable.exited, 1);
    const terminalError = 'genu --resume needs an interactive terminal. Run genu chats to list saved chats without one.';
    for (const redirect of ['</dev/null', '>/dev/null']) {
      const picker = installed.picker(folder, {}, redirect);
      await picker.see(terminalError);
      assert.equal(await picker.exited, 1);
      assert.ok(!picker.output.includes('Current workspace'));
    }
    assert.deepEqual(await readdir(directory), ['state.sqlite']);
    await rm(file);

    await t.test('four saved chats fit a 24-by-8 pane without hiding the keys', async () => {
      const { openNodeSqliteStorage } = await import('@earendil-works/pi-durable/storage/sqlite/node');
      const storage = await openNodeSqliteStorage(file);
      const items: Record<string, { title: string; deleted: boolean }> = {};
      try {
        for (let n = 1; n <= 4; n++) {
          const id = n === 1 ? rootId : await storage.mintId<ConversationId>();
          items[id] = { title: `🪴 Notes ${n}`, deleted: false };
          const agent = await storage.mintId<DocumentId>();
          await storage.commit([{ type: 'conversation', value: { id } },
            { type: 'document.create', record: { id: agent, kind: 'pi.agent', scope: { kind: 'conversation', conversationId: id },
              history: 'rewindable', fork: 'asOf' }, content: { version: 1, kind: 'base', value: { cwd: folder } } }], ctx);
        }
        const id = await storage.mintId<DocumentId>();
        await storage.commit([{ type: 'document.create', record: { id, kind: 'genu.conversations', scope: { kind: 'session' } },
          content: { version: 1, kind: 'base', value: { selectedId: rootId, items } } }], ctx);
      } finally { await storage.close(ctx); }

      const size = { cols: 24, rows: 8 };
      const picker = installed.picker(folder, { BUN_OPTIONS: '--preload=./observe.mjs' }, '', size);
      await picker.see('› 🪴 Notes 4');
      picker.send('\x1b[B'.repeat(3));
      await picker.see('› 🪴 Notes 1');
      picker.send('\tABCDEFGHIJKLMNOPQRSTUVWX');
      await picker.see('QRSTUVWX');
      picker.send('\x1b');
      await picker.see('Picker terminal restored: true');
      await picker.see('No chat opened.');
      assert.equal(await picker.exited, 0);
      assert.equal(existsSync(`${file}.owner.sqlite`), false);

      const frames = picker.output.split('Picker terminal restored:')[0].split('\x1b[H\x1b[2J').slice(1);
      for (const frame of frames) {
        const widths = frame.split('\n').map(line => Bun.stringWidth(line));
        const height = widths.reduce((sum, width) => sum + Math.max(1, Math.ceil(width / size.cols)), 0);
        assert.ok(height <= size.rows, `Frame uses ${height} rows in a ${size.cols}×${size.rows} pane:\n${frame}`);
        assert.ok(widths.every(width => width < size.cols), frame);
        assert.match(frame, /Tab: scope ↑↓: move\nEnter: open Esc: cancel/);
      }
      assert.match(frames[0], /Scope: local/);
      assert.equal(frames[0].split('\n').length, 8); // Four controls, three chats, and the cursor.
      assert.match(frames.at(-1)!, /Scope: all[\s\S]+QRSTUVWX\nNo matching chats\./);
    });
  });

test('installed picker refuses stale choices without fallback or recreating a store',
  { skip: process.platform === 'win32', timeout: 15000 }, async t => {
    const installed = await installedFixture(t);
    const atlas = join(installed.directory, 'Atlas'), cedar = join(installed.directory, 'Cedar');
    await mkdir(atlas);
    await mkdir(cedar);
    await writeFile(installed.catalog, JSON.stringify(hostCatalog()));
    const seed = installed.launch(atlas);
    await seed.see('you> ');
    seed.send('/new Old chat');
    await seed.see('Old chat (current)');
    const oldId = /conversation> (\d+): Old chat \(current\)/.exec(seed.stdout)?.[1];
    assert.ok(oldId);
    const from = seed.stdout.length;
    seed.send('/open 1');
    await seed.see('conversation> 1: Untitled (current)\nWorkspace:', from);
    await seed.quit();

    const picker = installed.picker(atlas);
    await picker.see(`› Old chat  ${atlas}`);
    const remove = installed.launch(atlas);
    await remove.see('you> ');
    remove.send(`/delete ${oldId}`);
    await remove.see(`Type DELETE ${oldId} to confirm`);
    remove.send(`DELETE ${oldId}`);
    await remove.see(`Logically deleted Conversation ${oldId}.`);
    await remove.quit();
    const unavailable = 'That saved chat is no longer available. Run genu --resume to choose again.';
    async function refuse(picker: ReturnType<typeof installed.picker>, message: string) {
      picker.send('\r');
      await picker.see(message);
      assert.equal(await picker.exited, 1);
      assert.ok(!picker.output.includes('you> '));
    }
    await refuse(picker, unavailable);
    const unchanged = installed.launch(atlas);
    await unchanged.see('conversation> 1: Untitled (current)');
    await unchanged.quit();

    const moved = installed.picker(cedar);
    await moved.see('No matching chats.');
    moved.send('\t');
    await moved.see(`› Untitled  ${atlas}`);
    const original = join(installed.directory, 'renamed');
    await rename(atlas, original);
    await symlink(cedar, atlas);
    await refuse(moved, 'Genu cannot open the saved workspace folder.');
    assert.equal(existsSync(installed.stateDir(cedar)), false);
    await rm(atlas);
    await rename(original, atlas);

    const absent = installed.picker(atlas);
    await absent.see(`› Untitled  ${atlas}`);
    await rename(installed.stateDir(atlas), join(installed.directory, 'removed-store'));
    await refuse(absent, unavailable);
    assert.equal(existsSync(installed.stateDir(atlas)), false);
  });

test('installed chat refuses managed directory, database and owner aliases before opening SQLite',
  { skip: process.platform === 'win32', timeout: 12000 }, async t => {
    const installed = await installedFixture(t);
    const workspace = join(installed.directory, 'workspace');
    const external = join(installed.directory, 'unmanaged');
    for (const folder of [workspace, external, installed.root]) await mkdir(folder, { recursive: true });
    await writeFile(installed.catalog, JSON.stringify(hostCatalog()));
    const directory = installed.stateDir(workspace);
    const outsideFile = join(external, 'outside-file');
    await writeFile(outsideFile, 'Keep these bytes.');
    async function refused() {
      const diagnostic = 'Genu cannot use this workspace store path. Keep the files unchanged and see Saved work in the Genu README.\n';
      for (const args of [[], ['chats'], ['chats', '--all']]) {
        const child = installed.launch(workspace, {}, ...args);
        child.child.stdin.end(args.length ? undefined : '/quit\n');
        assert.deepEqual(await child.closed, [1, null], child.stderr);
        assert.equal(child.stdout, '');
        assert.equal(child.stderr, diagnostic + (args.includes('--all') ? 'To search one workspace, run genu chats there.\n' : ''));
      }
      assert.equal(await readFile(outsideFile, 'utf8'), 'Keep these bytes.');
      assert.deepEqual(await readdir(external), ['outside-file']);
    }
    await symlink(external, directory);
    await refused();
    await rm(directory);
    await mkdir(directory);
    for (const name of ['state.sqlite', 'state.sqlite.owner.sqlite', 'state.sqlite-wal']) {
      const file = join(directory, name);
      for (const alias of [symlink, link]) {
        await alias(outsideFile, file);
        await refused();
        assert.deepEqual(await readdir(directory), [name]);
        await rm(file);
      }
    }
  });

test('foreground command: empty pipe, quit, signal and color environments need no model', { timeout: 15000 }, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'genu-terminal-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const catalogPath = join(directory, 'models.json');
  await writeFile(catalogPath, JSON.stringify(hostCatalog()));
  for (const [name, colorEnv, wantColor] of [
    ['plain', { NO_COLOR: '1', FORCE_COLOR: '' }, false],
    ['forced', { FORCE_COLOR: '1', NO_COLOR: undefined }, true],
    ['dumb', { TERM: 'dumb', FORCE_COLOR: undefined, NO_COLOR: undefined }, false],
  ] as const) {
    const env: NodeJS.ProcessEnv = { ...process.env, GENU_MODELS_FILE: catalogPath, CHAT_DATA_DIR: join(directory, name), ...colorEnv };
    for (const key of Object.keys(env)) if (env[key] === undefined) delete env[key];
    const child = spawn(process.execPath, ['--no-env-file', '--no-install', new URL('../src/chat.ts', import.meta.url).pathname], { cwd: directory, env });
    let stdout = '', stderr = '';
    child.stdout.on('data', data => { stdout += data; });
    child.stderr.on('data', data => { stderr += data; });
    const exit = once(child, 'exit');
    child.stdin.end(name === 'plain' ? '' : '/quit\n');
    const [code] = await exit;
    assert.equal(code, 0, stderr);
    assert.equal(stdout.includes('\x1b['), wantColor);
  }
  const child = spawn(process.execPath, ['--no-env-file', '--no-install', new URL('../src/chat.ts', import.meta.url).pathname], { cwd: directory, env: { ...process.env, GENU_MODELS_FILE: catalogPath, CHAT_DATA_DIR: join(directory, 'signal') } });
  let output = '';
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.resume();
  const exit = once(child, 'exit');
  await until(() => output.includes('you>'));
  child.kill('SIGTERM');
  assert.equal((await exit)[0], 0);
});

async function copiedHost(t: TestContext, directory = tmpdir()) {
  const project = fileURLToPath(new URL('..', import.meta.url));
  const workspace = await realpath(await mkdtemp(join(directory, 'genu-bootstrap-')));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  await cp(join(project, 'src'), join(workspace, 'src'), { recursive: true });
  for (const name of ['package.json', 'bunfig.toml']) await copyFile(join(project, name), join(workspace, name));
  await mkdir(join(workspace, 'test'));
  await copyFile(join(project, 'test/acceptance.test.ts'), join(workspace, 'test/acceptance.test.ts'));
  await symlink(join(project, 'node_modules'), join(workspace, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  await writeFile(join(workspace, 'models.json'), JSON.stringify(hostCatalog()));
  return workspace;
}

async function copiedLaunch(t: TestContext, workspace: string, entry: 'direct' | 'package' | 'acceptance', variables: NodeJS.ProcessEnv = {}, launchCwd = workspace, forgedCode?: 'ModelsFileInvalid' | 'ModelUnavailable') {
  const trace = join(workspace, 'runtime.jsonl'), network = join(workspace, 'network-attempt');
  const preload = join(workspace, 'tripwire.mjs');
  await writeFile(preload, `import { appendFileSync, writeFileSync } from 'node:fs';
appendFileSync(${JSON.stringify(trace)}, JSON.stringify({bun:process.versions.bun,execPath:process.execPath,cwd:process.cwd()})+'\\n');
globalThis.fetch = () => { writeFileSync(${JSON.stringify(network)}, 'unexpected fetch'); throw new Error('Offline network tripwire'); };
${forgedCode ? `const { Harness } = await import('@earendil-works/pi-durable');
Harness.open = async () => { throw Object.assign(new Error('SYNTHETIC_SECRET_FORGED_MESSAGE'),
  { code: ${JSON.stringify(forgedCode)}, name: ${JSON.stringify(forgedCode === 'ModelUnavailable' ? 'SavedModelFailure' : 'ConfigurationFailure')} }); };
` : ''}`);
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of ['NODE_PATH', 'CHAT_DATA_DIR', 'GENU_MODELS_FILE', 'LLAMA_BASE_URL', 'LLAMA_API_KEY', 'NO_COLOR', 'FORCE_COLOR', 'TERM', 'GENU_LITERAL']) delete env[key];
  env.GENU_MODELS_FILE = join(workspace, 'models.json');
  Object.assign(env, variables);
  env.PATH = dirname(process.execPath) + delimiter + (process.env.PATH ?? '');
  // Native BUN_OPTIONS carries the test tripwire into the real package-script child too.
  env.BUN_OPTIONS = '--preload=./tripwire.mjs';
  const args = entry === 'package' ? ['--no-env-file', '--no-install', 'run', '--silent', 'chat:resume:llama']
    : entry === 'acceptance' ? ['test', '--no-env-file', '--no-install', './test/acceptance.test.ts']
      : ['--no-env-file', '--no-install', './src/chat.ts'];
  const child = spawn(process.execPath, args, { cwd: launchCwd, env, detached: process.platform !== 'win32' });
  let stdout = '', stderr = '', expired = false;
  child.stdout.on('data', chunk => { stdout += chunk; });
  child.stderr.on('data', chunk => { stderr += chunk; });
  const closed = once(child, 'close');
  const kill = () => {
    if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGKILL');
    else child.kill('SIGKILL');
  };
  const timer = setTimeout(() => { expired = true; kill(); }, 8000);
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) kill();
    await closed;
    clearTimeout(timer);
  });
  child.stdin.end('/quit\n');
  const [code, signal] = await closed;
  clearTimeout(timer);
  assert.equal(expired, false, `Bootstrap deadline: ${stdout}\n${stderr}`);
  assert.equal(signal, null, stderr);
  assert.equal(existsSync(network), false, 'Actual Host/acceptance bootstrap must not attempt network I/O.');
  assert.equal(existsSync(trace), true, `Missing bootstrap trace (exit ${code}): ${stdout}\n${stderr}`);
  for (const line of (await readFile(trace, 'utf8')).trim().split('\n')) {
    const value: unknown = JSON.parse(line);
    assert.ok(value !== null && typeof value === 'object' && 'bun' in value && 'execPath' in value && 'cwd' in value);
    assert.equal(value.bun, '1.4.4');
    assert.equal(value.execPath, process.execPath);
    assert.equal(value.cwd, workspace);
  }
  assert.doesNotMatch(stderr, /GATE_DUMMY_SECRET/);
  return { code, stdout, stderr };
}

for (const entry of ['direct', 'package'] as const) {
  for (const settings of ['literal', 'shell-empty', 'absent'] as const) {
    test(`host-env-package-and-direct: ${entry} ${settings}`, { timeout: 12000 }, async t => {
      const workspace = await copiedHost(t);
      await writeFile(join(workspace, '.env.local'), 'CHAT_DATA_DIR=./ignored-local\n');
      await writeFile(join(workspace, '.env.test'), 'CHAT_DATA_DIR=./ignored-mode\n');
      if (settings !== 'absent') await writeFile(join(workspace, '.env'),
        'GENU_LITERAL=expanded\nCHAT_DATA_DIR=./state-$GENU_LITERAL\nLLAMA_API_KEY=GATE_DUMMY_SECRET\nFORCE_COLOR=0\n');
      const variables = settings === 'shell-empty'
        ? { CHAT_DATA_DIR: join(workspace, 'shell-state'), FORCE_COLOR: '' }
        : { NO_COLOR: '1' };
      const result = await copiedLaunch(t, workspace, entry, variables);
      assert.equal(result.code, 0, result.stderr);
      assert.match(result.stdout, /you/);
      assert.equal(result.stdout.includes('\x1b['), settings === 'shell-empty', 'Shell empty FORCE_COLOR remains present and overrides file 0.');
      const state = join(workspace, settings === 'absent' ? '.genu' : settings === 'shell-empty' ? 'shell-state' : 'state-$GENU_LITERAL');
      assert.equal(existsSync(join(state, 'state.sqlite')), true);
      assert.equal(existsSync(join(workspace, 'ignored-local')), false);
      assert.equal(existsSync(join(workspace, 'ignored-mode')), false);
      if (settings === 'shell-empty') assert.equal(existsSync(join(workspace, 'state-$GENU_LITERAL')), false);
      const { openNodeSqliteStorage } = await import('@earendil-works/pi-durable/storage/sqlite/node');
      const storage = await openNodeSqliteStorage(join(state, 'state.sqlite'));
      try {
        const agent = await storage.findDocument({kind: 'pi.agent', scope: {kind: 'conversation', conversationId: rootId}}, 'current', ctx);
        assert.ok(agent);
        assert.equal((await storage.document(agent.id, 'current', ctx))!.value.cwd, workspace);
        assert.equal((await storage.scanSubmissions({conversationId: rootId}, 10, undefined, ctx)).items.length, 0);
      } finally { await storage.close(ctx); }
    });
  }
}

for (const entry of ['direct', 'acceptance'] as const) {
  test(`host-env-error-before-resources: ${entry}`, { timeout: 12000 }, async t => {
    const workspace = await copiedHost(t);
    await mkdir(join(workspace, '.env'));
    const result = await copiedLaunch(t, workspace, entry);
    assert.equal(result.code, 1);
    assert.doesNotMatch(result.stdout, /you>/);
    assert.equal(existsSync(join(workspace, '.genu')), false);
    assert.equal(existsSync(join(workspace, '.test-output')), false, 'Acceptance must fail before artifact/network initialization.');
    assert.match(result.stderr, entry === 'direct' ? /genu failed/ : /Acceptance bootstrap failed/);
  });
}

test('host-catalog: real Host persists declared defaults without replacing a saved model', { timeout: 12000 }, async t => {
  const workspace = await copiedHost(t);
  const catalog = hostCatalog();
  const first = await copiedLaunch(t, workspace, 'direct');
  assert.equal(first.code, 0, first.stderr);
  const { openNodeSqliteStorage } = await import('@earendil-works/pi-durable/storage/sqlite/node');
  async function saved(state = '.genu') {
    const storage = await openNodeSqliteStorage(join(workspace, state, 'state.sqlite'));
    try {
      const document = await storage.findDocument({kind: 'pi.agent', scope: {kind: 'conversation', conversationId: rootId}}, 'current', ctx);
      assert.ok(document);
      return (await storage.document(document.id, 'current', ctx))!.value;
    } finally { await storage.close(ctx); }
  }
  const original = await saved();
  assert.deepEqual(original.model, catalog.default);
  catalog.default.modelId = 'model-b';
  await writeFile(join(workspace, 'models.json'), JSON.stringify(catalog));
  assert.equal((await copiedLaunch(t, workspace, 'package')).code, 0);
  assert.deepEqual(await saved(), original);
  assert.equal((await copiedLaunch(t, workspace, 'direct', { CHAT_DATA_DIR: './fresh' })).code, 0);
  assert.deepEqual((await saved('fresh')).model, catalog.default);
  catalog.models = catalog.models.filter(model => model.id !== 'model-a');
  await writeFile(join(workspace, 'models.json'), JSON.stringify(catalog));
  const missing = await copiedLaunch(t, workspace, 'direct');
  assert.equal(missing.code, 1);
  assert.match(missing.stderr, /Conversation 1: Saved model local\/model-a is not configured\./);
  assert.match(missing.stderr, /Saved model unchanged; no replacement selected\. Saved history retained\./);
  assert.deepEqual(await saved(), original);
});

test('host-catalog: forged native diagnostics never print through the real Host', { timeout: 12000 }, async t => {
  const workspace = await copiedHost(t);
  for (const code of ['ModelsFileInvalid', 'ModelUnavailable'] as const) {
    const result = await copiedLaunch(t, workspace, 'direct', { CHAT_DATA_DIR: `./forged-${code}` }, workspace, code);
    assert.equal(result.code, 1);
    assert.match(result.stderr, /genu failed/);
    assert.doesNotMatch(result.stderr, /SYNTHETIC_SECRET_FORGED_MESSAGE|SavedModelFailure|ConfigurationFailure/);
    assert.doesNotMatch(result.stderr, /ModelsFileInvalid at|Saved model unchanged/);
  }
});

for (const entry of ['acceptance', 'reopen'] as const) {
  for (const invalid of ['json', 'url'] as const) {
    test(`catalog-privacy: ${entry} rejects private ${invalid} before resources`, { timeout: 12000 }, async t => {
      const workspace = await realpath(await mkdtemp(join(tmpdir(), 'genu-catalog-privacy-')));
      t.after(() => rm(workspace, { recursive: true, force: true }));
      const catalog = join(workspace, 'models.json');
      const privateUrl = 'http://SYNTHETIC_PRIVATE_URL_TOKEN:badport/v1';
      await writeFile(catalog, invalid === 'json' ? '{"default": SYNTHETIC_PRIVATE_CATALOG_TOKEN }' : JSON.stringify(hostCatalog(privateUrl)));
      const network = join(workspace, 'unexpected-network');
      const preload = join(workspace, 'no-network.mjs');
      await writeFile(preload, `import { writeFileSync } from 'node:fs';
globalThis.fetch = () => { writeFileSync(${JSON.stringify(network)}, 'unexpected fetch'); throw new Error('Offline network tripwire'); };
`);
      const state = join(workspace, 'state');
      const env: NodeJS.ProcessEnv = { ...process.env, GENU_MODELS_FILE: catalog, CHAT_DATA_DIR: state, NO_COLOR: '1' };
      for (const name of ['BUN_OPTIONS', 'NODE_OPTIONS', 'NODE_PATH', 'LLAMA_BASE_URL', 'LLAMA_API_KEY', 'FORCE_COLOR']) delete env[name];
      const flags = ['--no-env-file', '--no-install', `--preload=${preload}`];
      const args = entry === 'acceptance'
        ? ['test', ...flags, fileURLToPath(new URL('./acceptance.test.ts', import.meta.url))]
        : [...flags, fileURLToPath(new URL('./fixtures/reopen.ts', import.meta.url)), state, 'real'];
      const child = spawn(process.execPath, args, { cwd: workspace, env });
      let stdout = '', stderr = '', expired = false;
      child.stdout.on('data', chunk => { stdout += chunk; });
      child.stderr.on('data', chunk => { stderr += chunk; });
      const closed = once(child, 'close');
      const timer = setTimeout(() => { expired = true; child.kill('SIGKILL'); }, 5000);
      t.after(async () => {
        if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
        await closed;
        clearTimeout(timer);
      });
      child.stdin.end();
      const [code, signal] = await closed;
      clearTimeout(timer);
      assert.equal(expired, false, 'Configuration failure must settle before its deadline.');
      assert.equal(signal, null);
      assert.equal(code, 1, 'Bad configuration must fail, not skip or pass.');
      assert.equal(existsSync(network), false, 'No prerequisite or model request is allowed.');
      assert.equal(existsSync(state), false, 'Validation must precede Store creation.');
      assert.equal(existsSync(join(workspace, '.test-output')), false, 'Validation must precede evidence artifacts.');
      assert.doesNotMatch(stdout + stderr, /SYNTHETIC_PRIVATE_CATALOG_TOKEN|SYNTHETIC_PRIVATE_URL_TOKEN/);
      assert.equal((stdout + stderr).includes(privateUrl), false);
      assert.match(stderr, entry === 'acceptance' ? /Acceptance bootstrap failed\./ : /Acceptance host failed\./);
    });
  }
}

test('host-catalog: lookup and validation precede state creation; loader import is inert', { timeout: 12000 }, async t => {
  const workspace = await copiedHost(t);
  await mkdir(join(workspace, '.env'));
  await writeFile(join(workspace, 'import-inert.mjs'), `import assert from 'node:assert/strict';
const before = ['SIGINT', 'SIGTERM'].map(signal => process.listenerCount(signal));
globalThis.fetch = () => { throw new Error('Import must not fetch'); };
await import('./src/chat.ts');
assert.deepEqual(['SIGINT', 'SIGTERM'].map(signal => process.listenerCount(signal)), before);
console.log('IMPORT_COMPLETED');
`);
  const env: NodeJS.ProcessEnv = { ...process.env, GENU_MODELS_FILE: join(workspace, 'models.json'), CHAT_DATA_DIR: join(workspace, 'import-state') };
  for (const key of ['BUN_OPTIONS', 'NODE_OPTIONS', 'NODE_PATH']) delete env[key];
  const child = spawn(process.execPath, ['--no-env-file', '--no-install', './import-inert.mjs'], { cwd: workspace, env });
  let stdout = '', stderr = '';
  child.stdout.on('data', chunk => { stdout += chunk; });
  child.stderr.on('data', chunk => { stderr += chunk; });
  const closed = once(child, 'close');
  t.after(async () => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); await closed; });
  child.stdin.end();
  const [code, signal] = await closed;
  assert.equal(signal, null, stderr);
  assert.equal(code, 0, stderr);
  assert.equal(stdout, 'IMPORT_COMPLETED\n');
  assert.equal(stderr, '');
  assert.equal(existsSync(join(workspace, '.genu')), false);
  assert.equal(existsSync(join(workspace, 'import-state')), false);
  const { loadHostModels } = await import('../src/chat.ts');
  await rm(join(workspace, '.env'), { recursive: true });
  const relative = await loadHostModels(workspace, { GENU_MODELS_FILE: './models.json', CHAT_DATA_DIR: './elsewhere' });
  assert.equal(relative.models.getModels().length, 2);
  await mkdir(join(workspace, '.genu'));
  await copyFile(join(workspace, 'models.json'), join(workspace, '.genu/models.json'));
  assert.equal((await copiedLaunch(t, workspace, 'direct', { GENU_MODELS_FILE: undefined, CHAT_DATA_DIR: './default-lookup' })).code, 0);
  assert.equal(existsSync(join(workspace, 'default-lookup/state.sqlite')), true);
  for (const [label, path, content] of [
    ['missing', './absent.json', undefined],
    ['malformed', './bad.json', '{SYNTHETIC_PRIVATE_CATALOG'],
    ['empty-path', '', undefined],
  ] as const) {
    if (content) await writeFile(join(workspace, 'bad.json'), content);
    const result = await copiedLaunch(t, workspace, 'direct', { GENU_MODELS_FILE: path, CHAT_DATA_DIR: `./${label}-state` });
    assert.equal(result.code, 1);
    assert.doesNotMatch(result.stdout, /you>/);
    assert.doesNotMatch(result.stderr, /SYNTHETIC_PRIVATE_CATALOG/);
    assert.match(result.stderr, /ModelsFile(?:Invalid|Unavailable)/);
    assert.equal(existsSync(join(workspace, `${label}-state`)), false);
  }
});

test('host-catalog: exact descriptor and environment boundaries', { timeout: 12000 }, async t => {
  const workspace = await copiedHost(t);
  const { loadHostModels } = await import('../src/chat.ts');
  const base = hostCatalog();
  const first = base.models[0];
  const malformed: { value: unknown; message?: string }[] = [null, [], { ...base, extra: 'SYNTHETIC_SECRET' },
    { ...base, default: { provider: 'local', modelId: 'missing' } },
    { ...base, default: { ...base.default, extra: true } },
    { ...base, providers: [...base.providers, ...base.providers] },
    { ...base, providers: [{ id: 'local', apiKeyEnv: null, extra: true }] },
    { ...base, providers: [{ id: 'local', apiKeyEnv: 'BAD-NAME' }] },
    { ...base, providers: [{ id: 'local', apiKeyEnv: null, baseUrlEnv: null }] },
    { ...base, providers: [...base.providers, { id: 'orphan', apiKeyEnv: null }] },
    { ...base, builtinProviders: ['openai', 'openai'] },
    { ...base, builtinProviders: ['unsupported'] },
    { ...base, builtinProviders: ['openai'], providers: [{ id: 'openai', apiKeyEnv: null }] },
    { ...base, models: [...base.models, first] },
  ].map(value => ({ value }));
  for (const change of [
    { headers: { Authorization: 'SYNTHETIC_SECRET' } }, { compat: {} }, { type: 'chat' },
    { api: 'openai-responses' }, { reasoning: 'false' }, { id: 'bad\u202ename' }, { name: ' white ' },
    { input: [] }, { input: ['text', 'text'] }, { input: ['audio'] },
    { contextWindow: 0 }, { maxTokens: 0 }, { maxTokens: 1.1 }, { maxTokens: 999999 },
    { cost: { ...first.cost, input: -1 } }, { cost: { ...first.cost, input: 1e999 } },
    { cost: { ...first.cost, tiers: [] } },
    ...['ftp://localhost', 'http:localhost', 'http://user:SYNTHETIC_SECRET@localhost',
      'http://localhost/?secret', 'http://localhost/#secret', ' http://localhost', 'http://localhost/\n'].map(baseUrl => ({ baseUrl })),
  ]) malformed.push({
    value: { ...base, models: 'id' in change ? [first, { ...base.models[1], ...change }] : [{ ...first, ...change }, base.models[1]] },
    message: 'id' in change ? 'ModelsFileInvalid at models[1].id.' :
      'cost' in change && change.cost?.input === Infinity ? 'ModelsFileInvalid at models[0].cost.input.' : undefined,
  });
  for (const { value, message } of malformed) {
    const text = JSON.stringify(value);
    await writeFile(join(workspace, 'models.json'), message === 'ModelsFileInvalid at models[0].cost.input.'
      ? text.replace('"input":null', '"input":1e999') : text);
    await assert.rejects(loadHostModels(workspace, { GENU_MODELS_FILE: './models.json' }), (error: unknown) => {
      assert.ok(error instanceof Error);
      if (message) assert.equal(error.message, message);
      else assert.match(error.message, /^Models(?:FileInvalid|DefaultUnavailable|EndpointInvalid) at /);
      assert.doesNotMatch(error.message, /SYNTHETIC_SECRET|Authorization|localhost|unsupported|1e999|bad\u202ename/);
      return true;
    }, message);
  }
  await writeFile(join(workspace, 'models.json'), JSON.stringify(base));
  assert.equal((await loadHostModels(workspace, { GENU_MODELS_FILE: './models.json', LLAMA_API_KEY: 'ignored', LLAMA_BASE_URL: 'invalid-unmapped' })).models.getModels().length, 2);
  // An ID can occur under two distinct providers, without merging their credentials or URLs.
  const shared = { ...base, providers: [...base.providers, { id: 'other', apiKeyEnv: null }],
    models: [...base.models, { ...first, provider: 'other' }] };
  await writeFile(join(workspace, 'models.json'), JSON.stringify(shared));
  assert.equal((await loadHostModels(workspace, { GENU_MODELS_FILE: './models.json' })).models.getModels().length, 3);
});

test('host-catalog: native auth is scoped and configuration errors authenticate origin', { timeout: 12000 }, async t => {
  const workspace = await copiedHost(t);
  const { loadHostModels } = await import('../src/chat.ts');
  const base = hostCatalog();
  await writeFile(join(workspace, 'models.json'), JSON.stringify({ ...base,
    builtinProviders: ['openai', 'anthropic', 'openrouter'],
    providers: [{ id: 'local', apiKeyEnv: 'ANTHROPIC_AUTH_TOKEN', baseUrlEnv: 'LLAMA_BASE_URL' }],
  }));
  const environment = { GENU_MODELS_FILE: './models.json', OPENAI_API_KEY: 'SYNTHETIC_OPENAI',
    ANTHROPIC_API_KEY: 'SYNTHETIC_ANTHROPIC', OPENROUTER_API_KEY: 'SYNTHETIC_ROUTER',
    ANTHROPIC_AUTH_TOKEN: 'SYNTHETIC_CUSTOM', AWS_PROFILE: 'ignored',
    LLAMA_BASE_URL: 'http://127.0.0.1:9999/v1/' };
  const { models, agent } = await loadHostModels(workspace, environment);
  assert.deepEqual(agent.model, base.default);
  assert.deepEqual((await models.getAuth('local'))?.auth, { apiKey: 'SYNTHETIC_CUSTOM' });
  assert.equal((await models.getAuth('openai'))?.auth.apiKey, 'SYNTHETIC_OPENAI');
  const auth = models.getProvider('anthropic')?.auth.apiKey;
  assert.ok(auth);
  const resolveAuth = auth.resolve;
  const inspected = t.mock.method(auth, 'resolve', async (input: Parameters<typeof resolveAuth>[0]) => {
    for (const name of ['ANTHROPIC_AUTH_TOKEN', 'AWS_PROFILE', 'AWS_WEB_IDENTITY_TOKEN_FILE', 'GOOGLE_APPLICATION_CREDENTIALS', 'LLAMA_API_KEY']) {
      assert.equal(await input.ctx.env(name), undefined, name);
    }
    assert.equal(await input.ctx.fileExists('~/.config/gcloud/application_default_credentials.json'), false);
    assert.equal(input.credential, undefined);
    return resolveAuth(input);
  });
  assert.equal((await models.getAuth('anthropic'))?.auth.apiKey, 'SYNTHETIC_ANTHROPIC');
  assert.equal(inspected.mock.callCount(), 1);
  assert.equal((await models.getAuth('openrouter'))?.auth.apiKey, 'SYNTHETIC_ROUTER');
  assert.equal(models.getModel('local', 'model-a')?.baseUrl, 'http://127.0.0.1:9999/v1');
  environment.ANTHROPIC_AUTH_TOKEN = 'changed-after-load';
  assert.equal((await models.getAuth('local'))?.auth.apiKey, 'SYNTHETIC_CUSTOM');
  for (const variables of [{ ...environment, ANTHROPIC_API_KEY: '' }, { ...environment, ANTHROPIC_AUTH_TOKEN: '' },
    { ...environment, ANTHROPIC_AUTH_TOKEN: 'bad\nkey' }, { ...environment, LLAMA_BASE_URL: '' }]) {
    await assert.rejects(loadHostModels(workspace, variables), /Models(?:CredentialUnavailable|EndpointInvalid) at /);
  }
  // Exercise the native credential-store boundary, not a structural fake error in production.
  const forged = Object.assign(new Error('SYNTHETIC_SECRET_FORGED_MESSAGE'), { code: 'ModelsFileInvalid' });
  const mockedRead = t.mock.method(InMemoryCredentialStore.prototype, 'read', () => { throw forged; });
  await assert.rejects(models.getAuth('local'), (error: unknown) => {
    assert.notEqual(error, forged);
    return true;
  });
  mockedRead.mock.restore();
  // Inject at the real public native Models.setProvider boundary. ESM exports stay untouched.
  const prototype = Reflect.getPrototypeOf(models);
  assert.ok(prototype);
  const descriptor = Object.getOwnPropertyDescriptor(prototype, 'setProvider');
  assert.ok(descriptor);
  Object.defineProperty(prototype, 'setProvider', { ...descriptor, value() { throw forged; } });
  try {
    await assert.rejects(loadHostModels(workspace, environment), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.equal(error.message, 'ModelsFileInvalid at catalog.');
      assert.equal(error.cause, forged);
      return true;
    });
  } finally { Object.defineProperty(prototype, 'setProvider', descriptor); }
  const builtin = models.getModels('openai')[0];
  assert.ok(builtin);
  await writeFile(join(workspace, 'models.json'), JSON.stringify({
    default: { provider: builtin.provider, modelId: builtin.id }, builtinProviders: ['openai'], providers: [], models: [],
  }));
  assert.equal((await loadHostModels(workspace, environment)).models.getModel(builtin.provider, builtin.id)?.api, 'openai-responses');
  await writeFile(join(workspace, 'models.json'), JSON.stringify({ ...base,
    providers: [{ id: 'local', apiKeyEnv: 'ANTHROPIC_AUTH_TOKEN', baseUrlEnv: 'LLAMA_BASE_URL' }, { id: 'other', apiKeyEnv: null }],
    models: [...base.models, { ...base.models[0], provider: 'other' }],
  }));
  const scoped = await loadHostModels(workspace, { ...environment, LLAMA_API_KEY: 'ignored-ambient-key' });
  assert.equal(scoped.models.getModel('other', 'model-a')?.baseUrl, base.models[0].baseUrl);
  assert.equal((await scoped.models.getAuth('other'))?.auth.apiKey, 'genu-local-no-auth');
  assert.equal((await scoped.models.getAuth('local'))?.auth.apiKey, 'changed-after-load');
  assert.equal(scoped.models.getProvider('anthropic'), undefined);
  assert.equal(existsSync(join(workspace, '.genu')), false);
});

test('host-catalog: native Completions and SQLite preserve history across defaults and missing models', { timeout: 12000 }, async t => {
  const workspace = await realpath(await mkdtemp(join(tmpdir(), 'genu-catalog-http-')));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  const requests: { model: string; body: unknown; authorization: string | undefined }[] = [];
  const server = createServer(async (request, response) => {
    try {
      assert.equal(request.url, '/v1/chat/completions');
      let text = '';
      for await (const chunk of request) text += chunk;
      const body: unknown = JSON.parse(text);
      assert.ok(body && typeof body === 'object' && 'model' in body && typeof body.model === 'string');
      requests.push({ model: body.model, body, authorization: request.headers.authorization });
      response.writeHead(200, { 'Content-Type': 'text/event-stream' });
      response.write(`data: ${JSON.stringify({ id: 'test-owned', object: 'chat.completion.chunk', created: 0,
        model: body.model, choices: [{ index: 0, delta: { role: 'assistant', content: `saved ${body.model} answer` }, finish_reason: null }] })}\n\n`);
      response.end(`data: ${JSON.stringify({ id: 'test-owned', object: 'chat.completion.chunk', created: 0,
        model: body.model, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`);
    } catch { response.writeHead(500); response.end(); }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { server.closeAllConnections(); await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); });
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const catalog = { ...hostCatalog(`http://127.0.0.1:${address.port}/v1`),
    providers: [{ id: 'local', apiKeyEnv: 'TEST_CATALOG_KEY' }] };
  const { loadHostModels } = await import('../src/chat.ts');
  const { openNodeSqliteStorage } = await import('@earendil-works/pi-durable/storage/sqlite/node');
  const catalogPath = join(workspace, 'models.json');
  const database = join(workspace, 'state.sqlite');
  const environment = { GENU_MODELS_FILE: catalogPath, TEST_CATALOG_KEY: 'SYNTHETIC_RUNTIME_ONLY_SECRET' };
  async function open(databasePath = database) {
    const configured = await loadHostModels(workspace, environment);
    return openApplication({ ...configured, registry: fixture().registry,
      storage: await openNodeSqliteStorage(databasePath) }, ctx);
  }
  async function turn(app: Awaited<ReturnType<typeof open>>, lines: string) {
    const input = new PassThrough();
    let text = '';
    const output = new Writable({ write(chunk, _encoding, callback) { text += chunk; callback(); } });
    const running = runTerminal(app, { input, output }, ctx);
    input.end(lines);
    await running;
    return text;
  }
  await writeFile(catalogPath, JSON.stringify(catalog));
  const first = await open();
  try { assert.match(await turn(first, 'remember catalog context\n/quit\n'), /saved model-a answer/); }
  finally { await first.close(ctx); }
  catalog.default.modelId = 'model-b';
  await writeFile(catalogPath, JSON.stringify(catalog));
  const reopened = await open();
  try { assert.match(await turn(reopened, 'continue that context\n/quit\n'), /saved model-a answer/); }
  finally { await reopened.close(ctx); }
  const fresh = await open(join(workspace, 'fresh.sqlite'));
  try { assert.match(await turn(fresh, 'fresh input\n/quit\n'), /saved model-b answer/); }
  finally { await fresh.close(ctx); }
  assert.deepEqual(requests.map(request => request.model), ['model-a', 'model-a', 'model-b']);
  assert.ok(requests.every(request => request.authorization === 'Bearer SYNTHETIC_RUNTIME_ONLY_SECRET'));
  assert.match(JSON.stringify(requests[1].body), /remember catalog context/);
  assert.match(JSON.stringify(requests[1].body), /saved model-a answer/);
  assert.doesNotMatch(JSON.stringify(requests[2].body), /remember catalog context|continue that context/);
  // Real observation mode uses the same loader and preserves native request/HTTP/task attribution.
  const observer = fork(new URL('./fixtures/reopen.ts', import.meta.url), [workspace, 'real'], {
    silent: true, execArgv: ['--no-env-file', '--no-install'], env: { ...process.env, ...environment, NO_COLOR: '1' },
  });
  const trace: RecordedEvent[] = [];
  let stderr = '';
  observer.on('message', event => { assert.ok(isRecordedEvent(event)); trace.push(event); });
  observer.stdout!.resume();
  observer.stderr!.on('data', chunk => { stderr += chunk; });
  const closed = once(observer, 'close');
  const timer = setTimeout(() => observer.kill('SIGKILL'), 5000);
  t.after(async () => { if (observer.exitCode === null && observer.signalCode === null) observer.kill('SIGKILL'); await closed; clearTimeout(timer); });
  observer.stdin!.end('observe configured model\n/quit\n');
  const [code, signal] = await closed;
  clearTimeout(timer);
  assert.equal(signal, null, stderr);
  assert.equal(code, 0, stderr);
  const generation = trace.find(event => event.stage === 'generation-request');
  const http = trace.find(event => event.stage === 'http-response');
  const completed = trace.find(event => event.stage === 'provider-complete');
  assert.ok(generation?.stage === 'generation-request' && http?.stage === 'http-response' && completed?.stage === 'provider-complete');
  assert.equal(http.taskId, generation.taskId);
  assert.equal(completed.taskId, generation.taskId);
  assert.equal(http.status, 200);
  assert.ok(trace.indexOf(generation) < trace.indexOf(http) && trace.indexOf(http) < trace.indexOf(completed));
  assert.equal(requests[3].model, 'model-a');
  async function saved() {
    const storage = await openNodeSqliteStorage(database);
    try {
      const document = await storage.findDocument({kind: 'pi.agent', scope: {kind: 'conversation', conversationId: rootId}}, 'current', ctx);
      assert.ok(document);
      return { agent: (await storage.document(document.id, 'current', ctx))!.value,
        entries: (await storage.scanEntries({ conversationId: rootId }, 256, undefined, ctx)).items,
        receipts: (await storage.scanSubmissions({ conversationId: rootId }, 256, undefined, ctx)).items };
    } finally { await storage.close(ctx); }
  }
  const before = await saved();
  catalog.models = catalog.models.filter(model => model.id !== 'model-a');
  await writeFile(catalogPath, JSON.stringify(catalog));
  await assert.rejects(open(), (error: unknown) => {
    assert.ok(error && typeof error === 'object' && 'code' in error);
    assert.equal(error.code, 'ModelUnavailable');
    return true;
  });
  assert.equal(requests.length, 4, 'Missing saved model cannot dispatch a replacement request.');
  assert.deepEqual(await saved(), before, 'Idle saved agent, history and receipts remain unchanged.');
  for (const file of [database, join(workspace, 'fresh.sqlite'), catalogPath]) {
    assert.equal((await readFile(file)).includes(Buffer.from('SYNTHETIC_RUNTIME_ONLY_SECRET')), false);
  }
});

const directOffers = ['bash', 'edit', 'read', 'write'];
const scriptOffers = ['bash', 'codemode', 'edit', 'read', 'write'];
const readMarker = 'sample-marker-4917';
const directRead = { name: 'read', args: { path: 'sample.txt' }, result: /^sample-marker-4917\s*$/ };
const scriptRead = { name: 'codemode', args: { code: `
  if (typeof models !== "undefined") throw new Error("models must be absent");
  return "nested read: " + await tools.read({ path: "sample.txt" });` },
  result: /^Script completed\n[\s\S]*?\nnested read: sample-marker-4917\s*$/ };
type LaunchCall = { name: string; args: object; result?: RegExp };

async function launchModel(t: TestContext, offers: string[], calls: readonly LaunchCall[] = []) {
  let requests = 0, modelFailure: unknown;
  const server = createServer(async (request, response) => {
    const step = requests++;
    let finish = 'stop';
    let delta: object = { role: 'assistant', content: 'Loopback turn complete.' };
    try {
      assert.equal(request.method, 'POST');
      assert.equal(request.url, '/v1/chat/completions');
      assert.equal(request.headers.authorization, 'Bearer genu-local-no-auth');
      let text = '';
      for await (const chunk of request) text += chunk;
      const body = JSON.parse(text) as {
        model: string;
        tools: { type: string; function: { name: string; parameters: { properties?: { code?: { type: string } } } } }[];
        messages: { role: string; content?: unknown; tool_call_id?: string;
          tool_calls?: { id: string; function: { name: string } }[] }[];
      };
      assert.equal(body.model, 'model-a');
      const declarations = body.tools.map(call => {
        assert.equal(call.type, 'function');
        return call.function.name;
      }).sort();
      assert.deepEqual(declarations, offers, 'Unexpected model tool declarations');
      if (offers.includes('codemode')) {
        const script = body.tools.find(call => call.function.name === 'codemode');
        assert.equal(script?.function.parameters.properties?.code?.type, 'string');
      }
      const results = body.messages.filter(message => message.role === 'tool');
      const prior = calls.slice(0, step);
      assert.deepEqual(body.messages.flatMap(message => message.tool_calls ?? []).map(call => [call.function.name, call.id]),
        prior.map((call, i) => [call.name, 'call_' + i]));
      assert.deepEqual(results.map(result => result.tool_call_id), prior.map((_, i) => 'call_' + i));
      assert.ok(!JSON.stringify(body.messages.filter(message => message.role !== 'tool')).includes(readMarker));
      const expected = prior.at(-1)?.result;
      if (step > 0) {
        assert.ok(expected, 'Unexpected request after the last tool dispatch.');
        const content = results.at(-1)?.content;
        assert.ok(typeof content === 'string', 'Expected a text tool result');
        assert.match(content, expected);
      }
      const call = calls[step];
      if (call) {
        delta = { role: 'assistant', tool_calls: [{ index: 0, id: 'call_' + step, type: 'function',
          function: { name: call.name, arguments: JSON.stringify(call.args) } }] };
        finish = 'tool_calls';
      }
    } catch (error) {
      // Finish the turn so an assertion fails without a provider retry or timeout.
      modelFailure ??= error;
    }
    const event = (delta: object, finish_reason: string | null) => 'data: ' + JSON.stringify({ id: 'test-owned',
      object: 'chat.completion.chunk', created: 0, model: 'model-a', choices: [{ index: 0, delta, finish_reason }] }) + '\n\n';
    response.writeHead(200, { 'Content-Type': 'text/event-stream' });
    response.end(event(delta, null) + event({}, finish) + 'data: [DONE]\n\n');
  });
  t.after(async () => {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return { catalog: hostCatalog('http://127.0.0.1:' + address.port + '/v1'), check(count: number) {
    if (modelFailure) throw modelFailure;
    assert.equal(requests, count);
  } };
}

for (const kind of ['source', 'installed'] as const) {
  test('launch/codemode: ' + kind, { skip: process.platform === 'win32', timeout: 20000 }, async t => {
    const installed = await installedFixture(t);
    const launch = kind === 'source' ? installed.launchSource : installed.launch;
    for (const [name, setting, dotenv, enabled, calls] of [
      ['unset', undefined, undefined, true, [directRead, scriptRead]],
      ['0 overrides .env=1', '0', '1', false, [directRead]],
      ['1 overrides .env=0', '1', '0', true, []],
      ['empty', '', '1', false, []],
      ['other', 'true', undefined, false, []],
      ['caller .env=0', undefined, '0', kind === 'installed', []],
    ] as const) {
      await t.test(name, async st => {
        const workspace = await mkdtemp(join(installed.directory, 'workspace-'));
        const model = await launchModel(st, enabled ? scriptOffers : directOffers, calls);
        await writeFile(installed.catalog, JSON.stringify(model.catalog));
        await writeFile(join(workspace, 'sample.txt'), readMarker + '\n');
        if (dotenv !== undefined) await writeFile(join(workspace, '.env'), 'GENU_CODEMODE=' + dotenv + '\n');
        const host = launch(workspace, { TMPDIR: workspace, GENU_MODELS_FILE: installed.catalog,
          CHAT_DATA_DIR: join(workspace, 'state'), GENU_CODEMODE: setting });
        await host.see('you> ');
        host.send('What does sample.txt say?');
        await host.see('agent> Loopback turn complete.');
        await host.see('you> ', host.stdout.indexOf('agent> Loopback turn complete.'));
        await host.quit();
        assert.equal(host.stderr, '');
        model.check(calls.length + 1);
      });
    }

    await t.test('quit before any script or model request', async st => {
      const workspace = await mkdtemp(join(installed.directory, 'workspace-'));
      const model = await launchModel(st, scriptOffers);
      await writeFile(installed.catalog, JSON.stringify(model.catalog));
      const host = launch(workspace, { TMPDIR: workspace, GENU_MODELS_FILE: installed.catalog, CHAT_DATA_DIR: join(workspace, 'state') });
      await host.see('you> ');
      await host.quit();
      assert.equal(host.stderr, '');
      model.check(0);
    });

    await t.test('SIGINT exits during a synchronous script', async st => {
      const workspace = await mkdtemp(join(installed.directory, 'workspace-'));
      const model = await launchModel(st, scriptOffers, [{ name: 'codemode', args: { code: `
        const haystack = "a".repeat(4_000_000);
        const needle = "a".repeat(8_000) + "b";
        return haystack.indexOf({ toString() {
          void tools.read({ path: "sample.txt" });
          return needle;
        } });` } }]);
      await writeFile(installed.catalog, JSON.stringify(model.catalog));
      await writeFile(join(workspace, 'sample.txt'), readMarker + '\n');
      // The call is emitted inside indexOf's argument conversion, before its synchronous search.
      await writeFile(join(workspace, 'observe.mjs'), `import { writeSync } from 'node:fs';
import { CodemodeSandbox } from ${JSON.stringify(import.meta.resolve('@earendil-works/pi-codemode'))};
const { start, close } = CodemodeSandbox.prototype;
CodemodeSandbox.prototype.start = function (code, options) {
  const run = start.call(this, code, { ...options, onCall(call) {
    writeSync(1, 'indexOf entered\\n');
    options.onCall(call);
  } });
  void run.result.then(result => writeSync(1, 'Script result: ' + (result.ok ? 'ok' : result.error.kind) + '\\n'));
  return run;
};
CodemodeSandbox.prototype.close = async function () {
  await close.call(this);
  writeSync(1, 'Sandbox closed\\n');
};
`);
      const host = launch(workspace, { TMPDIR: workspace, GENU_MODELS_FILE: installed.catalog, CHAT_DATA_DIR: join(workspace, 'state'),
        GENU_CODEMODE: '1', BUN_OPTIONS: '--preload=./observe.mjs' });
      await host.see('you> ');
      host.send('Read sample.txt in a script.');
      await host.see('indexOf entered\n');
      assert.ok(host.child.kill('SIGINT'));
      const deadline = setTimeout(() => host.child.kill('SIGKILL'), 4000);
      try { assert.deepEqual(await host.closed, [0, null], host.stdout + '\n' + host.stderr); }
      finally { clearTimeout(deadline); }
      assert.equal(host.stderr, '');
      assert.match(host.stdout, /Script result: aborted\n[\s\S]*Sandbox closed\n/);
      model.check(1);
    });
  });

  test('launch/saved-filters: ' + kind, { skip: process.platform === 'win32', timeout: 20000 }, async t => {
    const installed = await installedFixture(t);
    const launch = kind === 'source' ? installed.launchSource : installed.launch;
    const { openNodeSqliteStorage } = await import('@earendil-works/pi-durable/storage/sqlite/node');
    const readTool = createReadTool();
    const filteredOffers = ['bash', 'codemode', 'edit', 'write'];
    for (const [name, choices, offers, calls] of [
      ['exact extensions', { extensions: [{ name: 'coding-tools' }] }, directOffers, [directRead]],
      ['remove extension', { extensions: { remove: [{ name: 'codemode' }] } }, directOffers, [directRead]],
      ['modelTools hides direct read only', { modelTools: { remove: [readTool] } }, filteredOffers, [scriptRead]],
      ['tools blocks both reads', { tools: { remove: [readTool] } }, filteredOffers,
        [{ ...scriptRead, result: /^Script failed\n[\s\S]*tools\.read does not exist\.[\s\S]*No tool calls were made\.$/ }]],
    ] as const) {
      await t.test(name, async st => {
        const workspace = await mkdtemp(join(installed.directory, 'workspace-'));
        const state = kind === 'source' ? join(workspace, 'state') : installed.stateDir(workspace);
        await mkdir(state, { recursive: true });
        const model = await launchModel(st, offers, calls);
        await writeFile(installed.catalog, JSON.stringify(model.catalog));
        await writeFile(join(workspace, 'sample.txt'), readMarker + '\n');
        const harness = await Harness.open(await openNodeSqliteStorage(join(state, 'state.sqlite')), fixture(), ctx);
        try { await harness.root(ctx, { agent: { ...choices, cwd: workspace, model: model.catalog.default } }); }
        finally { await harness.close(ctx); }
        const host = launch(workspace, { TMPDIR: workspace, GENU_MODELS_FILE: installed.catalog, CHAT_DATA_DIR: state });
        await host.see('you> ');
        host.send('What does sample.txt say?');
        await host.see('agent> Loopback turn complete.');
        await host.see('you> ', host.stdout.indexOf('agent> Loopback turn complete.'));
        await host.quit();
        assert.equal(host.stderr, '');
        model.check(calls.length + 1);
      });
    }

    await t.test('opt-out rejects an explicit unavailable tool before recovery', async st => {
      const workspace = await mkdtemp(join(installed.directory, 'workspace-'));
      const state = kind === 'source' ? join(workspace, 'state') : installed.stateDir(workspace);
      const file = join(state, 'state.sqlite');
      const model = await launchModel(st, directOffers);
      await writeFile(installed.catalog, JSON.stringify(model.catalog));
      await crashRecoveryFixture(state, workspace, installed.home, 'crash');
      async function readSaved(prepare = false) {
        const storage = await openNodeSqliteStorage(file);
        const harness = await Harness.open(storage, fixture(), ctx);
        try {
          if (prepare) {
            const root = await harness.root(ctx);
            const savedScriptTool = defineTool({ name: 'codemode', description: 'Saved script tool name', parameters: Type.Object({}),
              async execute() { throw new Error('The saved tool is not registered in this fixture.'); } });
            await root.configure({ model: model.catalog.default, tools: [readTool, savedScriptTool] }, ctx);
          }
          return { agent: await harness.snapshot(AgentDoc, rootId, ctx), work: await harness.inspect(ctx),
            entries: (await storage.scanEntries({ conversationId: rootId }, 32, undefined, ctx)).items };
        } finally { await harness.close(ctx); }
      }
      const before = await readSaved(true);
      assert.deepEqual(before.agent?.tools, ['read', 'codemode']);
      assert.ok(before.work.submissions.some(receipt => receipt.status === 'placed'));
      const host = launch(workspace, { TMPDIR: workspace, GENU_MODELS_FILE: installed.catalog, CHAT_DATA_DIR: state, GENU_CODEMODE: '0' });
      assert.deepEqual(await host.closed, [1, null], host.stdout + '\n' + host.stderr);
      assert.equal(host.stdout, '');
      assert.equal(host.stderr, kind === 'source'
        ? 'Conversation 1: a saved tool is not installed.\ngenu failed (1 operation/cleanup error). No input was automatically resubmitted.\n'
        : 'Genu could not finish the chat session. Run genu --help. No input was automatically resubmitted.\n');
      model.check(0);
      assert.deepEqual(await readSaved(), before, 'Validation must leave saved tool choices and pending work intact.');
    });
  });
}

test('launch/codemode: shell discovery does not open Host', { skip: process.platform === 'win32' }, async t => {
  const installed = await installedFixture(t);
  const workspace = await mkdtemp(join(installed.directory, 'workspace-'));
  const env = { GENU_MODELS_FILE: './missing-catalog.json', TMPDIR: workspace };
  const help = installed.launch(workspace, env, '--help');
  assert.deepEqual(await help.closed, [0, null], help.stderr);
  assert.match(help.stdout, /^Usage: genu\n/);
  const search = installed.launch(workspace, env, 'chats', 'missing reply');
  assert.deepEqual(await search.closed, [0, null], search.stderr);
  assert.match(search.stdout, /^No matching chats in this workspace\./);
  const picker = installed.picker(workspace, env);
  await picker.see('No matching chats.');
  picker.send('\x1b');
  await picker.see('No chat opened.');
  assert.equal(await picker.exited, 0);
  assert.equal(existsSync(installed.root), false);
});

test('host-cwd-alias: real bootstrap preserves canonical cwd and rejects a different directory', { timeout: 12000 }, async t => {
  const directory = await realpath(await mkdtemp(join(tmpdir(), 'genu-bootstrap-alias-')));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const physical = join(directory, 'physical'), alias = join(directory, 'alias');
  await mkdir(physical);
  await symlink(physical, alias, process.platform === 'win32' ? 'junction' : 'dir');
  const workspace = await copiedHost(t, alias);
  const result = await copiedLaunch(t, workspace, 'direct', { NO_COLOR: '1' });
  assert.equal(result.code, 0, result.stderr);
  const physicalWorkspace = join(physical, basename(workspace));
  const physicalStat = await stat(physicalWorkspace, { bigint: true });
  const aliasStat = await stat(join(alias, basename(workspace)), { bigint: true });
  assert.equal(aliasStat.dev, physicalStat.dev);
  assert.equal(aliasStat.ino, physicalStat.ino);
  assert.equal(workspace, physicalWorkspace);

  const wrongWorkspace = await copiedHost(t, physical);
  assert.notEqual((await stat(wrongWorkspace, { bigint: true })).ino, physicalStat.ino);
  await copyFile(join(workspace, 'tripwire.mjs'), join(wrongWorkspace, 'tripwire.mjs'));
  await rm(join(workspace, 'runtime.jsonl'));
  await assert.rejects(copiedLaunch(t, workspace, 'direct', { NO_COLOR: '1' }, wrongWorkspace), (error: unknown) => {
    assert.ok(error instanceof assert.AssertionError);
    assert.equal(error.operator, 'strictEqual');
    assert.equal(error.actual, wrongWorkspace);
    assert.equal(error.expected, workspace);
    return true;
  });
});
