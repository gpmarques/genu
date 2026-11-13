# Architecture: Conversations and models

Gate 2 APPROVED by parent review under delegated authority after revision of the independent REQUEST_CHANGES. Independent fixture/revised-Gate-2 review also passed with no remaining MustFix. This is design approval, not feature runtime proof. See [gate reviews](gate-reviews.md) for reviewed hashes. Gate 3 documentation alone is authorized next.

## Fit

Keep the three production Modules and one native Harness/SQLite owner. The existing [Product](01-product.md) and [native reuse evidence](native-reuse.md) bound this design.

| Module | Responsibility | What stays hidden |
| --- | --- | --- |
| Host, `src/chat.ts` | Read model configuration, compose native Models/Registry, open Storage, and own final shutdown. | Credentials never reach terminal commands, metadata, or saved agent configuration. |
| Application, `src/application.ts` | Preflight saved state, manage native Conversations and metadata, coordinate admission, attach Clients, reconcile recovery, and close owned resources. | Clients receive no Harness, Storage, Conversation, or task-runtime handles. |
| Terminal, `src/terminal.ts` | Parse idle commands, show titles/IDs/current state, confirm logical deletion, switch presentation, and preserve borrowed streams. | No native persistence, model configuration, or recovery implementation. |

Host Models/Registry stay host-owned. Application owns Storage, Harness, and reused execution environments. Client cancellation never becomes durable abort. Only Host shutdown closes Application. One process per store remains an unenforced operating precondition.

The production registry remains native built-ins plus CodingTools. No arbitrary task/plugin registration, new scheduler, pause mechanism, or independent agent loop is added. CodingTools keep local-user filesystem/process permissions, not an OS sandbox. Logical deletion is an application visibility rule, not a privacy barrier.

```mermaid
flowchart LR
    Host -->|opens| Application
    Terminal -->|requests| Application
    Application -->|uses| Harness
    Harness -->|persists| SQLite
```

## Alternatives and Interface

Direct native handles in Terminal remove a small Interface but spread ownership, recovery, and safety rules into callers. Reject that route. Per-Conversation repositories or a session manager add forwarding without resolving those rules. Reject them too.

Extend the existing deep Application instead. Its Interface gains Conversation listing, current selection, empty creation, title changes, and logical deletion. Selection coordinates an existing explicit-ID attachment with durable selection. Exact signatures and error types belong to Gate 3.

Retain submission results, private cancellation, joined detach, exact-frame projection, and persisted answer identity. The shared admission lane described below is private. It is not a scheduler, a new public scope callback, or a long-running input mutex.

The small-Interface test passes: Terminal knows user actions and display state, not native task or document rules. The deletion test also passes: removing Application moves these rules into every Client. Removing a hypothetical repository wrapper removes only forwarding.

## Endpoints

There is no inbound endpoint. Native Pi AI continues to make outbound model requests. This work does not start servers, query `/models`, refresh dynamic catalogs, or download models.

## Data and listing

Use one native session-scoped document for application titles, the selected Conversation ID, and logical-deletion markers. Define it with public `defineDoc()` and change it through native commits. Exact names and value types belong to Gate 3. Do not add tables, direct SQL, a history copy, or a second store.

List through paginated public `Tx.scanConversations()` reads on the Harness line. Follow every cursor. Native queries cannot request ownerless-only records, so filter each page by absent `record.owner`. Continue even when one page yields no visible records. Include root ID 1 when it is not logically deleted. Exclude task-owned Conversations and logically deleted records. Do not filter an ownerless record merely because it has fork ancestry.

Hold the application admission lane while reading metadata with a non-creating public snapshot and scanning native pages in a read-only commit. Native tasks do not write this application document. Inside that commit use only `tx` reads, never Harness snapshot calls that queue behind the held native line. Return stable IDs, title, and current selection. Missing title metadata displays `Untitled`. Never infer titles from private transcript content. An ID is not a list position or consecutive Conversation counter. Resolve command IDs against native records, not numeric casts alone.

Existing state needs no history migration. An absent metadata document means all ownerless Conversations remain visible, titles default to `Untitled`, and root is the startup selection. Read-only listing does not create metadata. Persist metadata only for an actual create, successful selection, rename, or logical deletion.

A fresh store creates native root once with the configured default model and current working directory. A new ownerless Conversation uses that same configured default and launch working directory, without history. It does not inherit another Conversation's agent. Existing agents are never reconfigured during selection.

Create the native Conversation and title together, then acquire its attachment and persist selection after acquisition succeeds. Do not select it in the creating commit. If later attachment acquisition fails, report the created ID and unchanged startup selection. The empty Conversation can remain saved. Do not fake rollback through deletion or retry creation automatically. The native creation initializer can write metadata documents after creation, but cannot perform table reads after that first table write.

Once root is logically deleted, it stays a native ancestry/identity record but disappears from normal use. Startup follows the saved nondeleted selection, not a forced root attachment. Do not recreate, reset, or configure the hidden root. A corrupt selection that is missing, task-owned, or deleted fails clearly rather than silently choosing another Conversation.

Title changes and deletion markers use only application metadata. Native entries, agents, provider identities, receipts, task outcomes, and existing execution-document history remain native and unchanged.

## Model configuration

Choose an application-owned JSON catalog, backed by existing public Pi AI Models. A single `LLAMA_MODEL` value cannot preserve multiple historical model references. Automatic service discovery cannot reconstruct required metadata without guessing. The explicit catalog is the smallest complete route.

The default file is `.genu/models.json` relative to the launch cwd. An optional nonempty `GENU_MODELS_FILE` selects another path, also relative to that cwd when not absolute. `CHAT_DATA_DIR` changes only the database location. It does not redirect configuration lookup. Selecting a Conversation with another saved cwd does not reload a different model file.

Do not create the file or insert a model automatically. A missing, unreadable, or malformed catalog fails before creating/opening the store. Later implementation adds a tracked nonsecret `models.example.json` and configure-before-use instructions. The file is loaded once per Host lifetime, not watched or hot-reloaded.

The catalog declares an explicit default pair, full native chat Model descriptors for custom local models, and enabled providers. Reject duplicate provider IDs and duplicate provider/model pairs. The same model ID under two different providers is valid. Reject an absent default, a default outside the resolved catalog, unsupported APIs, invalid fields, credential values, and ambiguous provider collisions. Do not call `getAvailable()` a compatibility test.

### Minimum complete example

This is a proposed configuration example, not an application file or a claim about a running server. The operator must replace IDs and capabilities with verified values. Both local descriptors remain available when the default changes. The exact validator and schema are Gate 3 work.

```json
{
  "default": { "provider": "local", "modelId": "model-a" },
  "builtinProviders": [],
  "providers": [
    { "id": "local", "apiKeyEnv": null, "baseUrlEnv": "LLAMA_BASE_URL" }
  ],
  "models": [
    {
      "id": "model-a", "name": "Local A", "provider": "local",
      "api": "openai-completions", "baseUrl": "http://127.0.0.1:8080/v1",
      "input": ["text"], "reasoning": false,
      "contextWindow": 16384, "maxTokens": 2048,
      "cost": { "input": 0, "output": 0, "cacheRead": 0, "cacheWrite": 0 }
    },
    {
      "id": "model-b", "name": "Local B", "provider": "local",
      "api": "openai-completions", "baseUrl": "http://127.0.0.1:8080/v1",
      "input": ["text"], "reasoning": false,
      "contextWindow": 16384, "maxTokens": 2048,
      "cost": { "input": 0, "output": 0, "cacheRead": 0, "cacheWrite": 0 }
    }
  ]
}
```

Custom entries initially support the verified OpenAI-compatible Completions API only. Compose them with public `createProvider()` and `openAICompletionsApi()`, then register them in Models. Descriptors carry their own provider, API, URL, input capability, reasoning, context, output limit, and cost fields. The loader does not infer these values. Native Model headers and other credential-bearing overrides are not accepted in this bounded file surface. Gate 3 will enumerate the supported native optional fields. Unsupported optional fields are rejected rather than passed through as unchecked objects.

The optional built-in subset is exactly `openai`, `anthropic`, and `openrouter`, enabled by their explicit IDs. Reuse their no-option native factories and metadata catalogs. A short fixed factory selection replaces a 42-provider framework. No built-in is enabled by default. Other cloud, ambient-credential, OAuth-only, and executable-credential providers are excluded.

Built-in OpenAI uses Responses. It is not a replacement for the custom local Completions provider. Custom IDs cannot shadow enabled built-ins. A saved provider/model pair must resolve exactly in the assembled Models catalog. The implementation must remove fixed Qwen identity literals and must not add a Qwen compatibility branch. The current baseline still contains its fixed model. This draft changes no production code.

### Environment and authentication

`apiKeyEnv: null` explicitly declares a keyless local provider. Its native resolver supplies only the nonsecret placeholder needed by Completions. It does not read `LLAMA_API_KEY`. A protected local server instead declares `apiKeyEnv: "LLAMA_API_KEY"`, or another explicit environment name. That named value must be nonempty. Missing credentials fail clearly, without a dummy-key fallback for a declared authenticated provider.

`baseUrlEnv` is optional and provider-scoped. If its named variable is absent, use each declared model URL. If present, require a valid nonempty URL and apply it only to that configured provider. Empty or invalid overrides fail, not redirect silently. The example explicitly opts into `LLAMA_BASE_URL`; an unrelated provider never reads it. Reject URL credentials, query strings, and fragments. Do not save the effective URL or credentials into an existing agent.

This resolves the old LLAMA variables explicitly: they remain usable only through the catalog's declared mapping. An unreferenced variable is ignored. Changing the endpoint mapping is a deliberate operator choice, not automatic inference from provider names.

Create Models with an explicit empty native `InMemoryCredentialStore` and a public `authContext`. Its `env(name)` exposes only credential variables for explicitly enabled providers. Unknown names return undefined. Its `fileExists()` always returns false. The scoped context does not replace `process.env` globally.

The built-in allowlist exposes only `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, or `OPENROUTER_API_KEY` for the corresponding enabled factory. Require the enabled key before opening the store. No OAuth credentials exist in the empty store. Anthropic bearer/workload-identity alternatives stay unavailable because their environment names are hidden and file checks return false. The explicit key reaches the SDK rather than its ambient federation chain. No login, credential import, global Pi configuration, or credential commands run.

Custom provider resolvers read only their declared credential variable through provider-specific captured runtime values. Do not add custom variable names to the shared built-in `authContext` allowlist. That prevents an unrelated custom mapping from exposing an Anthropic bearer/workload-identity variable to its native resolver. No credential values belong in the JSON catalog, persisted agent, titles, diagnostics, or tracked examples. Do not emit raw parse/native errors, file contents, environment values, URLs, or authentication exceptions. Report sanitized error codes and configuration locations. Validated provider/model IDs and Conversation IDs can identify a missing saved model.

Native `getModels()` and `getModel()` read registered catalogs without network discovery. `getAvailable()` checks authentication availability, not endpoint/model support. Do not invoke refresh or a generic `/models` query during startup.

## Startup and recovery

Use one paused `Harness.open()`, native inspection, and public Conversation agent resolution. Do not add a second raw AgentDoc reader, manual agent resolver, or private native import. The parent approved the narrow [Product startup amendment](01-product.md#parent-approved-startup-amendment) to remove the earlier overstrong zero-bookkeeping-write promise.

1. Host checks Bun 1.4.4 and keeps the existing optional cwd `.env` loading and shell precedence. It validates the model file, configured default, explicit endpoint mappings, and required credentials before creating/opening Storage. Malformed catalog errors still occur before opening the store.
2. Application takes Storage ownership and opens exactly one paused Harness. Native opening can reconcile surviving running tasks to pending, finalize held outcomes, and retain an aborted partial in history. It dispatches no new model/tool work while paused. Do not call resume, submit, compact, task waits, submission waits, or other progress-seeking operations yet.
3. Call public `Harness.inspect()` for all live tasks and all queued/placed submissions. Read application metadata through a non-creating public snapshot. Resolve the saved selected ID, or the legacy root default when metadata is absent. Root is created with the configured default only when that fresh/legacy case needs it. A hidden idle root is never forced into selection.
4. Build the validation set from the selected Conversation and every Conversation referenced by native inspection. Include task-owned, background, waiting, completing, and blocked-definition work, plus queued/placed writes and inputs. Do not filter this set through the ownerless user list. A missing referenced Conversation or deleted Conversation with unfinished work fails clearly before progress.
5. For every ID in that set, obtain its public Conversation and call `conversation.agent(context)`. Check the resolved model with `Models.getModel()` and check its saved cwd as a directory. Preserve the existing supplemental public `Harness.snapshot(AgentDoc, id, context)` checks for missing explicitly selected extensions and tools. This includes extension arrays/additions, tool arrays, and model-tool arrays/additions. Native agent resolution alone can omit unavailable names, so it is insufficient by itself. Keep the existing registry-availability checks, without reimplementing native agent composition.
6. If any model, cwd, or saved dependency is unavailable, close the paused Harness through normal cleanup. Never configure a replacement, overwrite the saved agent/cwd, erase history, resubmit input, or start new model/tool work. Report the Conversation ID and exact validated missing model pair where applicable. Use `Saved model unchanged; no replacement selected. Saved history retained.` Do not claim that all work-status/history/task bytes are unchanged.
7. After all validation succeeds, acquire the selected watch and deliver its initial snapshot before enabling progress once. Reacquire and reconcile startup submissions for every Conversation, not root only. Recovery waits remain Host-owned. Keep diagnostics keyed by native Conversation ID. Attachments receive their own problems. List responses include bounded current recovery problems, with task-owned work attributed to its nearest ownerless ancestor. Do not turn reports into invented successful answers.

Paused open is not read-only. Native bookkeeping can occur even when later application validation rejects startup. This does not permit application-driven model/cwd/agent substitution, history erasure, input resubmission, or additional model/tool dispatch. Retain native failed-open ownership/cleanup rules. Filesystem changes after a successful directory check remain runtime failures, not a promised filesystem lock.

Native resume covers the whole store, not only the selected Conversation. All inspection-referenced work must pass validation before progress. The operator must declare exact historical descriptors before use. Do not install a hardcoded compatibility alias. Keep initial answered-input reconciliation, answer-entry attribution, pending startup floors, and the no-old-thinking rule for each Conversation.

## Switching Clients

The independent review found that detaching the old Client before candidate acquisition can strand it on failure. Keep the old Client usable throughout acquisition and staging. A candidate must not replace the current observer or inherit its printed state before a successful handover.

1. Reserve/pin the candidate ID in a short application-admission turn. Validate that it is ownerless, available, and not logically deleted. Release the lane before awaiting watch acquisition or initial projection. This permits the old Client to keep observing and admitting input while the candidate is staged.
2. Outside the lane, run the same public agent/snapshot/model/cwd checks without overwriting saved configuration. Acquire the candidate watch and initial state under its own private scope. Keep candidate frames and closed callbacks isolated. Use native bounded watch state rather than an unbounded presentation buffer. The old Client remains active. A cancellation, acquisition failure, or known rejection before metadata commit discards and joins only the candidate, releases its pin, and preserves the old attachment and selection.
3. Enter a new short admission turn for final handover. Recheck source/candidate lifetimes, target membership, and metadata. Persist selection only after candidate acquisition succeeds. Track the raw native commit to settlement even if the caller stops waiting. Do not invoke public lane-entering attach/select operations from inside that lane. Use private already-admitted routines. Exact signatures and cancellation ownership belong to Gate 3.
4. Once the selection commit succeeds, the new selected ID is durable. Only now seal old delivery and admissions, without aborting admitted work. Release the admission lane before asynchronous old detach/join. Mandatory cleanup is Application-owned and cannot be abandoned by caller-wait cancellation. Other Clients and their model work remain independent.
5. After old detach joins, change the current attachment identity, install fresh printed segments/watermarks/readiness/problem state, expose the staged initial candidate view, and start normal candidate delivery. Keep identity guards on observer and closed callbacks so stale source callbacks cannot print into or cancel the target. Report successful handover only after these steps.

A confirmed pre-commit failure means the old Client and persisted selection remain usable and unchanged, unless their independent lifetime or the whole Host also ended. A native Storage failure with an uncertain commit is not such a rejection. Treat the native fatal/uncertain outcome honestly and let Host teardown own cleanup.

After commit, cancellation or delivery failure cannot be reported as an unchanged selection. Finish mandatory cleanup even if the caller or Client departed. Normal Client cancellation remains Client-local. If the Client lifetime ended, release its candidate as well without rolling back the committed startup selection. A critical post-commit detach/join/ownership failure is fatal: report the committed or uncertain selection outcome, then request Host teardown. Do not fake rollback, silently fall back to root, or continue an ambiguous handover. Ordinary observer failure still has its existing Client-local meaning.

Close and output failure bypass the admission lane. Seal admission synchronously, cancel private Client waits, and join owned observation/native resources through Host/Application cleanup. Never queue shutdown behind candidate acquisition, model settlement, human confirmation, or another operation that re-enters the same admission lane.

## Logical deletion and admission

Logical deletion changes only the metadata marker. History and title remain saved. Confirmation names the exact ID and title and explicitly states that no data is erased. No native reset, retire, deletion, cancellation cascade, or physical cleanup substitutes for this operation.

Human confirmation holds no Application lane. After the exact confirmation arrives, acquire the shared private admission lane. Re-read the target and metadata, compare the confirmed title, and reject a missing, deleted, task-owned, current, opening, or attached target. A changed title requires a fresh confirmation rather than silently deleting a renamed target.

Every Client's actual native submission admission shares this lane with attach reservation, creation, selection, rename, and logical deletion. Keep the lane until the raw native admission/commit settles, not until a Client-facing cancellable wrapper settles. Release it before waiting on model settlement or rendering a final answer.

A Client can cancel its wait promptly without cancelling admitted work. Application must still own and track an in-flight raw admission after `AdmissionUncertain` or private Client cancellation. Later management cannot overtake it. Native Session commits finish admitted Storage settlement independently of caller cancellation. Close seals admission and starts native shutdown without waiting behind Client-facing model waits. Gate 3 must make these two ownership lifetimes explicit.

With the lane held, call fresh public `Harness.inspect()`. Require BOTH no tasks AND no submissions, across the whole store. This covers background, blocked, waiting, running, pending, and completing work, plus queued/placed input and passive writes. Never use `View.pending`, `waitForIdle()`, or only the target Conversation as the predicate. Keep the admission lane through the native metadata commit.

```mermaid
sequenceDiagram
    participant Client
    participant Application
    participant Harness
    participant SQLite
    Client->>Application: confirms
    Application->>Harness: inspects
    Harness-->>Application: returns
    Application->>Harness: commits
    Harness->>SQLite: persists
    Application-->>Client: reports
```

The inspection and marker commit are separate native operations. Their safety is not an invented atomic transaction. The argument is narrower:

- Earlier application admissions finish their raw native commit before inspection. Later application admissions cannot enter until deletion completes.
- Inspection runs on the native serialized mutation line and includes every committed live task and unsettled submission, across pages and ownership scopes.
- In the fixed built-ins/CodingTools composition, generation handover and queued input placement happen in terminal commits. Tool admissions and progress flushes drain before completion. An empty inspection leaves no built-in creator that can admit fresh work in the interval.
- The marker commit changes only an application session document. It does not submit model context or start a native task. A later submission checks the marker inside the same application admission lane and rejects a deleted target.

This is NOT universal native quiescence. Native phase handlers can remain awaiting after a terminal commit. An arbitrary custom task can retain a bound Conversation and admit more work after that point. An empty inspection alone does not protect such a host. The guarantee is restricted to the fixed production built-ins/CodingTools composition, one healthy owner, no escaped native handles, and no registry mutation. A host that adds arbitrary tasks must disable logical deletion until the predicate is reviewed for that composition. Gate 3 must keep this restriction explicit rather than market a generic native deletion protocol.

No new scheduler, pause, lock service, or private native call is needed. Internal native source below is evidence for the predicate, not an application import surface. Future verification must exercise competing admission and cancellation while the native commit remains in flight. It must not prove only wrapper-promise ordering.

## Verification and current evidence

Only baseline and static/source work is authorized at this gate. No feature implementation or live model call ran. No tiny feasibility probe was needed because the native public contracts and composition review establish the design route.

A single normal frozen install ran in this worktree with verified Bun 1.4.4, `--no-env-file`, and `NODE_PATH` unset. It exited 0. Manifest and lock bytes match the baseline. All 106 lock entries have matching independently installed package versions. Dependencies resolve inside this worktree, not primary or an ancestor. The normal install blocked two untrusted postinstall scripts. No trust override, optional MCP install, dependency change, or lock bypass occurred.

The existing strict check ran once and passed, exit 0, supervised 1.968 seconds. The existing 64-case default selection ran once and FAILED, exit 1, supervised 24.603 seconds: 56 passed and 8 failed. All eight failures occur at `test/terminal.test.ts:558`, where copied bootstrap cwd strings differ by the macOS `/var` versus `/private/var` alias. Later assertions in those eight cases were not reached. No test was changed or retried, and no deadline or owned cleanup fired. The baseline is not currently green in this invocation.

That failed run remains retained. The parent separately authorized bounded diagnosis and a minimal fixture correction. The cause was the fixture's temporary-directory alias, confirmed by realpath and stat device/inode identity. Only fixture creation is canonicalized. The original equality, persistence checks, and deadlines remain unchanged. A forced symlink regression ran red before the fix, focused cases passed 9/9 after it, and a wrong-physical-cwd control still failed at the original equality.

One final strict check passed, exit 0, supervised 1.802 seconds. One final default selection passed, exit 0, supervised 24.673 seconds: all 64 original cases plus one regression, 65/65. This creates a new uncommitted task fixture baseline, not a changed published commit or feature acceptance. See [verification](verification.md) and `.test-output/conversations-models-cwd-bFPV1awt/` for raw pairs, red/green controls, diff, hashes, and joins. Independent fixture review was pending at that checkpoint. It subsequently passed without another test run. See [gate reviews](gate-reviews.md).

Ignored evidence is `.test-output/conversations-models-architecture-6IMsMzER/`: `frozen-install.*`, `strict.*`, `default-tests.*`, and `graph-audit.json`. The graph audit records its dependency-edge counting convention rather than relabeling the older migration graph metric. Baseline manifest/lock byte identity is the preservation authority.

Later feature proof must cover all five operations in one store, multiple declared model IDs, changed defaults, missing historical descriptors, malformed/duplicate configuration, scoped credentials, legacy metadata absence, hidden-root startup, and all unfinished owned work. Include page boundaries, filtered-empty pages, background/waiting/blocked tasks, queued writes, competing admission, cancelled/uncertain admission, joined switch, stale callbacks, and shutdown while waits remain active. Hold candidate acquisition while proving that the source can still observe and submit. Inject acquisition/cancellation/known pre-commit failures and require the source to remain usable. Cross the selection commit point and prove truthful cancellation outcomes, mandatory cleanup, and fatal handling of a critical cleanup failure. Startup checks must allow native bookkeeping while proving no model/cwd/agent substitution, history erasure, input resubmission, or new dispatch before validation. Preserve all 64 baseline cases and their original deadlines. Exact cases and signatures belong to Gate 3, not this draft.

P6, manual real-TTY, and full original Product acceptance remain incomplete. This feature does not claim a fix. No live evaluation, user store, credential file, server endpoint, or `.env` content was inspected by this worker.

## Self-review and next gate

The original self-review did not catch the early-detach switch defect. Independent review requested changes. The revised design subsequently passed parent and independent review. The new switch keeps the source usable until commit and makes the post-commit outcome explicit. The startup amendment replaces the manual raw-document resolver with one paused native Harness and public agent/snapshot checks. Model/auth scope otherwise remains bounded and unchanged. The original failed run and the separately corrected 65-case fixture baseline are both retained.

Revised self-review and the subsequent parent/independent PASS cover the requested design changes and retained baseline evidence, not feature runtime correctness.

[Program Design](03-program-design.md) is the separately authorized next gate. It needs its own parent review. Gate 4, feature code, the configuration example, and feature tests remain unauthorized. No further baseline execution is authorized during Gate 3.

## Pinned source evidence

`D/` and `A/` retain the aliases in [native reuse](native-reuse.md). The task's own installed packages are 1.2.0. No private function below is proposed as an application dependency.

- Conversation creation, root reuse, inspection, and public handles: `D/harness/harness.js:159–165,201–250`; `D/types.d.ts:575–580,646–676,711–783,872–909`.
- Paused open and allowed bookkeeping: `D/harness/scheduler.js:129–162`; `D/harness/live.js:123–158`; `D/harness/generation.js:265–274`. Public agent resolution and saved references: `D/harness/agent.js:159–248`; `D/harness/types.d.ts:347–377,588–593`; public `snapshot` in `D/types.d.ts:824–850`. No manual raw AgentDoc resolver is selected.
- Full inspection, serialization, and admitted commit settlement: `D/harness/scheduler.js:10,24–39,1163–1170`; `D/session/session.js:154–174,503–554,653–656`.
- Fixed-composition terminal handover and tool completion, reviewed independently by the parent: `D/harness/generation.js:278–331,426–449,509–542`; `D/harness/tool.js:307–326`; `D/harness/scheduler.js:989–1009`.
- Restriction against claiming universal quiescence, reviewed independently by the parent: `D/harness/scheduler.js:674–691,1204–1244,1587–1593,1643–1663`; `D/harness/harness.js:282–301`.
- Public Models/catalog/factory contracts and full Model fields: `A/models.d.ts:135–252`; `A/models.js:67–117,517–580`; `A/types.d.ts:619–654`.
- Public empty credentials and scoped auth: `A/index.d.ts:15–20`; `A/auth/credential-store.d.ts:7`; `A/auth/types.d.ts:57–88`; `A/models.d.ts:205–210`.
- Built-in API-key auth restriction, reviewed independently by the parent: `A/auth/resolve.js:14–38`; `A/auth/helpers.js:16–28`; `A/providers/anthropic.js:16–57`; `A/api/anthropic-messages.js:183–203,843–850`. Built-in OpenAI Responses: `A/providers/openai.js:1–27`.
- Existing projection, root-only recovery, and terminal display state that must be retained or generalized: `src/application.ts:72–95,129–150,185–207,251–283,286–355`; `src/terminal.ts:62–70,118–180,196–216`.
