# Architecture: genu terminal agent

Historical approval record. Gate and verification statements describe their recorded checkpoints, not current progress. See [current status](00-status.md). Approved decisions remain in force unless a later decision supersedes them.

**Gate 2 — APPROVED: Design A application Interface amendment.** The user selected **“Approve Gate 2 and continue to Gate 3 (Recommended)”** after the approval packet. Approval was recorded **2026-11-06 21:00:40 -0300**; the exact time of the earlier user response was not independently established. The original **2026-10-29** baseline approval is preserved. Gate 1 remains approved; Gate 3 is in progress and Gate 4 is unstarted. See [current status](00-status.md).

The user first confirmed Design A's direction, then separately approved Gate 2. The [comparison](design-it-twice/comparison.md) and [independent reviews](design-it-twice/review.md) received APPROVE with no findings. This approves Architecture and authorizes Program Design—not implementation, new infrastructure/dependencies, or a claim of runtime correctness.

## Approved amendment — small Application Interface, native composition inside

### Application and Clients

- Keep one deep **Application Module**: Clients attach to an explicitly identified Conversation, observe projected state, submit input, and detach. Multiple logical Clients may share that same saved Conversation through one application-owned Harness/store. No wrappers around every native object or extra public scoped-callback layer. Exact signatures, request-ID responsibilities, and error/callback contracts remain unapproved Program Design details.
- Initial scope remains only the existing foreground terminal/default-Conversation experience. Multiple-Client support is an Interface requirement, not permission to build other Clients, accounts, authentication, transports, a server, or conversation-management commands. Native task ownership is not User identity.
- The host owns initialization, native progress/recovery, Storage/Harness, saved execution environments, and shutdown. Each Client owns input/presentation and its own observation/waiting/display state; it receives no live Harness/Storage handle. Joining active work does not reopen the host or rerun recovery.
- Client detach, wait cancellation, or rendering failure must not withdraw admitted durable input, close the host, or stop another Client's work. Fatal native runtime/storage failures remain distinct and observable. In the initial deployment, whole-application terminal exit still closes the host; detachment is not application shutdown or durable abort.
- Retain native busy-input policies and possible shared/grouped answers, without a new scheduler or a promise of independent simultaneous generations or one answer per input. Retain initial full-state handling, response replacement/collapsed-update handling, and persisted-final reconciliation from the baseline Flow and comparison; rendering/deduplication remains per Client.
### Native composition and retained constraints

- Compose Pi AI providers/models, pi-durable registry/CodingTools/Storage/Harness/Conversations, and Chord Context directly inside the Application. The separate coding-agent SDK's AgentSession owns a different execution/lifetime model; do not add its agent loop or assume SDK extension interoperability. Reuse helpers only where compatibility is established.
- Initialization follows the existing Flow: configure models and registry/CodingTools, open native Storage/Harness, create/retrieve the Conversation, establish observation/initial state, then enable progress or submit. **User-requested deferral:** automatic duplicate-process prevention is out of current scope. One running genu instance per store is an operating precondition, not an automatically enforced guarantee. Do not add a DB flag or OS guard. This supersedes historical automatic-admission tasks, without making independent concurrent runtime owners safe or adopting any OS-only restriction.
- Distinguish multiple Clients from competing runtime owners: multiple attachments may share one host, not open competing Harnesses. No active-active/distributed-runtime guarantee, guard, backend, or platform is selected; the superseded infrastructure menu is not resumed.
- Preserve all six [approved Product checks](01-product.md), fresh independent state, exact baseline stack, and no-copy/source-provenance constraints below. **Partial-open/shutdown/callback cleanup sequencing remains a Program Design obligation; the unknown-cause 150-second recovery stall remains an acceptance blocker.** Approval retains these requirements; it does not claim they are implemented or verified. Any necessary change to dependencies, hosting, storage, native-core/version, or scope must return for Architecture approval.

The historical baseline from `## Fit` onward is preserved unchanged; the amendment above has been reviewed and explicitly approved. Gate 3 planning is authorized, but Gate 3 itself is not approved and Gate 4/implementation remain unauthorized. No new research or runtime verification is claimed by this approval record.

## Fit

- Fresh, newly authored integration around pinned Pi packages; the demo is read-only behavior evidence, not reusable application source. Preserve the [approved Product](01-product.md) and [glossary](../../../CONTEXT.md). No demo modules, tests, or tutorial text will be copied/adapted; dependency MIT declarations do not grant demo permission. [E]
- Recommend the unchanged baseline: Node **>=24**, npm, JavaScript ESM; `@earendil-works/pi-durable`, `pi-ai`, and `chord` **1.2.0**, `@inquirer/input` **5.1.7**. No TypeScript/Bun migration, upgrade, or tutorial-provider product modes. The sole client remains `npm run chat:resume:llama`. [E]
- One terminal process hosts the application. No separately running application, HTTP service, second client, accounts/authentication, conversation-management UI, migration, or new tool capability.

### Modules and ownership

| Module | Owns | Does not expose or duplicate |
| --- | --- | --- |
| **Application** — one deep module | Native resource lifetime, provider/tool composition, saved execution environment, default conversation, submission/recovery sequencing, ordered observation and persisted-final reconciliation. | Clients do not receive Harness/storage/checkpoint internals or need to interpret `pi.live`. No custom scheduler, transcript store, token reducer, or account model. |
| **Terminal client** | Input, `you>`/`thinking>`/`agent>` rendering, ANSI/TTY/piped-input behavior, quit/signals, and display deduplication. Requests application closure on exit. | No native conversation selection, recovery sequencing, database access, or agent configuration logic. |
| **Native packages** — existing dependencies, not another genu layer | Harness/Session, registry/CodingTools, provider access, durable tasks/submissions, SQLite, committed full-state watches, and native replay policy. | No genu services/repositories/managers/event bus around each native handle. |

Review sketch — all application work lives in the terminal process; this is not a deployment tier diagram:

```text
Terminal client      input / ANSI / display deduplication
       ↕              input, current-response views, close
Application module   resource order / root / recovery / final reconciliation
       ↕              native operations kept inside the module
Pi packages          agent + tasks + watches → fresh local SQLite
```

The application interface should let a client open the default conversation, observe its current response and outcome, send input, and close. This is a capability description, **not Gate 3 signatures**. One application lifetime owns the resources; a client must release it. Future clients replace terminal presentation without copying agent/recovery behavior; none is built now.

The application interprets native state into a small current-response view: response identity/replacement, readable supplied thinking, answer, existing tool activity, and outcome. It filters opaque/redacted thinking and selects the startup answer. The terminal decides how to print snapshots, handle restarted/replaced text, and avoid printing an already displayed final answer twice. This separates native interpretation/reconciliation from presentation; it is not an invented token-event protocol. [E,W]

**Attachment is not ownership by name:** the reference's support `attach` creates terminal input/signals; it is not a native Harness terminal attachment. Native `env` supplies `NodeExecutionEnv` for tools/sections from saved cwd, not Inquirer/stdin rendering. The application owns reused execution environments and their explicit cleanup (which kills tracked subprocesses); the terminal owns its prompt/readline/controller and signal registrations. Prompt cancellation and application closure are distinct from durable work abortion. Clients need not provide a Pi execution environment or wire its cleanup. Native Session shutdown closes Storage, but does not own the prompt controller, signal listeners, or cached environment cleanup. [T,R]

### Alternatives, depth, and deletion test

| Simple arrangement | Benefit | Cost / decision |
| --- | --- | --- |
| **A: Native handles/setup exposed to terminal** | Fewest application abstractions; direct package use. | The terminal must know store ownership, root setup, watch-before-progress, receipt reacquisition, restart state, reconciliation, and close order. A replacement client repeats that knowledge. Reject for this verified need. |
| **B: One deep application module + terminal client** | Localizes those ordering/resource invariants behind one small interface. Uses native handles internally. | A small amount of response projection and lifecycle policy must be newly authored. **Recommend.** No per-method wrappers or speculative client framework. |

**Small-interface test:** callers should not scan conversations/submissions, coordinate watches with scheduling, or choose checkpoint behavior. Those are hidden implementation details, not client options. **Deletion test:** deleting the application module would move these invariants into every client; deleting a hypothetical repository/provider-manager wrapper would remove only forwarding. Keep the former; do not create the latter. SQLite/provider substitution for later verification can use private native seams, not new public plugin interfaces.

## Endpoints

**None.** The terminal calls the in-process application. Outbound model requests use the local user-managed llama.cpp endpoint; genu does not host a server.

## Data

- Fresh genu-owned local SQLite state, separate from demo paths; no migration or demo database access. Use `openNodeSqliteStorage` and native Harness/Session operations, not direct application SQL or parallel persistence. [E,S]
- Use **`Harness.root` as the single default conversation**. In 1.2.0 it atomically creates reserved conversation **1**, ownerless, with agent/init when absent and returns that same root thereafter; existing-root calls do **not** reapply creation configuration. Initialize the local provider/model/cwd once; validate that saved configuration can run before enabling progress. This removes demo latest/pending/newest-conversation selection heuristics, without adding an ID registry. [R]
- Native state owns conversation entries/context, `pi.agent`, `pi.provider`, `pi.live`, `pi.inbox`, task checkpoints, and submission receipts. Numeric conversation identity, provider session identity, and per-input deduplication keys are different concepts. Native task ownership describes work relationships, **not Users**. No User/Conversation tables, custom history, recovery journal, or persisted UI cursor. [E]
- Pending work: inspect native live tasks/unsettled submissions, filter to the root, and reacquire existing submissions by ID. Normal replay: use native root receipts/history to select the latest persisted answer referenced by a successfully answered input, then read that AssistantEntry. Submission scans have no input-type filter and order by admission ID, **not completion**; filter past writes and select by persisted answer-entry order. An unreferenced intermediate tool-call response or `unanswered` receipt is not a completed answer; native tool-controlled termination can legitimately make a tool-calling AssistantEntry the receipt's answer. Prior model context stays native and is not reconstructed from terminal output. [Q,W]
- **One live application/runtime owns one store.** Native SQLite transactions are not scheduler exclusivity: 1.2.0 explicitly supplies no cross-process locking. Preserve fail-fast local single-owner admission before opening the store; refuse a concurrent client for the same store. Exact local guard and crash/stale-owner handling belong in Gate 3, must be newly authored, and must not reclaim a live owner's store. Concurrent runtimes, multiple hosts, network/shared stores, and distributed locking are unsupported; do not copy the demo PID guard or treat it as a robust lock. [S,E]

## Flow

### Open: common setup, then choose pending versus completed

1. Application obtains local store ownership, composes pinned provider/registry with existing CodingTools, opens native SQLite/Harness, and supplies an execution environment following saved cwd. No progress-seeking call yet. [E,R]
2. Obtain/create the root, validate its resolved agent/environment, inspect pending work, and attach the root's native full-state watch. Explicitly process `watch.value` (start does not deliver it automatically) and start observation **before** enabling progress. Read-only views do not start the scheduler; even waiting on a completed receipt does. [R,W]
3. **Fresh root:** no prior completed answer and no pending work; accept terminal input.
4. **Normal reopen, no pending work:** select only the latest completed answer, expose it for one startup display, omit reasoning and all earlier history, then accept input. Watch attachment is not history replay. Context remains available to the next provider request. [Q,W]
5. **Pending reopen:** reconnect existing receipts/tasks and observe the selected work, then enable native scheduling and wait for its outcome. Do **not** submit the user's input again or replay an older completed answer as recovery. `resume()` schedules the entire Session, not just the watched root. The fresh store contains no unrelated application conversations; ownership is not a scheduling filter. [H]
6. After recovery actually completes, reconcile against the referenced persisted final answer and permit follow-up. Native `unanswered`, blocked work, or a timeout is diagnosable failure, **not** successful recovery. Interrupted requests may regenerate; no exact-token or identical-wording guarantee. [H,Q]

### New input → live response → final

1. Terminal interprets input/quit locally. For input, application ensures observation is active, durably submits once with a native per-input deduplication key, and waits on that receipt. One foreground input is handled at a time; no new queuing UI. [E,H]
2. Application consumes committed full-state views, including generation/run changes, replacement/removal, and current message, rather than accumulating token deltas. Attempt counters alone are not unique response identities. Terminal renders incremental readable thinking when supplied, then answer; absent readable thinking needs no synthetic stage. Existing tool activity remains visible as appropriate. [E,W]
3. Watches have bounded pending frames and can collapse to the newest full view. At successful settlement the application coordinates any in-flight watch callback with persisted-answer reconciliation, and the terminal prints only what has not already been displayed; stopping the watch alone does not serialize an active callback. Watch delivery alone is not final-answer authority. [W,Q]

### Quit / interrupt / close

- Stop accepting input; terminal signals request application closure, **not** `Conversation.abort`. Stop/dispose observation, close/join native Harness work and storage, release owned execution-environment resources, then release local ownership. Native watch stop drops queued frames but does not join an active listener: the application must also prevent late observation callbacks from accessing released resources. Cleanup must cover partial setup/failure. The exact attachment/cleanup sequencing is a Gate 3 obligation against the native lifecycle. [H,E]
- Close cancels/joins current invocations without durably aborting unfinished tasks; reopening reconciles surviving running tasks to pending with checkpoints. Work does not continue in an independently hosted process while the client is closed. A wait's cancellation alone does not cancel durable work. [H]
- Coding tools retain native replay policies. No exactly-once external side-effect promise, manual replay of tool calls, custom retry loop, or stronger sandbox/approval capability is introduced. [E,H]

## External

- **Local user-managed llama.cpp:** retain the baseline OpenAI-compatible Pi AI integration. No server launch, model download, hosting, or credentials/account system is added by genu.
- **Environment names only:** retain `LLAMA_BASE_URL`, optional `LLAMA_API_KEY`, and `CHAT_DATA_DIR` (with a fresh genu default, never the demo default); the terminal respects `NO_COLOR`, `FORCE_COLOR`, and `TERM`. Preserve the command's endpoint-selection behavior and optional local `.env` loading, without reading secrets here. `OPENAI_MODEL`/`OPENAI_API_KEY` and faux-provider tutorial branches are not additional v1 product modes. [T,E]
- **Pinned libraries:** Pi Durable/Pi AI/Chord 1.2.0 and Inquirer 5.1.7; Node's SQLite adapter. Package manifests declare MIT; preserve their applicable notices/provenance in later dependency work. Demo reuse remains excluded. [E]
- Tools run with local host-user filesystem/process permissions, not a new security sandbox. Saved cwd must remain usable on reopen; state/transcripts/tool arguments may contain private content. [E]

## Least-confident decisions and diagnostic blocker

- **Required recovery is still unproven.** The reference stalled at 150 seconds with unknown cause. Root selection, fresh integration, and module separation are not evidence of a fix. No diagnosis, model run, or new runtime experiment is claimed here. [E]
- Proposed next boundary, after the relevant approval: first source/log-based diagnosis of the failed reference path and its available evidence, distinguishing receipt admission, task/checkpoint recovery, scheduler readiness, provider request/response, settlement, and display. Record unavailable evidence rather than inventing a cause. Gate 3 must define bounded real interruption/reopen fixtures, observable progress/outcome evidence, a concrete time budget, and cleanup; execution waits for the approved plan/Gate 4. Timeout fails. Do not add blind retries, silently resubmit, or count an error-only terminal outcome as completion.
- Later validation must prove **all six Product scenarios (6/6)**: default start; live supplied thinking/answer; no supplied thinking; multi-turn last-answer-only reopen/context; interrupted recovery/follow-up without duplicate completion; terminal/coding-tool parity. Mocks cannot replace real streaming/recovery evidence. No genu behavior has yet been verified.
- Local ownership/crash cleanup and the verified terminal/execution lifecycle separation need concrete cleanup design and failure verification, not new hosting or distributed hardening. If recovery requires a native-core change, dependency upgrade, different hosting, or scope change, stop and reopen Architecture approval; this proposal authorizes none of them. Raise any added dependency or material local-ownership behavior choice rather than silently deciding it.

## Pinned evidence

`E` = [source evidence](source-evidence.md), including provenance, behavior-only demo map, pinned versions, and supplied (not rerun) real-run results. `D` = read-only installed `<reference-worktree>/node_modules/@earendil-works/pi-durable` **1.2.0**, using the neutral checkout alias defined in [source evidence](source-evidence.md#scope-and-provenance-of-this-audit). Context7 failed; latest-main is not authority.

- **[R]** `D/dist/harness/harness.js:130–155,201–249`; `D/dist/harness/types.d.ts:588–658`; `D/dist/types.js:2`; `D/dist/session/transaction.js:104–106`: environment from saved cwd; atomic ownerless root reuse/initialization; public operations.
- **[Q]** `D/dist/types.d.ts:329–389,582–607,898–903`; `D/dist/harness/types.d.ts:612–621,655–658`: input receipts/answer pointers, ordered conversation-filtered scans, native context and reacquisition.
- **[W]** `D/README.md` §Watching a Conversation; `D/dist/harness/types.d.ts:634–638`; `D/dist/types.d.ts:784–793`; `D/dist/session/observation.js:171–189,207–276`; `D/dist/harness/generation.js:103–137,425–445,509–523`: initial view, serialized/bounded watch, non-joining stop, partial replacement, atomic final answer/receipt settlement, tool-controlled termination; [E] records readable-thinking filters and persisted reconciliation.
- **[H]** `D/README.md` §§Persist and Resume, Tools, Errors; `D/dist/harness/types.d.ts:640–658`; `D/dist/harness/harness.js:151–171,217–220`; `D/dist/harness/scheduler.js:129–162`: session-wide progress, reacquisition, close/recovery semantics and native replay policy.
- **[S]** `D/README.md` §Storage: SQLite WAL/`synchronous=NORMAL`, one process per storage, **no cross-process locking**. Process-crash persistence is not a power-loss durability guarantee.
- **[T]** `D/README.md` §Environment; `D/dist/env/node.d.ts:4–17,53`; `D/dist/env/index.d.ts:291–302`; `D/dist/env/node.js:1160–1164`; `D/dist/harness/types.d.ts:512–525`; `D/dist/session/session.js:306–334`: execution-environment capabilities, caller-owned shutdown cleanup, per-use environment construction, and native Storage closure. Behavior-only reference at the worktree above: `chat-support.mjs:15–24,78–88,145–155`, `terminal-input.mjs:5–57`, `cli-colors.mjs:2–4`, `chat-resume.mjs:16–23`, `package.json:11`: terminal attachment/lifetime and environment names; not source-reuse permission.
