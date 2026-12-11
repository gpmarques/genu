import { lstatSync } from 'node:fs';
import { mkdir, readFile, realpath, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, join } from 'node:path';
import { checkStore, existingStateRoot, stateRoot, UnsafeStore, workspaceKey } from './workspaces.ts';
import { SAVED_CHAT_UNAVAILABLE } from './conversations.ts';
import type { ResumeChoice } from './picker.ts';
import type { Context } from '@earendil-works/chord';
import type { CodemodeSandbox } from '@earendil-works/pi-codemode';
import type { AgentChange, Storage } from '@earendil-works/pi-durable';
import type { Model, Models } from '@earendil-works/pi-ai';
import type { Application, StartupWarningKey } from './application.ts';
import type { StartupWarningOutput } from './terminal.ts';

type BuiltinProvider = 'openai' | 'anthropic' | 'openrouter';
type ProviderBinding = { id: string; apiKeyEnv: string | null; baseUrlEnv?: string };
type LocalDescriptor = Pick<Model<'openai-completions'>,
  'id' | 'name' | 'provider' | 'api' | 'baseUrl' | 'input' |
  'reasoning' | 'contextWindow' | 'maxTokens' | 'cost'>;
type ModelsFile = {
  default: { provider: string; modelId: string };
  builtinProviders: BuiltinProvider[];
  providers: ProviderBinding[];
  models: LocalDescriptor[];
};
type ConfigurationErrorCode = 'ModelsFileUnavailable' | 'ModelsFileInvalid' |
  'ModelsDefaultUnavailable' | 'ModelsCredentialUnavailable' | 'ModelsEndpointInvalid';
class ConfigurationFailure extends Error {
  constructor(readonly code: ConfigurationErrorCode, location: string, cause?: unknown) {
    super(`${code} at ${location}.`, { cause });
  }
}
function invalid(location: string): never { throw new ConfigurationFailure('ModelsFileInvalid', location); }
function object(value: unknown, keys: readonly string[], location: string,
  required: readonly string[] = keys): asserts value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(key => !keys.includes(key)) || required.some(key => !Object.hasOwn(value, key))) invalid(location);
}
function identifier(value: unknown, location: string): string {
  if (typeof value !== 'string' || !value || value.trim() !== value || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value)) invalid(location);
  return value;
}
function environmentName(value: unknown, location: string): string {
  if (typeof value !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(value)) invalid(location);
  return value;
}
function endpoint(value: unknown, location: string): string {
  try {
    if (typeof value !== 'string' || !/^https?:\/\//.test(value) || /[\s\p{Cc}\p{Cf}?#]/u.test(value)) throw new Error();
    const url = new URL(value);
    if (!url.hostname || url.username || url.password) throw new Error();
    return value.replace(/\/+$/, '');
  } catch (cause) { throw new ConfigurationFailure('ModelsEndpointInvalid', location, cause); }
}
function positiveInteger(value: unknown, location: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) invalid(location);
  return value;
}
function cost(value: unknown, location: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) invalid(location);
  return value;
}
function parseModelsFile(value: unknown): ModelsFile {
  object(value, ['default', 'builtinProviders', 'providers', 'models'], 'catalog', ['default', 'providers', 'models']);
  object(value.default, ['provider', 'modelId'], 'default');
  const defaultModel = { provider: identifier(value.default.provider, 'default.provider'),
    modelId: identifier(value.default.modelId, 'default.modelId') };
  const builtinProviders: BuiltinProvider[] = [];
  if (value.builtinProviders !== undefined) {
    if (!Array.isArray(value.builtinProviders)) invalid('builtinProviders');
    for (const id of value.builtinProviders) {
      if (id !== 'openai' && id !== 'anthropic' && id !== 'openrouter') invalid('builtinProviders');
      if (builtinProviders.includes(id)) invalid('builtinProviders');
      builtinProviders.push(id);
    }
  }
  if (!Array.isArray(value.providers) || !Array.isArray(value.models)) invalid('catalog');
  const providerIds = new Set<string>(builtinProviders);
  const providers = value.providers.map((binding: unknown, index: number): ProviderBinding => {
    const location = `providers[${index}]`;
    object(binding, ['id', 'apiKeyEnv', 'baseUrlEnv'], location, ['id', 'apiKeyEnv']);
    const id = identifier(binding.id, `${location}.id`);
    if (providerIds.has(id)) invalid(location);
    providerIds.add(id);
    const apiKeyEnv = binding.apiKeyEnv === null ? null : environmentName(binding.apiKeyEnv, `${location}.apiKeyEnv`);
    const baseUrlEnv = binding.baseUrlEnv === undefined ? undefined : environmentName(binding.baseUrlEnv, `${location}.baseUrlEnv`);
    return { id, apiKeyEnv, ...(baseUrlEnv === undefined ? {} : { baseUrlEnv }) };
  });
  const pairs = new Set<string>();
  const models = value.models.map((model: unknown, index: number): LocalDescriptor => {
    const location = `models[${index}]`;
    object(model, ['id', 'name', 'provider', 'api', 'baseUrl', 'input', 'reasoning', 'contextWindow', 'maxTokens', 'cost'], location);
    const id = identifier(model.id, `${location}.id`), provider = identifier(model.provider, `${location}.provider`);
    const pair = JSON.stringify([provider, id]);
    if (pairs.has(pair) || !providers.some(binding => binding.id === provider)) invalid(location);
    pairs.add(pair);
    if (model.api !== 'openai-completions' || typeof model.reasoning !== 'boolean' ||
        !Array.isArray(model.input) || !model.input.length) invalid(location);
    const input: ('text' | 'image')[] = [];
    for (const capability of model.input) {
      if ((capability !== 'text' && capability !== 'image') || input.includes(capability)) invalid(`${location}.input`);
      input.push(capability);
    }
    const contextWindow = positiveInteger(model.contextWindow, `${location}.contextWindow`);
    const maxTokens = positiveInteger(model.maxTokens, `${location}.maxTokens`);
    if (maxTokens > contextWindow) invalid(`${location}.maxTokens`);
    object(model.cost, ['input', 'output', 'cacheRead', 'cacheWrite'], `${location}.cost`);
    return { id, provider, name: identifier(model.name, `${location}.name`), api: 'openai-completions',
      baseUrl: endpoint(model.baseUrl, `${location}.baseUrl`), input, reasoning: model.reasoning, contextWindow, maxTokens,
      cost: { input: cost(model.cost.input, `${location}.cost.input`), output: cost(model.cost.output, `${location}.cost.output`),
        cacheRead: cost(model.cost.cacheRead, `${location}.cost.cacheRead`), cacheWrite: cost(model.cost.cacheWrite, `${location}.cost.cacheWrite`) } };
  });
  if (providers.some(binding => !models.some(model => model.provider === binding.id))) invalid('providers');
  return { default: defaultModel, builtinProviders, providers, models };
}

/** Loads only explicit application configuration. Importing this Module starts no Host resources. */
export async function loadHostModels(launchCwd: string, environment: NodeJS.ProcessEnv,
  defaultCatalog = '.genu/models.json'): Promise<{ models: Models; agent: AgentChange }> {
  try {
    const path = environment.GENU_MODELS_FILE;
    if (path !== undefined && !path.trim()) invalid('GENU_MODELS_FILE');
    let text: string;
    try { text = await readFile(resolve(launchCwd, path ?? defaultCatalog), 'utf8'); }
    catch (cause) { throw new ConfigurationFailure('ModelsFileUnavailable', 'GENU_MODELS_FILE', cause); }
    let value: unknown;
    try { value = JSON.parse(text); }
    catch (cause) { throw new ConfigurationFailure('ModelsFileInvalid', 'catalog', cause); }
    const catalog = parseModelsFile(value);
    function credential(name: string, location: string) {
      const key = environment[name];
      if (!key?.trim() || /[\r\n]/.test(key)) throw new ConfigurationFailure('ModelsCredentialUnavailable', location);
      return key;
    }
    const keys = new Map<string, string>();
    for (const id of catalog.builtinProviders) {
      const name = `${id.toUpperCase()}_API_KEY`;
      keys.set(name, credential(name, 'builtinProviders'));
    }
    const { createModels, createProvider, InMemoryCredentialStore } = await import('@earendil-works/pi-ai');
    const { openAICompletionsApi } = await import('@earendil-works/pi-ai/api/openai-completions.lazy');
    const models = createModels({ credentials: new InMemoryCredentialStore(), authContext: {
      env: async name => keys.get(name), fileExists: async () => false,
    } });
    for (const [index, binding] of catalog.providers.entries()) {
      const key = binding.apiKeyEnv === null ? 'genu-local-no-auth' : credential(binding.apiKeyEnv, `providers[${index}].apiKeyEnv`);
      const override = binding.baseUrlEnv === undefined ? undefined : environment[binding.baseUrlEnv];
      const baseUrl = override === undefined ? undefined : endpoint(override, `providers[${index}].baseUrlEnv`);
      models.setProvider(createProvider({ id: binding.id,
        models: catalog.models.filter(model => model.provider === binding.id).map(model => ({ ...model, baseUrl: baseUrl ?? model.baseUrl })),
        auth: { apiKey: { name: 'Configured provider', resolve: async () => ({ auth: { apiKey: key } }) } },
        api: openAICompletionsApi(),
      }));
    }
    for (const id of catalog.builtinProviders) {
      if (id === 'openai') models.setProvider((await import('@earendil-works/pi-ai/providers/openai')).openaiProvider());
      else if (id === 'anthropic') models.setProvider((await import('@earendil-works/pi-ai/providers/anthropic')).anthropicProvider());
      else models.setProvider((await import('@earendil-works/pi-ai/providers/openrouter')).openrouterProvider());
    }
    if (!models.getModel(catalog.default.provider, catalog.default.modelId)) {
      throw new ConfigurationFailure('ModelsDefaultUnavailable', 'default');
    }
    return { models, agent: { model: catalog.default, cwd: launchCwd } };
  } catch (cause) {
    if (cause instanceof ConfigurationFailure) throw cause;
    throw new ConfigurationFailure('ModelsFileInvalid', 'catalog', cause);
  }
}

class InstalledFailure extends Error {}
const setupMessage = 'Genu did not open a chat. Model setup is missing or invalid. Run genu --help for model setup.';
function codeOf(error: unknown) {
  return error && typeof error === 'object' && 'code' in error ? error.code : undefined;
}
async function claimStore(file: string, existing = false): Promise<() => void> {
  const { DatabaseSync } = await import('node:sqlite');
  if (existing) requirePickedStore(file);
  else checkStore(file);
  const owner = new DatabaseSync(`${file}.owner.sqlite`, { timeout: 0 });
  try { owner.exec('BEGIN IMMEDIATE'); }
  catch (error) {
    owner.close();
    if (error && typeof error === 'object' && 'errcode' in error && typeof error.errcode === 'number' &&
        [5, 6].includes(error.errcode & 0xff)) { // SQLite BUSY or LOCKED, including extended codes.
      throw new InstalledFailure('This workspace has a chat open in another terminal. Use that window, or type /quit there and try again.');
    }
    throw error;
  }
  return () => owner.close(); // Closing rolls back the empty reservation, including after a process kill.
}

async function validatePickedFolder(folder: string) {
  try { if (await realpath(folder) === folder && (await stat(folder)).isDirectory()) return; }
  catch { /* A missing or inaccessible folder is not a usable workspace. */ }
  throw new InstalledFailure('Genu cannot open the saved workspace folder. Restore it, or run genu --resume to choose another chat.');
}

function requirePickedStore(file: string) {
  if (!lstatSync(dirname(file), { throwIfNoEntry: false }) || !checkStore(file)) {
    throw new InstalledFailure(SAVED_CHAT_UNAVAILABLE);
  }
}

export async function runHost(installation?: { home: string; choice?: ResumeChoice }): Promise<number> {
  let context: Context | undefined;
  let storage: Storage | undefined;
  let sandbox: CodemodeSandbox | undefined;
  let transferred = false;
  let application: Application | undefined;
  let applicationDiagnostic: ((error: unknown, installed?: boolean) => string | undefined) | undefined;
  let release: (() => void) | undefined;
  const errors: unknown[] = [];
  let terminalModule: typeof import('./terminal.ts') | undefined;
  let confirmed: StartupWarningKey | undefined;
  let opening: 'pending' | 'failed' | 'discarded' = 'pending';
  const startupWarning: StartupWarningOutput = {
    handedOff(key) {
      if (confirmed?.conversationId === key.conversationId && confirmed.firstInput === key.firstInput) confirmed = undefined;
    },
    endOpening(outcome) {
      opening = outcome;
      if (outcome === 'discarded') confirmed = undefined;
    },
  };
  function writeStartupDiagnostic(message: string) {
    const prefix = opening === 'failed' && confirmed && terminalModule ? `${terminalModule.STARTUP_INTERRUPTION_WARNING}\n` : '';
    confirmed = undefined;
    process.stderr.write(`${prefix}${message}\n`);
  }
  try {
    if (process.versions.bun !== '1.4.4') {
      process.stderr.write('genu requires Bun 1.4.4.\n');
      return 1;
    } else {
      if (!installation) {
        try { process.loadEnvFile('.env'); }
        catch (error) { if (codeOf(error) !== 'ENOENT') throw error; }
      }
      const choice = installation?.choice;
      let picked: { root: string; file: string } | undefined;
      if (choice && installation) {
        await validatePickedFolder(choice.folder);
        const root = existingStateRoot(installation.home);
        if (root === undefined) throw new InstalledFailure(SAVED_CHAT_UNAVAILABLE);
        const file = join(root, workspaceKey(choice.folder), 'state.sqlite');
        requirePickedStore(file);
        picked = { root, file };
      }
      const launchCwd = process.cwd();
      const installed = installation && { folder: choice?.folder ?? await realpath(launchCwd), id: choice?.id };
      const defaultCatalog = installation && resolve(installation.home, '.config/genu/models.json');
      // Value imports must follow settings loading, including import-time terminal configuration.
      const { models, agent } = await loadHostModels(launchCwd, process.env, defaultCatalog);
      const { BACKGROUND_CONTEXT, withCancel } = await import('@earendil-works/chord/context');
      const { createRegistry } = await import('@earendil-works/pi-durable');
      const { CodingTools } = await import('@earendil-works/pi-durable/tools');
      const { openNodeSqliteStorage } = await import('@earendil-works/pi-durable/storage/sqlite/node');
      const applicationModule = await import('./application.ts');
      const { openApplication } = applicationModule;
      applicationDiagnostic = applicationModule.applicationDiagnostic;
      terminalModule = await import('./terminal.ts');
      context = BACKGROUND_CONTEXT;
      const registry = createRegistry();
      registry.install(CodingTools);
      if ((process.env.GENU_CODEMODE ?? '1') === '1') {
        const { CodemodeSandbox } = await import('@earendil-works/pi-codemode');
        const { createCodemodeExtension } = await import('@earendil-works/pi-durable/codemode');
        sandbox = new CodemodeSandbox({ memoryLimitBytes: 256 * 1024 * 1024 });
        registry.install(createCodemodeExtension({ sandbox, models: false }));
      }
      let file: string;
      if (picked && choice && installation) {
        file = picked.file;
        release = await claimStore(file, true);
        await validatePickedFolder(choice.folder);
        const currentRoot = existingStateRoot(installation.home);
        if (currentRoot === undefined) throw new InstalledFailure(SAVED_CHAT_UNAVAILABLE);
        if (currentRoot !== picked.root) throw new UnsafeStore();
        requirePickedStore(file);
      } else if (installation && installed) {
        const path = stateRoot(installation.home);
        await mkdir(path, { recursive: true });
        const root = await realpath(path);
        const directory = join(root, workspaceKey(installed.folder));
        try { await mkdir(directory); }
        catch (error) { if (codeOf(error) !== 'EEXIST') throw error; }
        file = join(directory, 'state.sqlite');
        release = await claimStore(file);
        if (await realpath(root) !== root || await realpath(launchCwd) !== installed.folder ||
            !(await stat(installed.folder)).isDirectory()) throw new UnsafeStore();
        checkStore(file);
      } else {
        const project = fileURLToPath(new URL('..', import.meta.url));
        const stateDir = resolve(process.env.CHAT_DATA_DIR || join(project, '.genu'));
        await mkdir(stateDir, { recursive: true });
        // The source entry keeps its existing single-owner operating precondition.
        file = join(stateDir, 'state.sqlite');
      }
      storage = await openNodeSqliteStorage(file);
      transferred = true;
      try {
        application = await openApplication({ models, registry, storage, agent, installed,
          onStartupInterruption(key) { if (opening === 'pending') confirmed = key; },
        }, context);
      } catch (error) {
        startupWarning.endOpening('failed');
        throw error;
      }
      const terminal = withCancel(context);
      const owned = application;
      let stopping: Promise<void> | undefined;
      function startClose() {
        stopping ??= owned.close(BACKGROUND_CONTEXT);
        void stopping.catch(() => {});
      }
      void owned.failure.then(error => {
        errors.push(error);
        terminal.cancel();
        startClose();
      });
      try { await terminalModule.runTerminal(owned, { input: process.stdin, output: process.stdout }, terminal.context, startClose,
        installed ? launchCwd : undefined, startupWarning); }
      finally {
        terminal.cancel();
        startClose();
      }
    }
  } catch (error) { errors.push(error); }
  finally {
    try {
      if (application && context) await application.close(context);
      else if (storage && !transferred && context) await storage.close(context);
    } catch (error) { errors.push(error); }
    try { await sandbox?.close(); }
    catch (error) { errors.push(error); }
    try { release?.(); }
    catch (error) { errors.push(error); }
  }
  if (errors.length) {
    if (installation) {
      const error = errors[0];
      // The catalog loader wraps import failures to preserve the source command's diagnostics.
      const code = codeOf(error instanceof ConfigurationFailure ? error.cause : error);
      const missingDependency = !storage && (code === 'ERR_MODULE_NOT_FOUND' || code === 'MODULE_NOT_FOUND');
      const message = missingDependency ? 'Genu could not find its installed files. Repeat the install steps in the Genu README.' :
        error instanceof ConfigurationFailure ? setupMessage : error instanceof InstalledFailure || error instanceof UnsafeStore ? error.message :
        applicationDiagnostic?.(error, true) ?? 'Genu could not finish the chat session. Run genu --help. No input was automatically resubmitted.';
      writeStartupDiagnostic(message);
    } else {
      for (const error of errors) {
        const message = error instanceof ConfigurationFailure ? error.message : applicationDiagnostic?.(error);
        if (message) writeStartupDiagnostic(message);
      }
      // Native/provider error messages can contain request credentials. Do not print them.
      writeStartupDiagnostic(`genu failed (${errors.length} operation/cleanup error${errors.length === 1 ? '' : 's'}). No input was automatically resubmitted.`);
    }
  }
  const status = errors.length ? 1 : 0;
  // Give pending writes time before cutting off a QuickJS worker that outlives sandbox.close() on Bun 1.4.4.
  if (sandbox) setTimeout(() => process.exit(status), 500).unref();
  return status;
}
if (import.meta.main) process.exitCode = await runHost();
