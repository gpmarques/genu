import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';
import type { Context } from '@earendil-works/chord';
import type { Storage } from '@earendil-works/pi-durable';
import type { Application } from './application.ts';

let context: Context | undefined;
let storage: Storage | undefined;
let transferred = false;
let application: Application | undefined;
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
    const { BACKGROUND_CONTEXT } = await import('@earendil-works/chord/context');
    const { createModels, createProvider } = await import('@earendil-works/pi-ai');
    const { openAICompletionsApi } = await import('@earendil-works/pi-ai/api/openai-completions.lazy');
    const { createRegistry } = await import('@earendil-works/pi-durable');
    const { CodingTools } = await import('@earendil-works/pi-durable/tools');
    const { openNodeSqliteStorage } = await import('@earendil-works/pi-durable/storage/sqlite/node');
    const { openApplication } = await import('./application.ts');
    const { runTerminal } = await import('./terminal.ts');
    context = BACKGROUND_CONTEXT;
    const baseUrl = (process.env.LLAMA_BASE_URL || 'http://127.0.0.1:8080/v1').replace(/\/+$/, '');
    const effectiveKey = process.env.LLAMA_API_KEY || 'genu-local-no-auth';
    const models = createModels();
    models.setProvider(createProvider({
      id: 'llama', baseUrl,
      auth: { apiKey: { name: 'Local llama server', resolve: async () => ({ auth: { apiKey: effectiveKey } }) } },
      models: [{
        id: 'qwen3.5-0.8b-bf16', name: 'Local Qwen', provider: 'llama', api: 'openai-completions',
        baseUrl, input: ['text'], reasoning: false, contextWindow: 16384, maxTokens: 2048,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      }],
      api: openAICompletionsApi(),
    }));
    const registry = createRegistry();
    registry.install(CodingTools);
    const project = fileURLToPath(new URL('..', import.meta.url));
    const stateDir = resolve(process.env.CHAT_DATA_DIR || join(project, '.genu'));
    await mkdir(stateDir, { recursive: true });
    // Operating precondition: only one running genu instance uses this store. No cross-process guard.
    storage = await openNodeSqliteStorage(join(stateDir, 'state.sqlite'));
    transferred = true;
    application = await openApplication({ models, registry, storage, agent: {
      model: { provider: 'llama', modelId: 'qwen3.5-0.8b-bf16' }, cwd: process.cwd(),
    } }, context);
    await runTerminal(application, { input: process.stdin, output: process.stdout }, context);
  }
} catch (error) { errors.push(error); }
finally {
  try {
    if (application && context) await application.close(context);
    else if (storage && !transferred && context) await storage.close(context);
  } catch (error) { errors.push(error); }
}
if (errors.length) {
  // Native/provider error messages can contain request credentials. Do not print them.
  process.stderr.write(`genu failed (${errors.length} operation/cleanup error${errors.length === 1 ? '' : 's'}). No input was automatically resubmitted.\n`);
  process.exitCode = 1;
}
