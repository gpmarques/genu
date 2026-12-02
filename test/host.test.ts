import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough, Writable } from 'node:stream';
import { mkdtemp, rm, mkdir, cp, copyFile, writeFile, symlink, readFile, realpath, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, delimiter, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, fork } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { BACKGROUND_CONTEXT as ctx } from '@earendil-works/chord/context';
import { ROOT_CONVERSATION_ID as rootId } from '@earendil-works/pi-durable';
import { InMemoryCredentialStore } from '@earendil-works/pi-ai';
import { fixture, hostCatalog, until, isRecordedEvent, type RecordedEvent } from './fixtures/provider.ts';
import { openApplication } from '../src/application.ts';
import { runTerminal } from '../src/terminal.ts';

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

for (const [mode, description] of [
  ['off', 'reads directly by default'], ['on', 'reads through a script when enabled'], ['cancel', 'exits on SIGINT during a synchronous built-in'],
] as const) {
  test(`host-codemode: CLI ${description}`, { timeout: 15000 }, async () => {
    const workspace = await mkdtemp(join(tmpdir(), `genu-codemode-${mode}-`));
    const state = join(workspace, 'state');
    const marker = `sample-marker-${mode}-4917`;
    const tool = mode === 'off' ? 'read' : 'codemode';
    const callId = `call_${tool}`;
    const args = mode === 'off' ? { path: 'sample.txt' } : { code: mode === 'cancel' ? `
      const haystack = "a".repeat(4_000_000);
      const needle = "a".repeat(8_000) + "b";
      return haystack.indexOf({ toString() {
        void tools.read({ path: "sample.txt" });
        return needle;
      } });` : `
      if (typeof models !== "undefined") throw new Error("models must be absent");
      return "nested read: " + await tools.read({ path: "sample.txt" });` };
    let requests = 0;
    let modelFailure: unknown;
    const server = createServer(async (request, response) => {
      let finish = 'stop';
      let delta: object;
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
        ++requests;
        assert.deepEqual(declarations, mode === 'off' ? ['bash', 'edit', 'read', 'write'] : ['bash', 'codemode', 'edit', 'read', 'write'],
          `Codemode ${mode}: unexpected model tool declarations`);
        if (mode !== 'off') {
          const script = body.tools.find(call => call.function.name === 'codemode');
          assert.equal(script?.function.parameters.properties?.code?.type, 'string');
        }
        const results = body.messages.filter(message => message.role === 'tool');
        const calls = body.messages.flatMap(message => message.tool_calls ?? []);
        if (requests === 1) {
          assert.equal(text.includes(marker), false);
          assert.deepEqual(results, []);
          assert.deepEqual(calls, []);
          const chunk = { role: 'assistant', tool_calls: [{ index: 0, id: callId, type: 'function',
            function: { name: tool, arguments: JSON.stringify(args) } }] };
          assert.equal(JSON.stringify(chunk).includes(marker), false);
          delta = chunk;
          finish = 'tool_calls';
        } else {
          assert.notEqual(mode, 'cancel', 'Unexpected provider request after the script dispatch.');
          assert.equal(requests, 2);
          assert.deepEqual(calls.map(call => [call.function.name, call.id]), [[tool, callId]]);
          assert.deepEqual(results.map(result => result.tool_call_id), [callId]);
          assert.equal(JSON.stringify(body.messages.filter(message => message.role !== 'tool')).includes(marker), false);
          const content = results[0].content;
          assert.equal(typeof content, 'string');
          const read = (content as string).match(mode === 'on'
            ? /^Script completed\n[\s\S]*?\nnested read: (\S+)\s*$/
            : /^(\S+)\s*$/);
          assert.equal(read?.[1], marker, `${tool} result: ${content}`);
          delta = { role: 'assistant', content: `File says ${read![1]}` };
        }
      } catch (error) {
        modelFailure ??= error;
        // Finish the turn so a declaration assertion fails without a provider error or timeout.
        delta = { role: 'assistant', content: 'Scripted adapter assertion failed.' };
      }
      const event = (delta: object, finish_reason: string | null) => `data: ${JSON.stringify({ id: 'test-owned',
        object: 'chat.completion.chunk', created: 0, model: 'model-a', choices: [{ index: 0, delta, finish_reason }] })}\n\n`;
      response.writeHead(200, { 'Content-Type': 'text/event-stream' });
      response.end(event(delta, null) + event({}, finish) + 'data: [DONE]\n\n');
    });

    try {
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      const address = server.address();
      assert.ok(address && typeof address === 'object');
      await writeFile(join(workspace, 'models.json'), JSON.stringify(hostCatalog(`http://127.0.0.1:${address.port}/v1`)));
      await writeFile(join(workspace, 'sample.txt'), `${marker}\n`);
      if (mode !== 'off') await writeFile(join(workspace, '.env'), 'GENU_CODEMODE=1\n');
      const flags = ['--no-env-file', '--no-install'];
      if (mode === 'cancel') {
        const preload = join(workspace, 'observe.mjs');
        // The call is emitted inside indexOf's argument conversion, before its synchronous search.
        await writeFile(preload, `import { writeSync } from 'node:fs';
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
        flags.push(`--preload=${preload}`);
      }
      const child = spawn(process.execPath, [...flags, fileURLToPath(new URL('../src/chat.ts', import.meta.url))], {
        cwd: workspace, env: { HOME: workspace, TMPDIR: workspace, GENU_MODELS_FILE: './models.json', CHAT_DATA_DIR: state, NO_COLOR: '1' },
      });
      let stdout = '', stderr = '';
      child.stdout.on('data', chunk => { stdout += chunk; });
      child.stderr.on('data', chunk => { stderr += chunk; });
      const closed = once(child, 'close');
      try {
        child.stdin.write('What does sample.txt say?\n');
        const ready = mode === 'cancel' ? () => stdout.includes('indexOf entered\n') : () => stdout.split('you>').length >= 3;
        await until(() => ready() || child.exitCode !== null || child.signalCode !== null, 8000);
        assert.ok(ready(), `Codemode ${mode} did not reach ${mode === 'cancel' ? 'indexOf' : 'the next prompt'}: ${stdout}\n${stderr}`);
        assert.equal(child.exitCode, null);
        assert.equal(child.signalCode, null);
        const stop = mode === 'cancel' ? 'SIGINT' : '/quit';
        if (mode === 'cancel') assert.ok(child.kill('SIGINT'));
        else child.stdin.write('/quit\n');
        let expired = false;
        const deadline = setTimeout(() => { expired = true; child.kill('SIGKILL'); }, 4000);
        try {
          const status = await closed;
          assert.equal(expired, false, `Codemode ${mode} needed a deadline kill after ${stop} (status ${JSON.stringify(status)}): ${stdout}\n${stderr}`);
          assert.deepEqual(status, [0, null], `Codemode ${mode} did not exit cleanly after ${stop}: ${stdout}\n${stderr}`);
        } finally { clearTimeout(deadline); }
        assert.equal(stderr, '');
        if (modelFailure) throw modelFailure;
        if (mode === 'cancel') {
          assert.match(stdout, /Script result: aborted\n[\s\S]*Sandbox closed\n/);
          assert.equal(requests, 1);
        } else {
          assert.equal(requests, 2);
          assert.ok(stdout.includes(`agent> File says ${marker}`), stdout);
          assert.ok(existsSync(join(state, 'state.sqlite')));
        }
      } finally {
        if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
        await closed;
      }
    } finally {
      server.closeAllConnections();
      await new Promise<void>(resolve => server.close(() => resolve()));
      await rm(workspace, { recursive: true, force: true });
    }
  });
}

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
