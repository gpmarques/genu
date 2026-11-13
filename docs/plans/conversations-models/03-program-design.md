# Program Design: Conversations and models

Gate 3 PARENT REVIEW PASS under delegated authority, with the two clarifications recorded below. This is not separate user approval. Gate 1, its startup amendment, and revised Gate 2 also passed parent review. Independent fixture/revised-Gate-2 review passed. See [gate reviews](gate-reviews.md). This document proposes signatures and tests, not implementation bodies. Gate 4 subsequently passed parent review under delegation. S1 alone is implemented and offline-verified, with parent/independent S1 review pending. S2/S3 remain unauthorized.

## Files

These are future implementation paths, not changes made during Gate 3. Keep exactly three production Modules and the current native dependencies.

| Path | Reason |
| --- | --- |
| `src/application.ts` | Own the native metadata document, validation, management, admission lane, staged Clients, recovery, and joined cleanup. |
| `src/terminal.ts` | Parse idle commands, show Conversation identity, confirm deletion, and reset presentation at handover. Keep borrowed-stream protection. |
| `src/chat.ts` | Load the strict catalog before Storage, compose scoped native Models, and own fatal shutdown. Export the catalog loader for existing Host fixtures. |
| `models.example.json` | Add the nonsecret two-model example already shown in Architecture. Do not create it during Gate 3. |
| `README.md` | Explain configure-before-use, exact-ID commands, retained history, selection, scoped environment mappings, and the one-owner precondition. |
| `test/application.test.ts` | Exercise actual Application/Client behavior, native SQLite restart, recovery, admission, and handover failures. |
| `test/terminal.test.ts` | Exercise real command parsing, confirmation, presentation, Host bootstrap, and configuration failures. Adapt test-owned setup to supply a valid catalog. |
| `test/fixtures/provider.ts` | Extend the existing native fixture with explicit model descriptors/default and request model identity. Keep its existing defaults and trace guards. |
| `test/fixtures/reopen.ts` | Let real observation mode reuse the Host catalog/default instead of duplicating a fixed descriptor. Retain native request/HTTP/tool attribution and deterministic modes. |
| `test/acceptance.test.ts` | Adapt only configuration/prerequisite setup to the same declared default endpoint/auth. Keep every original prompt, assertion, body/follow-up/cleanup limit, and write-admission guard. No live run is authorized. |

Planning status, review history, and verification notes also change at their gate boundaries. No new production file, dependency, package script, store, configuration framework, or compiler exclusion is needed. `package.json`, `bun.lock`, `bunfig.toml`, `tsconfig.json`, runner tests, and runner/acceptance-case helpers stay unchanged. All production and test TypeScript remains included in strict checking.

## Two feasible Interfaces

A handover replaces one Client after durable selection succeeds. Admission is the native commit of input, not completion of the model answer.

| Choice | Surface | Cost |
| --- | --- | --- |
| Application-bound | `application.open(source, id, observe, context)` and corresponding create/list/rename/delete methods. | Feasible, but requires passing and authenticating the source Client on every action. Listing also needs the requesting Client to mark current correctly. |
| Client-bound, selected | `client.open(id, observe, context)` and the other management methods below. | The closure already owns the source identity and lifetime. Return the replacement Client. Keep the admission lane private in Application. |

Choose the Client-bound surface. Do not expose candidate handles, activation callbacks, native transactions, or an admission-lock API. Removing a manager/repository layer would remove only forwarding, so do not add one. Removing Application would instead spread native safety and lifetime rules into Terminal.

## Types and public signatures

Existing native `Context`, branded IDs, `AgentChange`, `Models`, `Registry`, `Storage`, and the existing Input/Answer/Result types remain. The following additions live in `src/application.ts`.

```ts
export type ConversationInfo = { id: ConversationId; title: string };
export type ConversationProblem = {
  conversationId: ConversationId; code: string; message: string;
};
export type DeleteRefusal =
  | 'current' | 'startup_selected' | 'attached' | 'opening' | 'work_pending';
export type ConversationSummary = ConversationInfo & {
  current: boolean;
  deleteRefusal: DeleteRefusal | null;
  problems: readonly ConversationProblem[];
};
export type DeleteConfirmation = { id: number; title: string };
export type SelectionOutcome =
  | { state: 'unchanged' }
  | { state: 'committed'; conversationId: ConversationId }
  | { state: 'uncertain'; conversationId: ConversationId };
export type ManagementErrorCode =
  | 'InvalidInput' | 'ConversationNotFound' | 'ConversationDeleted'
  | 'ConversationOwned' | 'ClientClosed' | 'ApplicationClosed'
  | 'CurrentConversation' | 'StartupSelected' | 'ConversationAttached'
  | 'ConversationOpening' | 'WorkPending' | 'TitleChanged'
  | 'ModelUnavailable' | 'WorkingDirectoryUnavailable'
  | 'ExtensionUnavailable' | 'ToolUnavailable' | 'MetadataInvalid'
  | 'Cancelled' | 'SelectionUncertain' | 'HostFailed';
export type ManagementFailure = Error & {
  readonly code: ManagementErrorCode;
  readonly mutation: 'none' | 'committed' | 'uncertain';
  readonly selection?: SelectionOutcome;
  readonly createdId?: ConversationId;
};
export declare function isManagementFailure(value: unknown): value is ManagementFailure;

export interface Client {
  readonly conversationId: ConversationId;
  readonly closed: Promise<ClientEnd>;
  list(context: Context): Promise<readonly ConversationSummary[]>;
  create(title: string | undefined, observe: (view: View) => void,
    context: Context): Promise<Client>;
  open(id: number, observe: (view: View) => void, context: Context): Promise<Client>;
  rename(id: number, title: string, context: Context): Promise<ConversationInfo>;
  delete(confirmation: DeleteConfirmation, context: Context): Promise<ConversationInfo>;
  submit(input: Input, context: Context): Promise<Result>;
  detach(): Promise<void>;
}
export interface Application {
  readonly defaultConversationId: ConversationId;
  readonly failure: Promise<ManagementFailure>;
  attach(id: ConversationId, observe: (view: View) => void, context: Context): Promise<Client>;
  close(context: Context): Promise<void>;
}
```

Add required `conversation: ConversationInfo` to the existing `View`. Keep its current initial/revision/pending/response/completed/problem fields. Keep ClientEnd reasons, synchronous-observer checks, answer/receipt identities, and existing native error causes. New curated errors retain their original `cause: unknown` internally. Never print raw causes or flatten ordered cleanup errors. Create management errors through a private class or private brand. `isManagementFailure()` must authenticate that origin, not accept structural `{ code, message }` matches from arbitrary native exceptions.

`defaultConversationId` becomes a read-only getter for the latest settled durable startup selection. The name stays for existing callers. It is not any Client's current ID. `attach()` opens a viewer without changing startup selection. Successful `create()`/`open()` update that selection and return a replacement Client. Other Clients do not switch. `list()` marks only `row.id === requestingClient.conversationId` as current. Its deletion eligibility is advisory until the post-confirmation recheck.

Even opening the requesting Client's current ID uses joined handover. This replays the latest answer once and can restore that ID as startup selection after another Client changed it. There is no special no-op path that forgets durable selection. An unchanged startup ID needs no metadata write.

`failure` is a one-shot notification for a fatal ownership/uncertain-selection failure. It resolves, never rejects, and does not resolve on normal close. Host observes it, cancels Terminal, and starts Application close before joining both cleanup paths. Ordinary observer failure remains Client-local. Fatal jobs notify Host but never await `Application.close()` from inside a job that close must join.

Terminal keeps its existing public function with one optional synchronous Host stop notification. The Host supplies it to start Application close before waiting for Terminal cleanup. Standalone Terminal callers omit it and retain current ownership.

```ts
export declare function runTerminal(application: Application, streams: TerminalStreams,
  context: Context, onStop?: () => void): Promise<void>;
```

Call `onStop` once when Terminal starts stopping, before joining attachment or command work. It is a lifecycle notification, not a candidate activation protocol. Host starts close, then joins Terminal and Application cleanup. This covers signals, output failure, EOF, and fatal Application failure without making Terminal the Application owner. A notifier throw is a cleanup error and must not skip detach or stream cleanup.

An `unchanged` selection outcome means this operation made no selection change. It does not freeze other Clients. A created-but-not-opened Conversation reports `createdId`, committed creation, and unchanged selection. Post-commit cancellation reports committed selection. Unknown Storage settlement reports uncertainty, not rejection or rollback.

## Native metadata and input boundaries

```ts
type ConversationMetadata = {
  selectedId: number;
  items: Record<string, { title: string; deleted: boolean }>;
};
declare const ConversationMetadataDoc: SessionDocToken<ConversationMetadata>;
declare function isConversationMetadata(value: unknown): value is ConversationMetadata;
```

Use public `defineDoc()`, kind `genu.conversations`, version `1`, scope `session`. Initial value is `selectedId: ROOT_CONVERSATION_ID` and an empty `items` object. Version belongs to the native definition, not a second field inside the value. No migrate function or historical rewrite is needed. A missing snapshot uses these additive defaults without creating a document.

Reject unsupported versions, unknown value/item fields, non-object maps, nonboolean deletion flags, invalid titles, and noncanonical positive-safe-integer keys/selection. Resolve selected/target IDs against actual Conversation records and use each record's branded ID. A positive number alone does not establish Conversation identity. Metadata selecting a missing, owned, or deleted record fails without root fallback. No title is derived from transcript content.

Command IDs use canonical decimal digits, positive safe integers, and no signs or leading zeros. Application repeats the numeric check and resolves records. New omitted/blank title means `Untitled`. Rename trims outer whitespace and requires a nonempty single-line title. Preserve internal spaces and allow duplicates. Reject terminal control characters and Unicode line/direction controls. Catalog identifiers/names must already be nonempty, trimmed, and free of those controls. No guessed length cap is added.

Reads use `Harness.snapshot()` without creation, then paginated native `tx.scanConversations()` in a read-only commit. Use pages of 256 and follow the native cursor even after a filtered-empty page. Filter owned/deleted records, not ownerless forks. Hold the private admission turn for metadata/list consistency. Inside a transaction callback use only `tx` reads, never queued Harness reads. List also takes a fresh `inspect()` for advisory deletion refusals and current recovery problems. It does not persist defaults.

Commit order is fixed:

| Action | Native order |
| --- | --- |
| Fresh/legacy startup | Resolve metadata first. Create root with explicit default agent only when root selection needs an absent root. Existing root ignores creation configuration. |
| Create | Under one admission turn, call ownerless `createConversation()` with explicit default agent and an initializer that writes its title. Keep the old selected ID. Pin the returned ID before releasing the turn. The initializer reads no tables after native creation. |
| Open/create handover | Acquire/validate/stage first. In a later admission turn recheck lifetimes and membership, then commit startup selection. Only settled success seals the source. |
| Rename | Recheck native membership and deletion, then change only the item's title. Same-title rename needs no write. |
| Logical delete | After confirmation and fresh refusals/inspection, set only `deleted: true`. Retain title and all native data. Do not alter startup selection. |

The session document lasts with the native store. Entries for deleted Conversations remain. There is no metadata history browser, restore, compaction, retirement, SQL removal, or second store.

## Exact bounded catalog

The following internal types and exported loader live in `src/chat.ts`. `ModelRef` is native. The loader returns native Models and the explicit default creation agent, not a second model abstraction.

```ts
type BuiltinProvider = 'openai' | 'anthropic' | 'openrouter';
type ProviderBinding = { id: string; apiKeyEnv: string | null; baseUrlEnv?: string };
type LocalDescriptor = Pick<Model<'openai-completions'>,
  'id' | 'name' | 'provider' | 'api' | 'baseUrl' | 'input' |
  'reasoning' | 'contextWindow' | 'maxTokens'> & {
  cost: { input: number; output: number; cacheRead: number; cacheWrite: number };
};
type ConfigurationErrorCode =
  | 'ModelsFileUnavailable' | 'ModelsFileInvalid' | 'ModelsDefaultUnavailable'
  | 'ModelsCredentialUnavailable' | 'ModelsEndpointInvalid';
type ModelsFile = {
  default: ModelRef;
  builtinProviders?: BuiltinProvider[];
  providers: ProviderBinding[];
  models: LocalDescriptor[];
};
declare function parseModelsFile(value: unknown): ModelsFile;
export declare function loadHostModels(launchCwd: string,
  environment: NodeJS.ProcessEnv): Promise<{ models: Models; agent: AgentChange }>;
declare function main(): Promise<void>;
```

Accept exactly the fields above at each object level. All declared descriptor fields and all four cost numbers are required. Only `builtinProviders` and a binding's `baseUrlEnv` are optional. Omitted built-ins means none. Empty custom arrays are valid for a built-in-only catalog. Every declared custom provider must have at least one descriptor. Standard `JSON.parse()` produces `unknown`; construct checked values without casts or unchecked spreads. Use its normal duplicate-object-member semantics. Duplicate provider IDs and provider/model pairs are separately rejected.

The validator is finite and strict:

| Boundary | Accepted values and rejection |
| --- | --- |
| Root/default/bindings/models/cost | Object/array shapes above only. Reject null where not declared, missing fields, unknown fields, and wrong primitives. Do not echo unknown keys or raw values. |
| Identity/default | Exact case-sensitive provider/model pairs. Default is required and must resolve to a chat Model. Same model ID under different providers is valid. Reject duplicate built-in/custom IDs, duplicate pairs, enabled built-in collisions, orphan descriptors, and unresolved defaults. |
| API/capabilities | Custom API exactly `openai-completions`. Input is a nonempty duplicate-free subset of native `text`/`image`. Reasoning is boolean. No inferred API, capability, cost, or model ID. |
| Token limits | Finite positive safe integers. `maxTokens <= contextWindow`. Declared numbers describe operator-supplied capabilities, not a verified server. |
| Costs | Finite numbers greater than or equal to zero. Reject negative/overflow values and tier objects. |
| Unsupported native options | Reject `headers`, `compat`, `type`, `thinkingLevelMap`, `inputLimits`, `promptCache`, `cost.tiers`, and every other field outside the exact shape. No credential-bearing passthrough. |
| URLs | Absolute HTTP(S), nonempty host, no username/password, query, fragment, raw whitespace, or controls. Preserve the declared path and remove trailing literal slashes as in the existing Completions setup. No implicit API change or redirect. |
| Environment names | Portable `[A-Za-z_][A-Za-z0-9_]*`. `apiKeyEnv` is mandatory string or explicit null. `baseUrlEnv` is omitted or a valid name, never null. |
| Environment values | Declared credential must be nonempty, not whitespace-only, and contain no CR/LF. Capture its exact bytes. Absent URL override uses descriptor URLs. Present empty/invalid override fails. Unreferenced variables have no effect. |

Resolve `GENU_MODELS_FILE` once against launch cwd. Absent means `.genu/models.json`; empty/whitespace-only fails. Do not expand `~` or `$`. `CHAT_DATA_DIR` remains state-only. Saved cwd never changes the catalog path. Missing/unreadable/malformed catalog, credentials, default, or endpoint mappings fail before state-directory creation and Storage opening.

Compose public native Models with an empty `InMemoryCredentialStore`. Register only declared custom `createProvider()`/`openAICompletionsApi()` instances and the explicitly enabled three no-option native factories. Resolve the default with synchronous `getModel()`. Do not refresh, discover, call `/models`, or use `getAvailable()` as compatibility proof.

The built-in `authContext.env()` exposes only enabled `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, and `OPENROUTER_API_KEY` captured at load. Other names return undefined. `fileExists()` returns false. Custom resolvers capture only their own declared key. A custom variable never enters the shared built-in allowlist, even if its name is an Anthropic bearer/workload variable. Null key mapping uses the existing nonsecret native placeholder and reads no key variable. There is no credential persistence, file scan, login, OAuth, ambient federation, or dynamic refresh.

Catch parse/native/auth exceptions at this boundary. Use only the five configuration codes above and known field locations, such as `models[1].maxTokens`. Display only Host/Application-authored text from authentic internally created errors. Use a private configuration-error class or private brand. A matching `code`, `message`, or structural shape on an arbitrary caught error never establishes trust. Untrusted native exceptions receive new curated text and retain their raw cause only internally. Never print file contents, URLs, environment values, unknown keys, or raw messages. Missing saved-model diagnostics identify the checked Conversation/provider/model pair. Check saved identifiers too. If a saved identifier contains unsafe controls, report its Conversation ID without echoing that invalid identifier. Preserve raw causes only internally.

Make Host import-safe through native `import.meta.main`. Importing the loader must not load `.env`, start Terminal, or open Storage. Value imports that depend on environment remain after the existing entrypoint runtime check and optional `.env` loading. The pinned Node declarations already declare `ImportMeta.main`; no shim or Bun type dependency is needed.

## Private ownership and handover

The following are private routines inside Application, not new public Interfaces or a generic lock/manager. They use native types directly.

```ts
type InternalClient = {
  readonly id: ConversationId;
  readonly borrowedLifetimeContext: Context;
  phase: 'staging' | 'active' | 'sealed' | 'ended';
  end(reason: ClientEnd['reason'], error?: unknown): Promise<void>;
  report(problem: NonNullable<View['problem']>): void;
};
type StagedClient = {
  id: ConversationId;
  borrowedLifetimeContext: Context;
  scope: ReturnType<typeof withCancel>;
  watch: ConversationWatch;
  frame: ConversationView;
  view: View;
  callbacks: Set<Promise<void>>;
};
declare function withAdmission<T>(context: Context,
  operation: (admitted: Context) => Promise<T>): Promise<T>;
declare function validateConversation(id: ConversationId, context: Context): Promise<Conversation>;
declare function prepareClient(id: ConversationId, lifetimeContext: Context,
  operationContext: Context): Promise<StagedClient>;
declare function handover(source: InternalClient, candidate: StagedClient,
  observe: (view: View) => void, operationContext: Context): Promise<Client>;
```

Retain the original borrowed Client-lifetime Context privately as `borrowedLifetimeContext`. Derive the candidate's lasting private scope from that Context, never the source's private attachment scope or command-wait Context. `prepareClient()` receives lifetime and operation Contexts separately. Source detach cancels only the old attachment. Cancelling the command wait after success must not detach the replacement. Cancelling the original borrowed lifetime detaches its replacement, without ending independent Clients.

A pin is an Application-owned count by native ID. Acquisition sets it in a short admission turn. The candidate owns its private cancellation scope, native watch, and recorded projector callback promises. The operation Context controls only pre-commit staging and the caller's wait. Source private end stops pre-commit staging, but cannot cancel the committed replacement. Mandatory post-commit work belongs to Application, not that cancelled wait. Start native watching privately, retain one latest exact native frame and one projected pending View, and emit no Terminal callback before activation. Native pending frames remain bounded. `watch.stop()`/`closed` alone do not join an already-running callback. Join owned projector callbacks. Preserve the existing non-joining native observation drain. Do not join the native watch invocation from a callback or cleanup path that it must itself finish. That creates a deadlock. Do not append a frame log or combine state from different revisions. Assign the new Client's public revision/initial flag at delivery, not from the staging phase.

The source stays active during candidate validation/acquisition/projection outside the lane. Candidate cancellation or known pre-commit failure stops/joins only the candidate and releases its pin. Source observation and actual submission must remain usable unless that source or Host lifetime independently ends. Concurrent handovers from one source can stage independently, but only one can pass the final active-source recheck. Other Clients remain independent.

A final short admission turn rechecks the source, candidate scope/pin, native ownerless membership, metadata, and cancellation. Track the raw native selection commit to settlement. A locally known pre-write rejection discards only the candidate. An unclassified Storage/adoption failure is uncertain and fatal, not a confirmed rejection. Do not retry it or fabricate rollback.

On settled success, update the cached startup getter and seal source admission/delivery before releasing the lane. Then join source detach outside it. Source detach cancels private waits, never admitted durable work. After the join, install a fresh Terminal identity and presentation state, activate the candidate, deliver its staged initial View, and continue exact-frame delivery. Keep the pin until active attachment ownership replaces it. Failure cleanup releases it exactly once.

New management calls honor cancellation before mutation. Their caller-facing waits remain promptly cancellable. Application separately owns mutation settlement and mandatory cleanup. A cancellation reports `Cancelled` with the known phase: none before a write, uncertain while its raw commit is in flight, and committed after settlement. Transient caller uncertainty is not itself a fatal Storage failure. Never label an in-flight/committed change as unchanged or retry automatically.

For create, creation can already be committed before handover starts. Carry both mutation and selection outcomes, with `createdId` only after known creation success. If the returned Client lifetime ended after selection, join/discard it without changing the committed startup ID. Ordinary observer failure ends that Client only. Critical source-join/ownership failure signals `application.failure` and requires Host teardown.

Terminal creates a fresh observer token before each call, but does not discard the old display state during staging. The first activated target callback replaces identity and resets segments, completed-entry watermark, readiness, and problems. Stale observer/closed callbacks test their own token before printing or cancelling anything. After the call returns, install the returned Client. Keep the old state and Client only after a confirmed pre-commit rejection. If the command wait ends with committed or uncertain handover, never resume the sealed source or report unchanged selection. Stop Terminal truthfully and notify Host through the existing `onStop` path. Host owns close and any later restart. Ordinary command-context cancellation already takes that stop path. Do not add a recovery framework. Preserve existing cancellation/error identity and ordered cleanup contracts. Keep the existing rule that normal `detached` completion does not cancel Terminal. In particular, the source's expected detach during handover must not cancel the pending target. Failure/Host-close callbacks still respect attachment identity. Synchronous initial callbacks need no second public activation protocol.

## Raw admission and logical deletion

`withAdmission()` has one non-reentrant promise chain. Its context rejects cancelled queued actions before they start. Its operation returns the raw job promise, never a caller-facing cancellable wrapper. Every actual `conversation.submit()` call, metadata mutation, selection commit, and attach reservation uses it. Private already-admitted helpers never call another lane-entering public method.

Submission has two distinct lifetimes. The Client owns a cancellable result wait. Application owns the raw `Promise<Submission>` after the native call starts. Cancelling the wait or returning `AdmissionUncertain` must not release the lane or lose that raw promise. Track raw settlement even after Client detach. Release the lane before `submission.wait()`/model completion. Preserve request IDs, busy policies, receipt reconciliation, exact persisted answer attribution, and existing error identity.

Close bypasses this chain. It seals admission synchronously, cancels private waits/candidates, and starts native close before joining raw admissions, handover jobs, watch callbacks, recovery waits, and execution environments. Queued actions reject without starting. It does not wait for human input or model completion before beginning shutdown. Cleanup does not re-enter the lane or await itself. Preserve ordered primary/cleanup errors and stream drain/error behavior.

Terminal obtains the target title and advisory refusal from `client.list()` before confirmation. Missing/hidden targets fail locally. Current, saved-startup, attached, opening, or store-busy targets are refused before asking. The saved-startup refusal prevents deletion from corrupting the next startup after its last Client detached. It is distinct from the requesting Client's current marker.

Human confirmation holds no lane. Require exact `DELETE <id>`, without trimming or case folding. Empty/wrong input, EOF, and interrupt cancel before calling `client.delete()`. Confirmation and command text never become Input. After confirmation, deletion takes a fresh admission turn and repeats membership, exact title, deletion, requesting-current, global-startup, attached, and pin checks. A changed title returns `TitleChanged` and requires a new confirmation.

Then call public `Harness.inspect()` and require both task and queued/placed-submission sets to be empty across the entire store. Hold the lane through tombstone settlement. Do not use a View flag, target-only scan, or `waitForIdle()`. The inspection and metadata commit are separate native operations, not an atomic quiescence API.

The approved safety argument is limited to fixed native built-ins/CodingTools, one healthy sole owner, no escaped native handles, and no registry mutation. Their terminal handover/admission/flush work drains as documented in [Architecture](02-architecture.md#logical-deletion-and-admission). Arbitrary post-terminal custom phase handlers invalidate this argument. This is not a generic deletion service. Adding such tasks requires disabling/reviewing deletion, not a new scheduler here.

## Call stack

```text
Host entrypoint
  Bun 1.4.4 check -> optional cwd .env -> loadHostModels
  validate catalog/default/scoped auth -> compose Registry -> open Storage
  openApplication -> one paused Harness.open -> inspect + metadata selection
  selected and every inspection-referenced Conversation -> public agent + AgentDoc checks
  runTerminal -> attach selected -> initial View -> resume once + recovery reconciliation
  Terminal onStop or application.failure -> seal/cancel -> start Application.close
    -> join Terminal and Application cleanup, without either awaiting itself

Terminal idle command
  parse locally -> Client.list/create/open/rename/delete
  create -> native creation/title commit + pin -> prepareClient -> handover
  open -> short resolve/pin turn -> prepareClient -> handover
  handover -> short recheck/selection commit -> seal source -> release lane
    -> source detach/join -> fresh target presentation -> return replacement Client
  rename -> native membership + metadata checks -> title-only commit -> local result
  delete -> list/refusal -> exact human confirmation outside lane
    -> fresh guards + all-store inspect -> tombstone commit -> retained-history result

Ordinary input
  Client.submit -> queued admission turn -> actual native submit/raw settlement
    -> release lane -> private receipt/model wait -> persisted answer projection
```

Host exports only the catalog loader for existing fixture reuse. Real observation mode retains its native stream/HTTP/tool hooks while delegating to the configured provider, rather than constructing another guessed descriptor. Explicit live-assessment setup reads the same default descriptor/auth and still refuses a non-loopback server. Its existing `/models` availability prerequisite is not discovery or automatic model selection. Do not run it during this gate.

Startup validates the selected Conversation and every task/submission Conversation from inspection, including owned, background, blocked, waiting, and completing work. It never filters through the user list. Use public `conversation.agent()`, `snapshot(AgentDoc)`, `getModel()`, and cwd directory checks. Supplemental checks cover explicit extension selections/additions, tools, and model-tool selections/additions. Do not manually compose another agent or resolve only root.

Paused opening can perform approved native bookkeeping. Validation failure must still preserve saved model/cwd/agent and history, admit no replacement input, and dispatch no new model/tool work. Resolve task ownership ancestry for visibility and problem attribution too. Unfinished work below a tombstoned ownerless ancestor fails before dispatch. Reading that ancestry does not require validating an idle ancestor's unused agent. Hidden idle root is not needlessly validated or reconfigured. Invalid saved selection fails without fallback.

Reacquire and reconcile every startup submission, not only selected/root receipts. Recovery waits stay Application-owned. Keep answer identity and startup floors per Conversation. Keep current problems keyed by their true Conversation IDs. Attribute owned problems to their nearest ownerless ancestor for listing, without confusing task ownership with fork ancestry. Bound maps by current recovery/receipt state, not a lifetime error log. Do not introduce a task-graph watch or selected-only scheduler.

```mermaid
sequenceDiagram
    participant Terminal
    participant Application
    participant Harness
    Terminal->>Application: opens
    Application->>Harness: acquires
    Harness-->>Application: stages
    Application->>Harness: commits
    Application->>Application: joins
    Application-->>Terminal: activates
```

## Test plan

These cases do not exist yet. Use actual Application, Terminal, and Host Interfaces, native fixtures/SQLite, and newly created test-owned data. Use gates at public native watch/Storage boundaries to control races. Do not expose production test hooks, rewrite traces, substitute booleans, or cast synthetic native handles. Later offline Host tests can use a test-owned HTTP stub. No real model/server calls are required.

| Proposed case | Observable proof |
| --- | --- |
| `one-store-management-and-restart` | Five operations in one SQLite file. Stable/nonconsecutive IDs, duplicate/Untitled names, rename without transcript/agent change, latest answer once, retained context, restart selection, hidden root, retained tombstoned native history. |
| `two-clients-current-is-not-startup` | Client A remains on one ID while B selects another. Each list marks its own current. The startup getter follows only settled commits. Attach alone does not select. Detached startup selection cannot be deleted. Reopening A's current ID can deliberately select it again. |
| `two-defaults-preserve-saved-models` | Explicit fixture models A/B coexist. Across restart, default changes to B. Old Conversation keeps A/cwd/agent and context. New Conversation uses B without history. Actual fixture requests identify the selected model. |
| `missing-saved-reference-stops-dispatch` | Remove A while retaining B as default. Selected or unselected recovering A, owned work, missing cwd, or explicit missing extension/tool fails before resume. No fallback, agent overwrite, lost prior entries, resubmission, or new model/tool request. Allow documented task bookkeeping/retained aborted partials. Hidden idle root is not forced. |
| `host-catalog-and-auth-boundaries` | Real direct/package bootstrap, default/relative/absolute catalog lookup, CHAT_DATA_DIR independence, and import-safe loader. Invalid/missing catalog, unknown options, duplicate IDs/pairs, invalid defaults/numbers/API/URLs/env mappings fail before state. Keyless ignores ambient keys. Custom keys/URL overrides stay scoped. Native built-in getAuth sees only enabled API-key variables, never bearer/workload/file alternatives or custom names. Include a custom mapping named like an Anthropic bearer/workload variable to prove it does not widen the shared context. Synthetic secrets never reach errors/saved state. Production contains no fixed model identity or Qwen branch. |
| `commands-and-confirmation-stay-local` | Actual Terminal input covers all five commands, unknown slash, empty/malformed IDs/titles, list/header/current output, no invented empty answer, and exact confirmation. Model request contexts contain only ordinary user input, never commands, warnings, errors, or confirmation text. |
| `deletion-rechecks-and-page-boundaries` | Empty/wrong/EOF/interrupt cancels without mutation. Rename during confirmation requires reconfirmation. Reject current/startup/attached/pinned/owned/missing/deleted targets. Follow multiple pages including filtered-empty pages and include ownerless forks. Other Conversation configuration/selection stays unchanged. |
| `all-store-work-and-raw-admission` | Pending/background/waiting/blocked/completing tasks and queued/placed input/passive writes refuse deletion. Hold the actual native admission Storage commit, cancel the Client wait, and prove management cannot overtake raw settlement. After release, the retained task/receipt still blocks deletion. No model-wait mutex or durable abort. |
| `staging-preserves-source` | Hold candidate watch/projection acquisition. Source still observes and admits input. Candidate emits no visible output and remains pinned. Acquisition failure, cancellation, or known pre-write rejection joins only candidate. Source remains usable and selection is not changed by that operation. Failed create reports its already-created ID without retry. |
| `handover-client-lifetimes` | After successful handover, cancel the command-wait Context and detach the old source. The replacement still observes and submits. Cancel the original borrowed lifetime and require replacement detach, with another Client unaffected. Pre-commit operation cancellation preserves a usable source. |
| `handover-commit-and-close` | Cancel while raw selection is held and require uncertainty, then settle it and inspect the real result. Terminal must stop through Host rather than resume the sealed source for committed/uncertain outcomes. Authenticate curated error origin. Native exceptions that mimic `{ code, message }` must never leak synthetic secrets. Preserve the non-joining native drain while joining owned projector callbacks. Cancel after settled commit and require committed selection. Cleanup joins, expected source detach does not cancel target, stale callbacks cannot print/cancel target, and candidate state stays bounded. Ordinary observer failure is local. Critical source cleanup failure signals fatal Host teardown. Uncertain Storage never reports unchanged selection. The Host stop notification starts close before Terminal joins a blocked command/detach. Close begins without waiting behind staging, model completion, or confirmation. |

Use the existing fixtures rather than a parallel harness. For original bootstrap/color/signal cases, write a valid catalog outside `.genu` and pass its test-owned `GENU_MODELS_FILE` explicitly. This preserves existing assertions that `.genu` does not exist before an environment error. Clear inherited catalog variables so no user file is read. The wrong-directory control must still reach the original cwd equality, not fail early on a missing catalog.

Restore gated native methods and release all test gates in cleanup. Join test-owned processes/resources. Reuse the existing bounded body/owned-cleanup helpers where applicable. New cases get explicit bounded limits without changing any original limit.

Preserve all 65 current cases, the forced-symlink regression, exact cwd equality, wrong-directory rejection, and every original acceptance assertion/prompt/deadline. In particular retain P6's exact `beta\n`, separate P5 settlement/follow-up limits, independent 15-second cleanup limits, and final synchronous write-admission checks. Adapt only required configuration setup/typed data. Historical red logs remain retained.

Later verification runs the existing strict script over every production/test/fixture file and the default suite. Add real imported-signature negative controls for invalid new calls. No explicit `any`, blanket casts, suppressions, unchecked shims, vendor patch, compiler exclusion, or reduced strictness. Keep `skipLibCheck: true` unchanged: all `.d.ts` validation is skipped, while imported signatures still constrain project code. Do not install the optional MCP peer.

No compiler, test, install, database, live request, or new runtime probe runs during Gate 3. Full original Product acceptance, P6, manual real-TTY, and historical recovery-stall causality remain unverified.

## Least confident decisions

1. Client-bound management adds five methods and a fatal notification while keeping native ownership private. The optional Terminal stop notification starts Host close before joined command cleanup. Challenge these small lifetime Interfaces before implementation, not after another manager appears.
2. A single session document is sufficient for the current store. It grows with titles/tombstones. No new index or general repository is justified yet.
3. One pending projected View plus native bounded frames must preserve exact-frame/startup-floor behavior during long staging. The race tests must prove this, not only final output equality.
4. Deletion excludes the durable startup selection even after its Client detaches. This keeps restart valid without automatically rewriting another selection. Current display remains caller-specific.
5. The strict descriptor subset deliberately rejects native optional fields. JSON parsing retains standard duplicate-member semantics, while ID/pair ambiguity is rejected. A richer format/parser is outside this need.
6. Public paused startup is the sole resolver. Supplemental AgentDoc checks are essential because native resolution omits unavailable explicit names. Native bookkeeping is allowed, but new dispatch before validation is not.

## Self-review and handoff

The Interface comparison contains exactly two feasible choices. The selected surface returns a replacement Client and keeps candidates, lane, watch state, and raw admissions private. File and call chains include configuration callers and live-assessment setup without authorizing a live run. Required safety, output, cancellation, and native ownership contracts remain.

The parent reviewed the original Program Design digest `1a4829679b2b1cd2ddeb7ec91c921091fb87efff77d3641851189fea715a53e5`. Parent PASS required the lifetime separation and authentic-error/truthful-stop clarifications now recorded above. This is delegated parent review, not user approval.

Original static evidence remains under `.test-output/conversations-models-program-izt9IvWV/`. The clarified Gate 3 and Gate 4 handoff is `.test-output/conversations-models-slices-handoff/handoff.json`. The parent subsequently approved [Slice plan](04-slices.md) and authorized S1 only. Its implemented subset and actual checks are recorded in [verification](verification.md). Later Conversation-management signatures/tests remain unimplemented. Stop for S1 parent/independent review before S2.
