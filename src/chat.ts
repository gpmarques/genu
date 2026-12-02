import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';
import type { Context } from '@earendil-works/chord';
import type { CodemodeSandbox } from '@earendil-works/pi-codemode';
import type { AgentChange, Storage } from '@earendil-works/pi-durable';
import type { Model, Models } from '@earendil-works/pi-ai';
import type { Application } from './application.ts';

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
export async function loadHostModels(launchCwd: string, environment: NodeJS.ProcessEnv): Promise<{ models: Models; agent: AgentChange }> {
  try {
    const path = environment.GENU_MODELS_FILE;
    if (path !== undefined && !path.trim()) invalid('GENU_MODELS_FILE');
    let text: string;
    try { text = await readFile(resolve(launchCwd, path ?? '.genu/models.json'), 'utf8'); }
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

async function main() {
  let context: Context | undefined;
  let storage: Storage | undefined;
  let sandbox: CodemodeSandbox | undefined;
  let transferred = false;
  let application: Application | undefined;
  let applicationDiagnostic: ((error: unknown) => string | undefined) | undefined;
  const errors: unknown[] = [];
  try {
    if (process.versions.bun !== '1.4.4') {
      process.stderr.write('genu requires Bun 1.4.4.\n');
      process.exitCode = 1;
    } else {
      try { process.loadEnvFile('.env'); }
      catch (error) {
        if (!(error !== null && typeof error === 'object' && 'code' in error && error.code === 'ENOENT')) throw error;
      }
      // Value imports must follow settings loading, including import-time terminal configuration.
      const { BACKGROUND_CONTEXT, withCancel } = await import('@earendil-works/chord/context');
      const { models, agent } = await loadHostModels(process.cwd(), process.env);
      const { createRegistry } = await import('@earendil-works/pi-durable');
      const { CodingTools } = await import('@earendil-works/pi-durable/tools');
      const { openNodeSqliteStorage } = await import('@earendil-works/pi-durable/storage/sqlite/node');
      const applicationModule = await import('./application.ts');
      const { openApplication } = applicationModule;
      applicationDiagnostic = applicationModule.applicationDiagnostic;
      const { runTerminal } = await import('./terminal.ts');
      context = BACKGROUND_CONTEXT;
      const registry = createRegistry();
      registry.install(CodingTools);
      if (process.env.GENU_CODEMODE === '1') {
        const { CodemodeSandbox } = await import('@earendil-works/pi-codemode');
        const { createCodemodeExtension } = await import('@earendil-works/pi-durable/codemode');
        sandbox = new CodemodeSandbox({ memoryLimitBytes: 256 * 1024 * 1024 });
        registry.install(createCodemodeExtension({ sandbox, models: false }));
      }
      const project = fileURLToPath(new URL('..', import.meta.url));
      const stateDir = resolve(process.env.CHAT_DATA_DIR || join(project, '.genu'));
      await mkdir(stateDir, { recursive: true });
      // Operating precondition: only one running genu instance uses this store. No cross-process guard.
      storage = await openNodeSqliteStorage(join(stateDir, 'state.sqlite'));
      transferred = true;
      application = await openApplication({ models, registry, storage, agent }, context);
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
      try { await runTerminal(owned, { input: process.stdin, output: process.stdout }, terminal.context, startClose); }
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
  }
  if (errors.length) {
    for (const error of errors) {
      const message = error instanceof ConfigurationFailure ? error.message : applicationDiagnostic?.(error);
      if (message) process.stderr.write(`${message}\n`);
    }
    // Native/provider error messages can contain request credentials. Do not print them.
    process.stderr.write(`genu failed (${errors.length} operation/cleanup error${errors.length === 1 ? '' : 's'}). No input was automatically resubmitted.\n`);
    process.exitCode = 1;
  }
  // Give pending writes time before cutting off a QuickJS worker that outlives sandbox.close() on Bun 1.4.4.
  if (sandbox) setTimeout(() => process.exit(process.exitCode ?? 0), 500).unref();
}
if (import.meta.main) await main();
