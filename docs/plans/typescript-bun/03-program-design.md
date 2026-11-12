# Program Design: TypeScript + Bun migration

Gate 3: author and parent self-review **PASS for design readiness** under delegated authority. Parent checked the full proposal, compiler/declaration decision evidence and coverage of the reviewed Architecture. This is not an implementation or acceptance result. [Product](01-product.md) and the reviewed [Architecture](02-architecture.md) govern this proposal. Keep exactly three production Modules and the existing native Harness owner.

## Files and caller coverage

| Existing path → planned path | Bounded change |
| --- | --- |
| `src/chat.mjs` → `src/chat.ts` | Native types, Bun prerequisite, optional environment loading before dynamic imports, same composition and sanitized shutdown. |
| `src/application.mjs` → `src/application.ts` | Replace JSDoc with the existing Interface's types; keep native projection, recovery, admission, cancellation, drain and cleanup logic. |
| `src/terminal.mjs` → `src/terminal.ts` | Type the Client, stream forwarding and display state without changing output ownership or cancellation. |
| `test/application.test.mjs` → `test/application.test.ts` | Type all existing cases/mocks; update imports and the reopen URL at current line 275. Preserve all 27 cases. |
| `test/terminal.test.mjs` → `test/terminal.test.ts` | Preserve all 19 cases; update ordinary imports, both embedded `-e` programs at lines 134/217, their six imports, and both foreground launch sites at lines 473/483. Add bounded migration checks here. |
| `test/acceptance.test.mjs` → `test/acceptance.test.ts` | Runtime/env bootstrap before imports or fetch; replace the Node prerequisite, npm P1 launcher and fixture URL. Keep P1–P6 behavior and deadlines. |
| `test/fixtures/provider.mjs` → `test/fixtures/provider.ts` | Type native streams/messages, fixture controls and shared trace assertions. No HTTP provider or new fixture framework. |
| `test/fixtures/reopen.mjs` → `test/fixtures/reopen.ts` | Update its three local imports, type modes/IPC/hooks and retain actual native SQLite and existing fixture behavior. |

Update `package.json` scripts/metadata and add only the exact development dependencies below. Add `tsconfig.json`, root `bunfig.toml`, and manager-generated `bun.lock`. Remove `.nvmrc` and, only after verified lock migration, `package-lock.json`. No `.mjs` compatibility stubs remain.

Update `README.md`: selected Bun runtime, install/check/test/chat/direct commands, optional settings and startup order, `.ts` file map, manual command flags, runtime-policy replacement and still-unfinished real acceptance. `CONTEXT.md` stays unchanged: User, Client, Conversation and Recovery retain their meanings. `.gitignore` already excludes dependencies, settings, state and evidence; no new ignore rule is needed.

Planning files: this document now; `docs/plans/typescript-bun/04-slices.md` only at the next milestone; a later `docs/plans/typescript-bun/verification.md` records migration checks and ignored artifact aliases. Parent owns both `docs/plans/typescript-bun/00-status.md` and the current delivery section of `docs/plans/terminal-agent/00-status.md`. Keep approved Product/Architecture and original terminal plans/diagnostics historical, including old `.mjs` commands and the unverified Node 24 history. Do not mass-rewrite historical evidence.

## Public types and signatures

These are type declarations, not Implementation bodies. Import `Context` from Chord, `Models` from Pi AI, and the named native types below from pi-durable. Keep these application-facing declarations in `src/application.ts`; do not add a type-helper Module.

```ts
type ApplicationOptions = { models: Models; registry: Registry; storage: Storage; agent: AgentChange };
type Input = { text: string; requestId: string } & Pick<InputSubmissionDraft, 'whenBusy'>;
type Answer = { entryId: EntryId; taskId: TaskId; text: string };
type Result = { receipt: SettledSubmissionRecord; answer?: Answer };
type ToolActivity = { key: string; name: string; state: ToolSlot['status']; output: string };
type View = {
  initial: boolean; revision: number; pending: boolean;
  response?: { taskId: TaskId; thinking: string; text: string; tools: readonly ToolActivity[] };
  completed?: Answer; problem?: { code: string; message: string };
};
type ClientEnd = { reason: 'detached' | 'observer_failed' | 'host_closed' | 'failed'; error?: unknown };
interface Client {
  readonly conversationId: ConversationId; readonly closed: Promise<ClientEnd>;
  submit(input: Input, context: Context): Promise<Result>;
  detach(): Promise<void>;
}
interface Application {
  readonly defaultConversationId: ConversationId;
  attach(id: ConversationId, observe: (view: View) => void, context: Context): Promise<Client>;
  close(context: Context): Promise<void>;
}
declare function openApplication(options: ApplicationOptions, context: Context): Promise<Application>;
// Terminal-only declaration in src/terminal.ts:
type TerminalStreams = {
  input: NodeJS.ReadableStream & { isTTY?: boolean };
  output: NodeJS.WritableStream & { isTTY?: boolean; columns?: number; rows?: number };
};
declare function runTerminal(application: Application, streams: TerminalStreams, context: Context): Promise<void>;
```

Native IDs are branded numbers, not interchangeable counters. Callers use `defaultConversationId` or native `ROOT_CONVERSATION_ID`; synthetic/invalid IDs get explicit local fixture assertions, not a production numeric-ID conversion framework. Internally use native `ConversationView`, `ConversationWatch`, `LiveState`, `InboxState`, `EntryRecord`, `SubmissionId` and `HarnessInspection`. Narrow the known native document kinds at projection, not the whole native runtime to an invented shape.

Fixture typing uses Pi AI `ProviderStreams`, `TranscriptContext`, `AssistantMessage`, `ToolCall` and pi-durable `Extension`. Keep mutable fixture requests and fixture-agent cwd explicit. Type steps, reply callbacks and IPC stages locally in the existing fixture Modules; derive trace view subsets from `View`. Narrow unknown IPC/error values before reading fields. Use exact native method types for `t.mock.method` and proxies, typed arrays/maps/sets, and `Promise.withResolvers<void>()` where settlement has no value. Preserve arbitrary thrown-value identity and existing causes; do not normalize every failure to a new Error. No explicit `any`, blanket casts, `ts-ignore`, `ts-nocheck`, unchecked declaration shim, excluded tests or lowered strictness is an escape route.

## Exact toolchain and configuration

Keep Pi AI/pi-durable/Chord at **1.2.0** and Inquirer at **5.1.7**. Pin `typescript` **6.0.3** and `@types/node` **26.6.6** as devDependencies. Registry metadata verifies both stable versions. TypeScript 6.0.3 is the latest stable 6.x and its tagged `bin/tsc` loads the JavaScript compiler. Latest 7.0.2 introduces platform compiler dependencies; avoid that unnecessary change. Node declarations 26.6.6 are already in the npm lock, support TypeScript >=5.6, and retain the existing `undici-types` dependency. Their version is not a claim that Bun implements every Node API. No `@types/bun` is needed: `process.versions` has a string-indexed native declaration. No runtime dependency, native-package upgrade, Biome or test-framework change.

The original migration renames eight TypeScript files. The later [runner correction candidate](runner-policy-review.md) adds three strictly checked test-only files, bringing coverage to eleven; production Modules are unchanged.

`tsconfig.json` uses the configuration below. **Reviewed implementation amendment:** initial Gate3 used `skipLibCheck: false`. The first real compiler run found one external TS2307: pinned `@google/genai@2.21.0` imports an absent optional MCP peer in its declarations. Independent review and parent review conditionally accepted `skipLibCheck: true` to preserve the runtime graph without invented types or vendor changes. This skips validation of ALL `.d.ts` files, not merely that import; their signatures remain consumed and project `.ts` files remain strictly checked. It does not establish vendor declaration soundness. See [declaration-policy review](declaration-policy-review.md) for evidence and mandatory controls. ES2024 covers existing language features; DOM libraries cover standard fetch/stream types.

```json
{
  "compilerOptions": {
    "target": "ES2024", "lib": ["ES2024", "DOM", "DOM.Iterable"],
    "module": "Preserve", "moduleResolution": "Bundler", "moduleDetection": "force",
    "allowImportingTsExtensions": true, "verbatimModuleSyntax": true,
    "strict": true, "noEmit": true, "skipLibCheck": true, "types": ["node"]
  },
  "include": ["src/**/*.ts", "test/**/*.ts"],
  "exclude": ["node_modules", ".test-output"]
}
```

Set root `bunfig.toml` to native `env = false`. Keep `type: module`; replace the active Node engine with `engines.bun: 1.4.4` and set `packageManager: bun@1.4.4`. Metadata alone does not enforce runtime compatibility. All commands require the verified Bun 1.4.4 selection described in Architecture, including the inner script's PATH resolution.

```text
chat:resume:llama = bun --no-env-file --no-install src/chat.ts
typecheck = bun --no-env-file --no-install ./node_modules/typescript/bin/tsc --noEmit --project tsconfig.json
test = bun test --no-env-file --no-install ./test/application.test.ts ./test/terminal.test.ts
test:acceptance = bun test --no-env-file --no-install ./test/acceptance.test.ts
```

## Startup, errors and resource ownership

Host order: standard built-ins/type imports → check `process.versions.bun` exactly → native optional `.env` load → dynamic value imports → existing composition/open/Terminal/finally. Reject an unsupported runtime with `genu requires Bun 1.4.4.` before reading `.env`, creating state, importing SQLite or allowing progress. Only `ENOENT` permits missing settings. An environment/import failure uses sanitized host failure reporting and does not print native messages, paths, values or stacks. Keep `errors: unknown[]`; once resources exist, preserve primary and independent cleanup errors and the existing error count.

Keep the same storage transfer point. Host closes Storage only before transfer; Application owns failed-open and successful cleanup after invocation. Host Context stays alive through closure. Borrowed contexts remain untouched, private waits cancel locally, watch work drains before release, Harness closes/joins before execution-environment cleanup, and late output errors remain contained without closing borrowed streams. Do not move resource creation or progress before initial observation to satisfy types. Keep native `ConversationBusy` identity and admission/wait error codes, request/submission IDs and causes. Unknown admission never becomes a safe-to-retry rejection.

The acceptance entry performs its own top-level runtime check and optional native settings load before sensitive imports, URL construction or prerequisite fetch. Its named runtime test explicitly asserts Bun 1.4.4 instead of the old Node 24 assertion. This prevents a late test failure after unwanted traffic. Default offline checks have no env bootstrap. Fixture/inline children use `process.execPath`; fork gets explicit `--no-env-file`/`--no-install` execArgv, and spawned programs get those flags before `--input-type=module`/`-e` or the `.ts` entry. P1 uses `process.execPath` with `['--no-env-file', '--no-install', 'run', '--silent', 'chat:resume:llama']`, not npm. Retain serial acceptance and every existing timeout.

## Lock migration and one-time saved-state proof

Before editing baseline source, generate two fresh ignored stores with the unchanged Node fixture: `complete` for completed state, and `complete` then `crash` for prior-answer-plus-unfinished state. Record baseline source hashes, runtime, IDs/request IDs, saved model/extensions/cwd and settlement state after confirmed old-host exit. Wait for partial before the owned crash signal. Keep the stores at their original test-owned cwd paths through migration. Use the existing offline 30-second reopen-case bound and 15-second owned cleanup bound. Never inspect by opening another live Harness or use user/demo state.

After migration, an ignored one-time Bun controller imports the migrated Application/provider fixture and reopens completed state: same root/agent/cwd, latest answer once, no old thinking, and a context-dependent fixture follow-up. Reopen unfinished state without submitting: same original submission/request IDs, pending initial view, no prior answer replay, native recovery settlement/render once, then a successful follow-up. Compare receipt counts and saved input content to exclude resubmission. Record attribution and old/new host exits. This is one-time migration evidence, not permanent Node support, a Node 24 pass, live-model recovery proof or an exactly-once tools promise.

Before dependency edits, record the npm runtime graph, including transitive versions/integrities and dependency edges. With auto-env loading disabled, run normal `bun install --lockfile-only` while the baseline dependency manifest/npm lock still agree. Compare the imported runtime graph. Then use `bun add --dev --exact typescript@6.0.3 @types/node@26.6.6`; compare again. No `bun update`, hand-edited lock, bypassed stale lock, global install or silent runtime resolution change. If the graph changes, stop and report the actual difference.

Verify `bun install --frozen-lockfile` and a fresh ignored install using only the new manifest, `bun.lock` and native Bun configuration. Compare normalized runtime dependency names/versions/integrities/edges; physical hoisting alone is not a version upgrade. Check manifest/lock hashes remain unchanged. A stale-manifest negative control in that disposable copy must fail frozen validation. Only then retire `package-lock.json`; retain `bun.lock` as the sole active lock. Do not remove the primary dependency tree merely to obtain a clean-install check.

## Named proof obligations and limits

- `preserved-offline-46`: retain the existing 27 Application and 19 Terminal checks, names/assertions and budgets, including busy/grouped answers, uncertainty, isolation, replacement/collapse, delayed finals, native tools and late EPIPE. Added checks do not replace these cases. Fixtures are not real-model acceptance.
- `runtime-baseline-bun-1.4.4` / `host-rejects-unsupported-runtime`: positive version assertion plus a one-time already-available unsupported-runtime child; fixed failure before env/state/imports. No download or Node fallback. Do not make Node or an older Bun a prerequisite for the permanent default test suite; use those installed runtimes only for one-time migration evidence. Preserve the historical Node 24 failure separately.
- `host-env-package-and-direct`: execute the actual migrated command and byte-identical Host/Modules in a fresh test-owned copy with its real manifest/config and installed dependency access. Use dummy settings only. Verify shell/empty-value precedence, a literal-dollar state path, ignored `.env.local`/mode files, absence and saved cwd. Keep all new state inside that copy.
- `host-env-error-before-resources` / `bootstrap-order`: a directory in place of `.env` fails without state/prompt or dummy-secret disclosure. Audit the actual Host/acceptance import order, not only a synthetic sentinel. Existing foreground children must use fresh cwd plus an explicit source path so default tests never read the project's real `.env` or `.genu`.
- `acceptance-bootstrap-before-network`: test-owned pre-import fetch tripwires make any attempted I/O fail. Unsupported runtime or real env errors must exit before a fetch attempt. Do not use default test discovery or interpret a filtered live acceptance file as offline-safe.
- `checker-positive-and-bad-client-call`: run the installed compiler's `--version`, then the real project check and file-list evidence covering all eight migrated files. An ignored negative project extends that configuration, sets `rootDir` to the project root, and includes real source/tests plus one bad call to real `openApplication` with a numeric Context. Require its specific TS2345 argument error, not TS2307/unresolved imports. The corresponding valid call must pass. Also require passing/invalid-call controls against a genuine native API (not only Genu's facade), with the expected argument diagnostic. Finally run diagnostic-only checking with `--skipLibCheck false`: exactly the known vendor TS2307 and zero project errors must remain. No suppression directive or fake compiler can count.
- `node-completed-state-reopens-in-bun` / `node-unfinished-state-recovers-in-bun` and `lock-keeps-runtime-graph`: record the sequential migration checks above with hashes, exit results and negative controls. These remain proof obligations until actually run.
- Live/manual acceptance stays separate. Keep the P6 prompt literal and exact `beta\n` file expectation unchanged. Existing P6/model failures, manual TTY and real recovery gaps remain reported; migration does not clear them.

## Evidence and self-review

Read-only evidence: `.test-output/typescript-bun-program-design-hjybSnip/` contains registry metadata, `dependency-decision.json`, current official TSConfig documentation, TypeScript `v6.0.3` compiler-option source/bin entry, tagged Bun `bun-v1.4.4` install/migration documentation, and `source-declaration-index.txt`. Upstream sources are npm registry metadata for `typescript`/`@types/node`, `www.typescriptlang.org/tsconfig/`, and the official Microsoft TypeScript and Bun repositories at those tags. No package installation, compiler run or application/runtime probe occurred at this gate.

Native grounding: pi-durable `dist/types.d.ts:10–29`, `dist/harness/types.d.ts:21–49,343–400,588–658`, `dist/harness/live.d.ts:9–32` and `dist/index.d.ts` establish IDs, receipts, busy policy, agent configuration and exported tool/view types. Pi AI `dist/types.d.ts:192–238,265–274,357–389,544–619` establishes stream/message contracts. Installed Node `process.d.ts:272,1674` establishes runtime lookup and native env loading. Architecture's prior 46-pass and nine-case synthetic evidence remains supporting evidence, not execution of this design.

Self-review PASS: all eight paths and child callers are covered; only native Interfaces and necessary development tools are selected; runtime/env failure order and ownership stay explicit; negative controls distinguish compiler/runner failure from behavior; Node state and lock compatibility are not assumed. Remaining risks are actual strict-check/declaration compatibility, byte-for-byte runtime graph preservation, real-entrypoint settings behavior, cross-runtime state recovery, and unchanged live acceptance gaps. Parent review passed with one clarification: unsupported-runtime evidence must not introduce a permanent Node/older-Bun testing dependency. Gate 4 remains next; no implementation is authorized by this document alone.
