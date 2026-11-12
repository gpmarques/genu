# Program Design: genu terminal agent

Historical approval-time snapshot. Pending gates, planned files, and verification statements describe that checkpoint, not current progress. See [current status](00-status.md). The approved design below is unchanged.

APPROVED Gate 3 Program Design: final independent review returned APPROVE with no findings, and the user explicitly approved after the expanded proposal. Gates 1–3 are approved. Gate 4 planning is authorized for exactly one slice; implementation still requires explicit Gate 4 approval. One running genu instance per store is an operating precondition. The user deferred automatic duplicate-start protection. It is not a readiness blocker or an enforced guarantee.

The [approved amendment](02-architecture.md#approved-amendment--small-application-interface-native-composition-inside) governs historical notes. [Design It Twice](design-it-twice/comparison.md) is complete. Keep Design A with native composition inside, without another alternatives exercise.

## Files

All paths below are planned, not created by this draft. The Application is a Module with a small caller contract, its Interface. Its internal code is the Implementation. The Interface is the Seam where callers and tests exercise it.

### Source

- `src/chat.mjs`: foreground host bootstrap. Read configuration, configure native providers/models and registry/CodingTools, directly open native SQLite under the one-instance-per-store precondition, transfer resources to Application, run Terminal, and own final shutdown.
- `src/application.mjs`: the deep Application Module. Own root retrieval, saved configuration, native environments/progress/recovery, attachments, projection, receipt reconciliation, and cleanup. Keep private helpers here until a verified need requires splitting them.
- `src/terminal.mjs`: terminal Client. Own Inquirer/readline input, prompt cancellation, signals, labels/colors, replacement-aware rendering, and per-Client printed offsets. No native Harness or Storage access.

### Verification

- `test/application.test.mjs`: native-fixture checks through the Application Interface, including two logical Clients and SQLite reopen.
- `test/terminal.test.mjs`: terminal input/rendering/quit checks with Node streams and child processes, without a new terminal framework.
- `test/acceptance.test.mjs`: explicitly selected real local-model/tool/terminal checks for the six Product scenarios, with deadlines and diagnostic capture.
- `test/fixtures/provider.mjs`: newly authored deterministic Adapter at Pi AI's existing provider Interface. Script partial states, busy runs, failures, and provider cancellation without copying demo fixtures.
- `test/fixtures/reopen.mjs`: child-process driver for genuine native SQLite close/crash/reopen checks. It uses fresh temporary state and the same Application Interface.

### Configuration and documentation

- `package.json`, `package-lock.json`: JavaScript ESM, Node `>=24`, npm, exact Pi AI/pi-durable/Chord `1.2.0`, and Inquirer `5.1.7`. Planned scripts: `chat:resume:llama`, `test` using `node --test test/application.test.mjs test/terminal.test.mjs`, and explicit `test:acceptance`.
- `.nvmrc`, `.gitignore`: Node 24 selection and exclusion of dependencies, local state, environment files, and generated test output.
- `README.md`: command, environment variable names, fresh genu state, tool permissions, resume semantics, verification commands, and unresolved limits. Retain optional local `.env` loading with Node's native support. State that a second independent process against the same state is unsupported and NOT automatically blocked. Multiple Clients attached to one Application are different. Do not claim protection or data safety under independent concurrent runtimes. Preserve applicable dependency notices/provenance in README and distributed native packages as required. A separate notices file needs an actual distribution requirement. No demo-source permission or source/test/driver/prose copying is assumed.

No additional runtime/configuration files, startup guards, platform restrictions, or dependencies are planned. Plan/status updates remain gate bookkeeping, not runtime work in this file list.

## Types & signatures

This notation describes proposed genu names in JavaScript with JSDoc, not TypeScript source. Native names retain their installed meanings: `Models`, `Registry`, `Storage`, `AgentChange`, `ConversationId`, `EntryId`, `TaskId`, `SettledSubmissionRecord`, and Chord `Context`.

```ts
// Host-only construction. Operate only one running genu instance per store.
openApplication(configuration: {
  models: Models; registry: Registry; storage: Storage; agent: AgentChange;
}, context: Context): Promise<Application>;
Application.defaultConversationId: ConversationId;
Application.attach(id: ConversationId, observe: (view: View) => void,
                   context: Context): Promise<Attachment>;
Application.close(context: Context): Promise<void>;

Attachment.conversationId: ConversationId;
Attachment.closed: Promise<{ reason: "detached" | "observer_failed" | "host_closed" | "failed";
                             error?: Error }>;
Attachment.submit(input: { text: string; requestId: string;
                           whenBusy?: "followUp" | "steer" | "reject" },
                  context: Context): Promise<Result>;
Attachment.detach(): Promise<void>;
// Terminal-local entry, not another Application layer:
runTerminal(application: Application,
            streams: { input: NodeJS.ReadableStream; output: NodeJS.WritableStream },
            context: Context): Promise<void>;

type Answer = { entryId: EntryId; taskId: TaskId; text: string };
type ToolActivity = { key: string; name: string; state: string; output: string };
type View = {
  initial: boolean; revision: number; pending: boolean;
  response?: { taskId: TaskId; thinking: string; text: string;
               tools: readonly ToolActivity[] };
  completed?: Answer;
  problem?: { code: string; message: string };
};
type Result = { receipt: SettledSubmissionRecord; answer?: Answer };
```

### Host and dependency contract

- Host bootstrap configures Pi AI providers/models, then pi-durable registry/CodingTools. `CHAT_DATA_DIR` names a directory. Default `stateDir` is `<genu-project>/.genu`. Resolve it once, then open `<stateDir>/state.sqlite`. Never use the demo default. `LLAMA_BASE_URL` overrides the recorded `http://127.0.0.1:8080/v1` baseline. Preserve alias `qwen3.5-0.8b-bf16`, context 16384, maxTokens 2048, and `reasoning: false`. These are Application configuration, not generic SDK defaults. Do not change generation settings to induce thinking.
- Compose native `createProvider` with `baseUrl`, baseline `models`, `api: openAICompletionsApi()`, and `auth.apiKey: { name, resolve }`. The native resolver takes `{ctx, credential, signal}` and returns `Promise<AuthResult | undefined>`. The host's resolver supplies `{auth: {apiKey: effectiveKey}}`. Use the actual nonempty `LLAMA_API_KEY`, or proposed non-secret `genu-local-no-auth` only when that value is absent/empty. Completions otherwise rejects a missing key before I/O. The placeholder grants no authenticated access. An authenticated server still needs its real configured key. Keep keys in host runtime auth configuration, never durable AgentChange or diagnostics. Built-in `openaiProvider()` remains Responses-only and is not substituted.
- Bootstrap directly calls `openNodeSqliteStorage` under the native one-runtime-owner-per-store operating precondition. Automatic duplicate-process prevention is deferred. No guard is acquired, passed, or released. Another independent process against the same state is unsupported and is not automatically refused. This does not restrict multiple Clients sharing one Application/Harness.
- `openApplication` takes ownership of Storage at invocation, including failed/cancelled opening. It creates one native Harness. `HarnessOptions.env` reuses `new NodeExecutionEnv({cwd})` by saved cwd. Before progress, check saved model/registry availability and that cwd exists as a directory. Never overwrite saved configuration. Models/Registry remain host-owned. The host Context must never be a prompt/Client Context. Keep it alive until shutdown.
- Orchestration/projection are in-process. Native MemoryStorage/SQLite and ExecutionEnv are local-substitutable Seams. Accepted Storage implementations require repeat-safe close. This is confirmed for native Node SQLite and MemoryStorage only, not arbitrary Storage. External provider I/O uses Pi AI's native Interface and fixture Adapter. No new ports or pass-through managers. Production uses SQLite and host-user filesystem/process permissions, not a sandbox.
- Pi-durable owns durable execution and Conversations. Pi AI owns Models/providers. Chord owns Context. The separate coding-agent SDK's AgentSession is not inserted. No SDK extension interoperability or duplicate agent/persistence loop is assumed.

### Client contract and errors

- `attach` retrieves an existing explicit native Conversation ID, or rejects `ConversationNotFound`. The host creates/retrieves only the default root initially. It registers observation and delivers one initial full snapshot before resolving. Joining an active Conversation never reopens Harness or reruns recovery. Each attachment has separate observation and display state.
- Observer callbacks are synchronous, render-only, and must return promptly, without Promises or reentrant lifecycle calls. A throw fails/detaches that Client and resolves `closed` with `observer_failed`. If the initial observer throws, attach rejects after cleanup. Later failures use `closed`. Discovered recovery problems also appear in `View.problem`. Fatal native failures terminate affected attachments. Native `onReport` alone is not a fatality signal. Private attachment-child cancellation detaches only that attachment. Cancellation of a borrowed shared parent reaches all children derived from it.
- Submit requires nonempty text and a nonempty request ID. The Client generates a UUID once per input and keeps the exact text/busy policy for any explicit retry. IDs are scoped to the Conversation, not User identity. Native deduplication does not prove equality of reused content. The caller must not reuse an ID for changed input. No automatic retry or resubmission occurs, including reopen.
- Default busy behavior is native `followUp`. Expose native `steer`/`reject` without an application queue. Several inputs can share an answer. A successful input receipt includes its reconciled persisted answer. `unanswered` returns an unsuccessful receipt with no answer, never a successful empty response. A missing referenced answer is `ReconciliationFailed`, not success.
- Invalid input and closed attachments reject before native admission. `ConversationBusy` preserves native rejection. Cancellation/native failure during admission can leave admission uncertain: return a proposed `AdmissionUncertain` error with request ID/cause, not a non-admission claim. After known admission, wait cancellation reports the submission ID/request ID and cancels only that Client's wait. Detach cancels all its waits/observation, not admitted input. `closed` distinguishes detach, observer failure, host closure, and fatal failure. Native errors retain their cause.

### Projection and lifetime invariants

- `View` replaces prior display state, not token deltas. `revision` increases only within one attachment. `response.taskId` is exactly native `pi.live.run.taskId`, the current generation task. `Answer.taskId` in both `View.completed` and `Result.answer` comes from `EntryRecord.byTaskId` on the receipt's referenced answer entry. Native generation appends that entry in its own task-scoped transaction, which stamps `byTaskId`. Native handover changes the live task ID for a successor generation. Tool-controlled termination references the assistant entry written by that same generation. Never derive final identity from the current live task or equal text. Missing native attribution is `ReconciliationFailed`.
- A task ID links stream to final, not individual retries. Replacement/removal or non-prefix text changes reset that task's display segment without a synthetic response counter. Collapse cannot erase persisted attribution. Delayed final A uses A's state even while B streams identical text. A late older result cannot regress `View.completed` or overwrite B's live display.
- Retire a non-current segment after committed native handover/termination and drained delivery/reconciliation, unless an outstanding own result can still reference it. A non-final tool-round generation does not need a receipt-final answer to retire. Keep only current/live segments and state needed by outstanding own results. If an own result's answer task is ambiguous, retain candidate segments conservatively until it resolves or cancels. Then drain its delivery/reconciliation and immediately prune obsolete segments. Clear all segments on detach. No time/age eviction or attachment-lifetime transcript cache.
- Apply the same lifetime to completed-entry deduplication IDs. Keep the current completed-entry watermark plus IDs needed by pending deliveries/own results, not an ever-growing seen-entry set. Keep a delayed A's display/deduplication state while its result is outstanding. After drain, discard obsolete IDs and text/thinking. Ignore stale completed views behind the watermark, without dropping an outstanding own result. This preserves A/B identity and repeated-current-final suppression without retaining non-final tool rounds indefinitely.
- Only actual readable model text/thinking is exposed. Opaque, redacted, or absent thinking produces no invented reasoning. Tool activity is derived from native live slots, not manual tool replay. Native history remains authoritative and is neither truncated nor copied into a second store.
- On idle initial attach, `completed` is only the latest persisted answer referenced by a successful input, selected by answer-entry order. No earlier messages/reasoning are replayed. Pending attach exposes current work without an older answer as startup replay. After initial delivery, `completed` tracks the latest confirmed answer, not a guarantee to replay every intermediate answer missed by collapsed watches. Submit results reconcile each caller's own receipts.
- Serialize each attachment's asynchronous reads/reconciliation before synchronous delivery. Capture `watch.value` before starting its listener. Build the initial snapshot from that frame, accepting successful-answer references only when their answer is visible in that frame. Native pending frames accumulate during initial reads. Deliver initial state, then start serialized queued delivery. Reconcile receipts on the same attachment lane. Suppress older partials for a task with a confirmed final. Distinct successor task IDs remain visible. Terminal uses final entry IDs and the attributed task's printed state, not current text equality.
- Contexts supplied by callers are borrowed. Create a private attachment child with Chord `withCancel(borrowedParent)`. Keep its returned `cancel` handle private. Each submit/wait creates its own `withCancel(withAbortSignal(attachmentChild.context.abortSignal, borrowedWaitContext))`. This preserves wait-caller values and combines both cancellation sources. Only returned private handles are cancelled. Never cancel supplied/shared parents. Register attachment-abort handling once. Remove explicit abort/listener registrations on completion and detach. Cancel finished private wait children in `finally` and drop references. Native `AbortSignal.any` composition has no invented disposal method.
- Detach is idempotent. Close delivery admission first, cancel the private attachment child and its private wait children, stop its watch, then join internal callback/read tasks. No later observer callback occurs. Native stop alone is non-joining. Derive mandatory cleanup separately with `withoutAbortSignal`, never from an active Client wait. Application close seals operations, detaches Clients, joins/closes Harness, and cleans environments. Bootstrap owns foreground exit and reports cleanup failures. No last-Client reference-count shutdown. Preserve the original error plus independent cleanup errors.

### Caller sketch

These calls omit setup bodies. Bootstrap opens `storage` under the one-instance-per-store operating precondition. No guard resource exists. The terminal receives the Application, not native resource handles.

```js
const application = await openApplication({ models, registry, storage, agent }, hostContext);
const client = await application.attach(application.defaultConversationId, render, clientContext);
const result = await client.submit({ text, requestId }, waitContext);
await client.detach();
await application.close(cleanupContext); // Host finally, not Client detach.
```

## Call stack

```text
chat host: configuration -> models -> registry/CodingTools -> native SQLite
  -> openApplication -> Harness.open -> root -> saved configuration/inspect
  -> Terminal -> attach -> watch/current state + startup reconciliation -> initial render
     -> host enables native progress once -> recovered receipt observation/waits
     -> input -> native submit/wait -> persisted answer reconciliation -> render/result
  -> foreground exit -> cancel prompt -> detach Clients -> Harness.close
     -> environment cleanup -> foreground exit
```

### Opening, joining, and input

1. Host prepares Models/Registry, then directly opens native SQLite under the documented one-instance-per-store precondition. Application opens Harness without progress, gets root using native creation configuration only when absent, checks saved configuration, and inspects unfinished work. It returns without waiting for recovery completion. Unknown/missing saved dependencies fail before any model/tool progress.
2. First successful attach establishes its watch and initial state before the host enables progress. Pending receipts are reacquired, never submitted again. Progress/waits belong to the host, so detaching the initial Client does not strand work. Scheduling is Session-wide. Later attachments only join current state. No complete-submission mutex is added.
3. Application reads receipts/history through native operations. It selects startup answers by successful input references, not submission admission order or arbitrary final transcript entries. For each live completion it reconciles the persisted answer and receipt, including tool-controlled final answers, before exposing success.
4. Terminal accepts one foreground input at a time, while Application permits concurrent logical Clients under native busy policies. Terminal keeps only live/required per-task printed state and bounded-by-outstanding-work deduplication state in memory. After committed handover/termination, drain callbacks/reconciliation and retire unneeded segments. Submit results and watch output use the same task-attributed display state.
5. If recovery settles `unanswered` or inspection discovers blocked work, expose the problem/receipt without declaring recovery complete or resubmitting. The acceptance driver, not a new application timer, enforces its deadline. A follow-up cannot erase failure evidence.

### Cancellation and cleanup

1. Pending prompt: Terminal passes its prompt AbortSignal in Inquirer's own context, not a Chord Context. Abort it, await prompt rejection/cleanup, or close/join the piped readline reader. Remove signal handlers and stop input. Cancelling the private attachment child only detaches that Client; a borrowed shared parent's cancellation reaches all of its children. SIGINT/SIGTERM, `/quit`, or EOF in the foreground executable returns control to host `finally` for closure.
2. Partial opening: before Application invocation, bootstrap closes opened Storage itself. After transfer, Application owns cleanup. Once Harness returns, root/configuration/cancellation failure closes that Harness. If `Harness.open` rejects, always attempt selected `storage.close(withoutAbortSignal(hostContext))`, even after native internal cleanup. Node SQLite memoizes its close promise and MemoryStorage repeats its closed assignment. Repeated close is therefore safe for these selected implementations and can expose a rejected close promise. No custom once-close wrapper is needed. Preserve the opening error and cleanup error, using AggregateError when both exist.
3. Native close signals/joins task invocations before Storage closes. Keep execution environments alive until the join finishes. Application then awaits `NodeExecutionEnv.cleanup(withoutAbortSignal(hostContext))`. Continue independent cleanup after errors and preserve primary/cleanup failures. Bootstrap waits for owned-resource cleanup before reporting foreground exit. Failed or uncertain cleanup is not reported as successful closure. No guard resource is released.
4. Watch cancellation stops future delivery admission before freeing resources. Application joins its own outstanding callback/read tasks because native `stop()` is not a join. Renderer errors cannot call durable abort or shared close. No callback can access closed Storage.
5. Close preserves unfinished durable work for a later reopen. Recovery can regenerate model output. There is no exact-token continuation, independently running background application, or exactly-once external-tool-effect promise.

## Test plan

Use Node `node:test` and `node:assert/strict`. Run deterministic tests through the same Interface as Clients. No tests ran for this draft. Fixture timings prove orchestration, not real model/tool behavior. For every sequential persistence/crash/reopen case, await the prior test-owned Node host's confirmed process exit before reopening its state. This is test process control, not a PID/lock protocol. Do not open that store concurrently to test deferred protection.

### Deterministic native-fixture checks

- `shared-conversation-and-busy-policy`: two logical Clients share ID/state and submit distinct inputs through one Harness. Check native followUp/steer/reject behavior, grouped-answer receipt references, request-ID deduplication, and the documented immutable-input responsibility. Do not assert one answer per input.
- `detach-render-and-wait-isolation`: A and B borrow the SAME parent Context. Detach A while B observes/submits. Check the parent remains uncancelled, B finishes, A receives no later callback, and admitted input survives. Separately cancel a wait caller, throw in A's renderer, and cancel the shared parent. Check private-child scopes, registration cleanup, and end reasons without treating local cancellation as durable abort.
- `initial-active-replaced-collapsed-final`: cover fresh/idle/pending/active attach, readable/no/opaque/redacted thinking, replacement/removal, and collapsed frames. Include `successive-identical-answers-delayed-final`: hold A's reconciliation, start B with identical text, then release A. Completion views/results attribute each to its own task. A cannot overwrite B's live offsets. Include `nonfinal-tool-rounds-and-delayed-final`: several committed non-final handovers precede delayed A and active B. Assert no obsolete thinking/tool text replays, correct final attribution, and one display per answer through settle/cancel/detach. Test observable output, not private maps or new debug hooks.
- `sqlite-reopen-and-failures`: fresh temporary SQLite across child processes preserves default ID/context and unfinished receipts. Check `unanswered`, missing saved model/cwd, unknown Conversation, native fatal failure, input/submission admission uncertainty, retry with unchanged request ID, and explicit missing-answer failure.
- `opening-and-shutdown-order`: inject failures at native dependency Seams. Check no progress before initial observation, cancelled opening/partial acquisition cleanup, non-joining watch stop, environment lifetime, idempotent close, and primary/cleanup errors. Automatic competing-host prevention is out of scope, not a pending test requirement.

### Real acceptance: all six Product scenarios

1. `P1-default-start`: run `npm run chat:resume:llama` in fresh genu-only state. Check no sign-in/picker, a completed answer, stable default identity on reopen, and untouched demo state.
2. `P2-readable-stream` and `P3-no-readable-thinking`: use the existing local model/server without generation-setting changes. P2 requires at least two timestamped, strictly growing readable-thinking snapshots while generation remains active, followed by at least two growing answer snapshots before settlement. One whole-thinking reveal before the answer fails. P3 requires incremental answer output without invented or opaque/redacted thinking. Final-only output fails streaming.
3. `P4-last-answer-and-context`: complete at least three distinct turns, quit, reopen. Check exactly the latest completed answer once, no prior messages/reasoning, and a context-dependent follow-up.
4. `P5-interruption-recovery`: interrupt after live response starts and before settlement. Confirm that the prior test-owned host process ended, then reopen without submitting. Require the same persisted input identity, completed answer without duplicates, and a successful follow-up within the bound below. Repeat with normal SIGINT shutdown and abrupt process termination using fresh state per case.
5. `P6-terminal-and-tools`: automate piped EOF/quit, signal handling, color environment cases, and native read/write/edit/bash on a temporary marker file. Separately record manual real-TTY input, prefixes, prompt cancellation, streaming, normal quit, and terminal restoration. An automated-only result without that manual record is not a full acceptance pass. No pseudo-terminal dependency, new tool capability, or server management.

### Recovery bound and evidence

- Proposed budgets per interruption case: setup gets 60 seconds from initial process start to the interruption point. Recovery gets 150 seconds from reopen process start to recovered persisted settlement AND final render. A separate 150-second follow-up budget starts at that recovered render and covers prompt readiness, sending the follow-up, admission, successful settlement, and final render. This needs no observation of a private native method's return. Cleanup of owned test processes gets 15 seconds after case success/failure. Every timeout is non-passing. These are verification budgets, not product latency guarantees, runtime timeout policies, or a fix for the old stall.
- Record restore -> generation request invocation -> HTTP response receipt -> readable content arrival -> persisted settlement -> final render. Restore uses native inspect. A test-only generation-hook extension records `beforeRequest`/`HookApi.taskId` and `afterResponse`. In existing fixture composition, add `onResponse` through the native provider/API options Seam. Confirmed forwarding is Models.applyAuth -> provider dispatch -> Completions streamSimple -> buildBaseOptions -> onResponse. It proves HTTP response receipt, not first body byte. Record readable content arrival from snapshots. No new transport tracer or production public option is needed.
- Task association for HTTP observations is valid only in serial acceptance requests. Permit exactly one unresolved request interval from `beforeRequest` until response completion or confirmed cancellation/join. Before the next interval, drain its callbacks. Associate observations with that test-owned interval, never a global current-task variable. Overlap, late ambiguous callbacks, or concurrent attribution make evidence non-passing. Multi-Client concurrency tests retain native receipt/entry identity checks without claiming HTTP task attribution. Missing stage evidence or a restart banner/server-health inference is also non-passing.
- Timeouts, `unanswered`, error-only terminal output, manual resubmission, duplicated completion, or absent follow-up fail acceptance. Regenerated wording is allowed. Preserve diagnostic output while excluding credentials and unnecessary private content.
- Keep the user-managed model server untouched. Clean only test-owned processes/directories/resources. Memory/fake provider success cannot replace real SQLite reopen, tools, terminal, or real thinking/answer streaming evidence.

## Least confident decisions

1. Automatic duplicate-start protection is deferred at the user's request. The [local guard preflight](local-startup-guard-preflight.md) is parked reference, not a design blocker or research task. No guard, database flag, platform restriction, or dependency is adopted. One runtime owner per store remains an operating precondition. The deferral does not make independent concurrent owners safe.
2. Stable native task attribution now links live and final state. Tests must still prove delayed identical answers, handover, tool termination, collapse, and replacement. Do not infer final identity from text, an attempt number, or the live task at reconciliation time.
3. Native provider composition and onResponse forwarding are confirmed by the focused review. Application-owned endpoint/model/auth configuration is now specified above. The placeholder's inability to authenticate and the serial-only HTTP association need explicit verification. Neither source confirmation nor the placeholder proves real server compatibility.
4. The 150-second recovery stall has no verified cause/fix. The proposed deadline is deliberately falsifiable. If resolution requires dependencies, hosting, storage, native-core/version, or scope changes, report the finding for Architecture approval rather than silently changing this design.
5. Depth is behavior hidden per caller obligation. Leverage is shared coordination behind attach/submit/detach. Locality keeps native interpretation in Application and display in Terminal. Deleting Application duplicates ordering/recovery/reconciliation in every Client. A separate projection manager or public scope callback adds no verified capability, so neither is planned.

### Pinned evidence and pass limits

Evidence reused: [source evidence](source-evidence.md), [preflight](program-design-preflight.md), [native storage audit](distributed-ownership-preflight.md), and [Interface/amendment reviews](design-it-twice/review.md). Historical gate notes do not override current approvals.

`D` is installed `@earendil-works/pi-durable`, `C` is adjacent `@earendil-works/chord`, and `A` is adjacent `@earendil-works/pi-ai`, all 1.2.0. Base: `<reference-worktree>/node_modules/`, using the neutral read-only checkout alias defined in [source evidence](source-evidence.md#scope-and-provenance-of-this-audit). The revision reused the [first-draft review](gate3-review.md) and made one bounded source pass, not a demo audit:

- `D/dist/harness/types.d.ts:23–48,343–400,519–545,588–658,674–703`: submissions, Registry/agent configuration, environment/reporting, progress/reacquisition, and generation hooks. Hooks expose task identity, not a native generation UUID.
- `D/dist/types.d.ts:294–314,329–367`, `dist/session/transaction.js:158–170`, `dist/harness/generation.js:425–445,509–523,539–560`: receipt answer ID -> answer `byTaskId`, task-scoped entry stamping, final settlement, tool termination, and run handover. Existing `live.d.ts:82–99` exposes the matching live task ID. No response counters or guessed text-based attribution.
- `D/dist/session/observation.js:143–276`: explicit initial value, serialized bounded frames, collapsed replacement, and non-joining stop. `D/dist/session/session.js:306–357` plus `D/dist/harness/harness.js:324–331`: close/storage ordering and native failed-open cleanup attempt. Earlier `Harness.open` preconditions remain covered by existing source evidence, not a new audit.
- `C/dist/context/index.js:53–68,74–89`: `withAbortSignal`, `withoutAbortSignal`, `withCancel`, and wait-listener cleanup. `D/dist/storage/sqlite/storage.js:388–401`, `sqlite/node.js:133–145`, `storage/memory.js:514–516`: selected repeat-safe close paths. Existing `env/node.d.ts:4–17,53` and `@inquirer/type/dist/inquirer.d.ts:37–44` retain environment/prompt contracts.
- `A/dist/models.d.ts:211–252`, `models.js:422–460,603–604`, `api/openai-completions.js:34–39,191–203,518–564`, `api/simple-options.js:18–40`: focused-review confirmation of native composition, full onResponse forwarding, HTTP-response receipt, model baseUrl, and missing-key rejection. `A/dist/auth/types.d.ts:170–198,236–243` confirms `auth.apiKey` and its resolver/result shape. `providers/openai.{d.ts,js}:1–35` remains Responses-only.

The [focused re-review](gate3-review.md#focused-re-review--five-findings-closed) closes the original five findings at design level. This revision specifies retirement and incorporates its provider facts, without claiming runtime proof. No imports, tests, model/server/database calls, runtime experiments, installs, source copying, or new infrastructure were used. Automatic duplicate-start protection is deferred, not a readiness blocker. Input/submission admission uncertainty remains specified separately. The recovery stall remains an unproved acceptance risk. Final independent review approved design readiness, and the user explicitly approved Gate 3. Gate 4's single-slice plan still requires approval before implementation.
