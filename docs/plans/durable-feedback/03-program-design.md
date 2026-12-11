# Program Design: Durable feedback

[Product](01-product.md) and [Architecture](02-architecture.md) remain approved. The user approved the previous Program Design on 2026-12-05. Gate 3 reopened after Slice 2 review. The user reapproved the revised blocking-wait freshness rule and evidence on 2026-12-05. The user reapproved this Slice 3 warning delivery design on 2026-12-05 under the reapproved Product and Architecture. The compaction design, property IDs, assumption IDs, and slice plan stay unchanged.

## Files

| File | Planned change |
| --- | --- |
| `src/application.ts` | Capture and reconcile the two notice identities. Also send confirmed recovery identity for the selected opening to Host before view delivery. Keep receipt provenance on recovery problems. |
| `src/terminal.ts` | Keep the existing notice queue and deduplication. Track when the initial attachment's warning reaches the borrowed output and when its opening ends. |
| `src/chat.ts` | In Slice 3, keep the one-opening handoff in `runHost` and prefix its existing startup report when eligible. In Slice 4, change the Codemode registry predicate. |
| `README.md` | Replace the opt-in instructions with the default and opt-out. Document how saved tool choices still apply. |
| `test/application.test.ts`, `test/fixtures/reopen.ts` | Extend the disposable native recovery fixture and assert the Application view, receipts, and scope. |
| `test/terminal.test.ts` | Extend the real Terminal fixtures for notice order, native blocking waits, and slow output. |
| `test/host.test.ts` | Exercise the real source and installed startup reports with native recovery. Keep the existing launch and pseudo-terminal checks. |

Leave `src/cli.ts` unchanged. Its `startChat` calls `runHost` and uses its returned exit status. Leave `bin/genu`, `install.sh`, the manifest, the lockfile, and unrelated tests alone. No new module, dependency, persistence, test adapter, terminal control, or Stop command.

## Types and signatures

These are signatures only. Keep the existing fields and interfaces. `View.conversation.id` scopes each identity within the one Host workspace. The shared bounded entry reader is the existing `scanCodemodeEntries`, renamed to reflect both callers.

```ts
// Application: existing View fields omitted from this excerpt.
export type View = {
  recoveredInterruption?: SubmissionId;
  blockingCompactions?: readonly TaskId[];
  problem?: { code: string; message: string; startupInput?: SubmissionId };
};

export type StartupWarningKey = Readonly<{
  conversationId: ConversationId;
  firstInput: SubmissionId;
}>;
// Existing ApplicationOptions fields omitted; openApplication's signature is unchanged.
export type ApplicationOptions = {
  onStartupInterruption?: (key: StartupWarningKey) => void;
};

type StartupRun = {
  conversationId: ConversationId;
  firstInput: SubmissionId;
  inputs: ReadonlySet<SubmissionId>;
  firstPlacement: EntryId;
  pausedTail: EntryId;
  confirmed: boolean;
  round?: { generation: TaskId; assistant: EntryId; unresolved: Set<TaskId> };
};
type StoredTask = NonNullable<Awaited<ReturnType<Tx['task']>>>;

declare function scanEntryRange(tx: Tx, id: ConversationId,
  from: EntryId, through: EntryId): Promise<EntryRecord[]>;
declare function captureStartupRuns(harness: Harness, inspection: HarnessInspection,
  context: Context): Promise<Map<ConversationId, StartupRun>>;
declare function matchesInterruption(tx: Tx, run: StartupRun,
  writer: StoredTask, result: EntryRecord): Promise<boolean>;
// Inside createApplication: shares the existing Harness, not a second scheduler.
declare function reconcileStartupRound(run: StartupRun, context: Context): Promise<void>;
// Inside prepareClient: reuse the staging shape for watch and attach candidates.
declare function deliver(initial?: boolean, savedScripts?: readonly CodemodeActivity[],
  waitCandidate?: { firstInput: SubmissionId; ids: readonly TaskId[] }): Promise<void>;
// Terminal: the optional final argument to the existing runTerminal.
export type StartupWarningOutput = {
  handedOff(key: StartupWarningKey): void;
  endOpening(outcome: 'failed' | 'discarded'): void;
};
export declare function runTerminal(application: Application, streams: TerminalStreams,
  context: Context, onStop?: () => void, shellFolder?: string,
  startupWarning?: StartupWarningOutput): Promise<void>;
// Inside Terminal and its writer, respectively.
declare function appendNotice(key: string, text: string, onNativeWrite?: () => void): void;
declare function write(text: string | Uint8Array, onNativeWrite?: () => void): void;
// Inside runHost; its public signature stays unchanged.
declare function writeStartupDiagnostic(message: string): void;
```

Host supplies the callbacks. The per-call store makes the workspace implicit in `StartupWarningKey`. `startupInput` is the first receipt ID of the captured run that produced the problem, not a new error code. No new Client operation. The receipt path reads the same per-run state as the watch. It does not start a second projection or publish a notice-only view.

## Call stack

```mermaid
flowchart LR
    Host -->|opens| Application
    Harness -->|publishes| Watch
    Harness -->|settles| Receipt
    Watch -->|feeds| Application
    Receipt -->|feeds| Application
    Application -->|notifies| Terminal
    Application -->|confirms| Host
    Terminal -->|queues| Writer
    Writer -->|marks| Host
    Host -->|reports| Shell
```

- Launch: `src/chat.ts` or `bin/genu` via `src/cli.ts:startChat` → `runHost` → existing registry → `openApplication` → existing validation.
- Recovery: `openApplication` → `captureStartupRuns` → existing attachment activation → `startProgress`. Both `project` and `startProgress` use `reconcileStartupRound` as needed. `deliver` reads the confirmed identity for its own chat.
- Failed opening: Application confirmation → Host's opening slot. The first Terminal attachment's `appendNotice` → `outputWriter` → borrowed `Writable.write` marks the same key. After Terminal stops, `runHost` → `writeStartupDiagnostic` uses any eligible warning before the first stderr diagnostic.
- Wait: existing `Conversation.watch()` → `project` on the Client lane → `deliver` → final native snapshot for candidates → Terminal `observer` → `render` → existing `outputWriter`. `activate` passes staged candidates to the same check.

## Structured protocol

Protocol: Application notice projection and Terminal output. Implements [Architecture transitions 1–8](02-architecture.md#transitions). Host owns launch and registry configuration. Application owns the startup-run evidence and view freshness. Terminal owns active attachment checks, shown identities, and output order. Native scheduling and settlement keep their current owners.

### Launch and capture (transitions 1–2, P1, P2, P4)

1. After existing environment loading, install Codemode if `GENU_CODEMODE` is absent or exactly `1`. Every other value, including `0` and the empty string, leaves it off. Keep `CodingTools`, `models: false`, the memory limit, and shutdown unchanged. Keep saved validation before recovery. Do not construct the sandbox on opt-out or change shell discovery. Listing and picking retain query-only history reads, not runtime store opens.
2. After existing validation and before the first `resume()` or wait, capture only exact-chat placed input receipts in `HarnessInspection.submissions` that also appear in `harness.snapshot(LiveDoc, id, context).run.inputs`. This is one startup run per such chat. Use the receipt at the earliest placement as the notice key. Queued inputs, writes, and settled receipts do not establish eligibility.
3. Use the latest visible entry from a descending one-entry `Tx.scanEntries` as the paused tail. Scan from the first placement to that tail once. A cut limits model context, not this stored entry range. Capture the paused generation’s public `Tx.task` record and, for a `tools` checkpoint, its assistant and the IDs already created for that round. Do not track a nested slot or a sequential call that did not start before capture.

### Confirm and publish a startup warning (transitions 3–5 and 7, P1, P4)

1. `matchesInterruption` requires a local `ToolResultEntry` with a structured diagnostic whose code is `interrupted`. `result.byTaskId` must be the local `ToolTask` writer. The writer’s `completing` or `terminal` state must have a failed or aborted outcome that links to that exact model-issued result. Its task input names the exact assistant and call ID. Match the assistant’s call ID and tool name to the result message. Match the assistant’s writer to the tool’s owner, a local `GenerationTask`. Require first placement < assistant < result. During the paused scan also require result ≤ paused tail. This admits earlier tool rounds in the same startup run across a generation handover.
2. Accept only the pin’s model-only legacy input and result forms. Do not rewrite saved records. A nested-only failure, generic tool error, `done` slot, similar call ID, or fork-inherited result is not evidence. The model-issued outer Codemode call qualifies only through its own result.
3. After resume, `project` checks when a captured slot reports a result, the frame leaves the captured round, or a captured receipt is found settled in its existing receipt scan. Check before rendering a later response, final answer, or problem. Do not depend on the latest receipt being the startup one. `startProgress` checks after its existing receipt wait and before its done, unanswered, or recovery-error handling. The receipt answer is not an upper bound: handoff can name the earlier tool-calling assistant, and an unanswered receipt has no answer.
4. Use one read-only Harness transaction per check. Point-read only unresolved captured tasks and follow their outcomes to the named entry. Reuse the same attribution rules. Require the captured assistant and owner, and a result after the paused tail. Record decided findings in the shared run state on the Session line so concurrent checks do not repeat them. An outcome not yet decided stays unresolved. Stop looking as soon as one result confirms the warning or all candidates are resolved. Do not scan history again or wait for a later frame to prove an already settled result.
5. `deliver` reads only the confirmed identity for the Client’s exact chat. A report uses the existing lane and reads the same state. On success, the native settlement frame or the next attachment delivers the fact; the receipt waiter does not generate its own view. Keep confirmed evidence until Application closes so an out-of-view recovery can warn on a later attach in the same window. On active Terminal views, show the warning after preceding script activity and before any new recovered reply text or chat error after confirmation. On success, queue it before the next prompt. Do not hold, erase, or print again any text already streamed. End an open line without resetting its streamed offsets. The window’s seen set is not reset on attachment change. A new launch starts with new eligibility, not the prior window’s notices.

On missing or unreadable evidence, omit an unproven warning. Do not add `View.problem`, reject readiness, resubmit, or delay native work for user confirmation. The existing receipt messages and authoritative Session failure or cancellation still apply. Optional evidence reads must not create a second error path or join a Client lane from the Session line.

### Observe and append a blocking wait (transitions 6–7, P3, P4)

1. `project` takes blocking task IDs in native order from the frame’s `pi.live.compactions` and its live run. Use the first input in `run.inputs` and the existing placed-receipt scan to form a candidate, not to confirm a wait. The run can settle after the scan reads that receipt. An inactive staging Client can retain a candidate but cannot observe it. `activate` forwards it without a separate read. Receipt and report deliveries never pass a candidate from their cached state.
2. At the end of the existing `deliver`, after all other awaited work, read `harness.snapshot(LiveDoc, id, child.context)` once only for a nonempty candidate. Use the same read for watch and attach. Recheck `active` and `visible` after it returns. Require the current run’s first input to match. Keep only candidate IDs that are still `blocking` in that exact chat, in candidate order. If state is absent, changed, or unreadable, omit unconfirmed IDs and deliver the existing view if still active. Leave authoritative Session failure and cancellation on their existing paths. Do not accept a newer task from the snapshot alone. Do not add a scan, watch, dispatch, or a second projection.
3. Observe the wait when the active delivery accepts the candidate using that final committed snapshot. Filter IDs and call the synchronous observer with no intervening await. The snapshot is the native observation point, not a lock on settlement or a promise of when bytes reach the screen. A settlement adopted by the Session before that read cannot leave a wait to announce. A settlement after that read does not retract an accepted line. Do not use `compactionFailure`, a stored summary, `pending`, or the old receipt page as proof of freshness.
4. Only the active Terminal attachment can accept a notice. For wait notices, require both input and output to be terminals. Deduplicate by notice kind, exact chat, and native ID in the window’s seen set. A retry keeps its task ID. A distinct blocking task gets its own line even if no empty frame separates them. An entirely missed wait gets none. Old callbacks are rejected by the existing attachment token, not by comparing task IDs across chats.
5. After preceding script output, append any warning first, then new wait lines. Before `response`, `final`, or `problem` output for the affected turn, call `appendNotice` with the exact Product text. Use the existing `newLine()` to finish a still-open partial line. Do not reset streamed-text offsets or repeat the partial. Then queue the plain notice plus a newline through `write`. There is no prompt write path, cursor movement, erasure, or follow-up write to remove it. The ending newline keeps the next reply or prompt separate.
6. Normal Host input settles its prompt before foreground work begins, and initial recovery uses the existing readiness gate. Keep the Inquirer prompt lifecycle and its shared writer unchanged. Once a line enters the queue, a later reply, error, or view cannot overtake it. Do not discard it on normal settlement just because the stream is slow. On cancellation or output failure the existing writer may drop queued output. Do not force a drain, save a notice, or bypass that behavior.

### Hand off a failed opening (transition 8, P1, P4)

1. `runHost` owns one slot for the validated initial selection in its store. Application sends the exact chat and first placed receipt when it confirms that selection's startup run. Send the identity at confirmation on the paused scan or bounded reconciliation path, before a view or report. Do not wait for `attach` or read again after failure. A background run retains only its normal view warning for later attachment.
2. Terminal accepts a handoff mark only from the original active attachment and its matching `recoveredInterruption`. Keep one mark for the warning's position in the existing first-in, first-out writer queue. Do not match on warning text. At `writeNative`, after the stopped guard, mark the key immediately before calling the borrowed `Writable.write`. A return of `false` means the stream accepted the write but asks callers to slow down. A late callback error or ambiguous synchronous throw does not undo the mark. A warning dropped before this call stays eligible. Ordinary writes and compaction notices do not carry this mark.
3. At the existing first readiness resolution, cancellation without a matching failure, or supersession, discard and close the slot to later updates. Do not remove a queued line or reset Terminal's window deduplication. For a selected startup problem, the watch and receipt paths set `startupInput` only when the problem comes from that captured run. Terminal retains the slot only for an existing failure of the initial selected attachment, including that matching recovery problem. Host can also retain it for an existing failure of the selected opening before Terminal starts. Use the original failure sites, not an error message or a later cleanup failure. Keep the outcome through cancellation caused by cleanup of that failure. A stale token, unrelated receipt, standalone output failure, or post-ready error does not make the slot eligible.
4. After Terminal's existing stop and cleanup, Host consumes the slot once. If the same opening failed and the confirmed key never reached the borrowed write, prefix the fixed Product warning to the first existing stderr diagnostic. In the installed path this is the selected diagnostic. In the source path it is the first printed diagnostic or, if none, the error-count summary. Leave every diagnostic byte after the prefix unchanged. Do not add a write wait, drain, retry, error wrapper, or readiness rule. Do not change status, exit, replay, or cleanup order.

Queue entry alone cannot establish ownership because stop can drop it. Draining can delay failure, and writing to both streams can repeat the warning. The mark lets Host use its existing report without either change.

## Dependency semantics

Sources: Genu `867b221`, the accepted Slice 2 and paused Slice 3 candidates, the matching manifest and lockfile, and pinned release files in sibling `terminal-experience/node_modules/@earendil-works/`. The reopened decision uses source reads only.

| Source | Contract this design uses | Properties |
| --- | --- | --- |
| Pi Durable `1.2.0`: `dist/index.d.ts`, `types.d.ts`, `harness/types.d.ts`, `harness/harness.js`, `harness/submissions.js` | `inspect` reads paused work; public snapshots and `Tx` reads do not resume scheduling. `Submission.wait` does. Entry scans are fork-aware. Point reads expose the last committed record. | P1, P4 |
| Pi Durable: `harness/generation.d.ts`, `harness/generation.js`, `harness/tool.d.ts`, `harness/tool.js`, `entries.d.ts`, `session/transaction.js` | The checkpoint lists created round tasks. Tool and assistant records keep writer and ownership links. Tool settlement commits the result and outcome together. Run handover keeps inputs; earlier-answer and unanswered settlements are valid. | P1, P4 |
| Pi Durable: `README.md` (Watching a Conversation), `dist/session/observation.js`, `session/session.js`, `types.d.ts`, `harness/live.d.ts`, `harness/live.js`, `harness/compaction.js` | Callbacks are serial, but frames can fold. `watch.value` is the last delivered frame. `snapshot` returns adopted document state or absence without creating a document. It is not a lock through observer delivery. Settlement removes the run. Compaction retry keeps the task ID, and its terminal outcome removes live status. | P1, P3, P4 |
| Pi Durable: `harness/agent.js`, `harness/tool.js`, `codemode/codemode.js`; Pi Codemode `1.5.0`: `dist/runtime/host.js`, `runtime/execution.js` | `extensions` and `tools` constrain both routes. `modelTools` filters direct offers only. Codemode uses the native callable set and nested admission. A worker starts on script execution, not sandbox construction. Native permissions, replay, and quit rules do not change. | P2 |
| Genu `src/application.ts`, `src/terminal.ts`, `src/chat.ts`, `src/cli.ts`, `bin/genu` | Current views are ordered per Client. Prompt and transcript queue writes in the same writer. Stop does not wait for a blocked output write. Source and installed launches have distinct environment loading rules. | P1–P4 |

For the handoff, use the [Architecture stream contract](02-architecture.md#dependency-semantics) and the stopped guard in `outputWriter`. Ownership transfers at the borrowed write call, not at queue entry, a callback, or a `drain` event.

A1 requires readable saved history. A2 requires a successful launch with readable saved choices. A3 requires working output on the relevant destination. Source reading does not prove timing under real recovery, runtime environment precedence, or terminal display. The output queue establishes byte order within a stream, not visibility or order between stdout and stderr.

## Correctness evidence

Run the new positive assertions red at `867b221` and green after the approved changes. Also run the new stderr assertion red on the paused Slice 3 candidate. It isolates the missing handoff from missing confirmation. Run existing regression cases as well. Use native stores and scheduler behavior with deterministic providers, not a fake scheduler. Keep hold points and release all resources in test cleanup.

The candidate's folded reset red reaches a confirmed warning ID and the original `Unanswered` view, but queued stdout can drop before native write. Host still prints its generic startup failure and exits `1`. The folded handoff pass only checks view publication. Neither result proves the planned Terminal byte order or Host report.

| Property | Planned evidence | Residual limit |
| --- | --- | --- |
| P1 | `recovery/interruption` and `recovery/order-and-scope` check receipt and writer identity, both commit timings, and both publication paths. `recovery/folded-reset` checks real Host stderr and unchanged failure status. `recovery/folded-handoff` checks real Terminal bytes and prompt order. | Controlled schedules do not prove every interleaving. Write ownership is not physical delivery. A1 and A3 still apply. |
| P2 | `launch/codemode` and `launch/saved-filters`: assert provider offers, actual harmless direct and script reads, saved selection and opt-out behavior, and existing quit behavior on both launch paths. | The loopback provider proves offers and callable tools, not what a real model will choose. The checks cover the pinned Bun and packages only. |
| P3 | `compaction/identity-and-freshness` on native frames, plus `compaction/terminal-order` with held output and pseudo-terminal bytes. Compare actual receipts, provider input, and saved entries to show display only. | A pseudo-terminal carries terminal bytes but does not render a screen. Wrap, resize, and scrollback visibility remain unverified. A dead or blocked output stream cannot promise delivery. |
| P4 | Keep the accepted compaction freshness evidence and existing launch isolation checks. The recovery cases compare pre-change settlement, replay, readiness, and cancellation. The startup report cases check no duplicate and no fallback for out-of-scope failures. | Controlled two-chat and two-workspace fixtures sample isolation. They do not prove all concurrent schedules. |

### Earned evidence

- **Slice 1, P3 tracer only:** `compaction/terminal-order` failed on `867b221` because the notice was absent. With a test-only wait, the real Terminal ends the partial line, prints the exact notice once across duplicate views and before the reply, and accepts `/quit` at the next prompt. The worker and independent reviewer both confirmed red and green. The reviewer approved diff `8bed38f`; the focused review passed 10 tests. Parent verification passed all 159 tests, strict type checking, and the diff check with pinned Bun and a disposable home.
- **Supplemental live baseline:** In a Rex split, Genu's source launch used a disposable home, catalog, workspace, and SQLite store with the local Qwen model at port 8080. Three synthetic read/reply turns produced one saved `pi.compaction` entry with a context cut. Genu answered a new prompt after the cut and quit normally. A read-only query confirmed the saved count. This proves native compaction against this server, not whether it blocked or whether Genu can show a blocking notice.
- **Slice 2, P3 and compaction-side P4:** The native view and installed PTY assertions failed with pre-Slice-2 Application code: no blocking ID and no line during the held summary. Both passed with the native projection. Initial review caught a notice after a held receipt scan and a missing two-ID Terminal witness. The stale notice regression failed on that candidate and passed with the final delivery check. In one Terminal, A,A,B,B now proves two lines before the reply, with nothing repeated. A disposable once-per-window mutant failed at B. The native, stream, and PTY checks cover retries, folded frames, stale attachment and receipt paths, error order, and suppression for background work and pipes. Follow-up review approved SHA-256 `7308d561afdca3f91aec719156c1b493c5d0fa9f14c11f50b38699550633d6d0`. Parent verification passed all 167 tests, strict type checking, and the diff check on pinned Bun with disposable data.
- **Supplemental Slice 2 visible check:** A Rex subagent used the unchanged reviewed source in the “Genu compaction notice” split with a disposable local provider. It held a real summary request, saw the exact notice rendered once, released the request, saw the reply below the notice, and exited with `/quit`. Parent checked the rendered order and one saved context cut. The provider was a fixture, not Qwen. The notice was not saved or sent to the model.
- **Slice 3, P1 and recovery-side P4:** Both launch paths failed on the paused candidate because stderr lacked the warning, and passed after the handoff fix with exit status `1`, original diagnostics, and no duplicate on `Writable.write` backpressure or late errors. Earlier-answer handoff failed on `867b221` and passed with streamed text left intact and one warning before the next prompt. Initial review caught an unreadable historical tool record triggering `SessionFailed` via the Session storage guard; moving optional warning reads onto the underlying storage in the Session queue fixed it, verified by a red/green corrupt-SQLite-task test alongside `StorageRequestError`. Follow-up review approved tracked diff SHA-256 `aaa91af835e41153db1cf85215615aedc3817049884f1e8887836b5e69becc0d`. Parent verification passed all 179 tests (12 recovery tests), strict type checking, and `git diff --check` on Bun 1.4.4 with disposable data.
- **Slice 4, P2 and launch-side P4:** Both launch paths (`launch/codemode`) and both saved-filter suites (`launch/saved-filters`) failed before the change because Codemode was not offered by default, and passed afterward for unset, `0`, `1`, empty, and non-`1` values, source `.env` precedence vs. installed isolation, direct and script reads, `models: false`, saved `extensions`/`tools`/`modelTools` restrictions, opt-out validation before recovery, quit, and shell discovery outside Host. Fresh review approved tracked diff SHA-256 `8aaecb881af95ddf91b5adf97640013b92239b3d8cc05335886134357b699031`. Parent verification passed all 181 tests, strict type checking, `git diff --check`, and shell syntax on Bun 1.4.4 with disposable data.
- Remaining limits: controlled schedules, loopback providers, and stream bytes do not establish what a real model will choose, screen visibility after wrap/resize/scrolling, delivery to a broken stream, live-model notice delivery, or untested Bun/package versions.

## Test plan

| Case | Observable result |
| --- | --- |
| `recovery/interruption` (P1) | Extend `test/fixtures/reopen.ts` and its child-process checks. Use a harmless fixture tool with unsafe replay, committed execution intent, and a held completion. Kill the fixture host, not a tool subprocess. Reopen on the same disposable SQLite file. Also stop after the interruption result commits but while the follow-up is held. Each reopen yields one warning for the original receipt, no extra tool execution or new input, and a usable prompt on successful settlement. |
| `recovery/order-and-scope` (P1, P4) | Keep the native watch-frame drop and unselected chat checks in `test/application.test.ts` and `test/terminal.test.ts`. Compare other chat/workspace, settled relaunch, queued-only, earlier or inherited results, nested-only, and outer-call interruption. Include multiple matching results and an optional evidence read failure. Check that the fallback survives a selected failure before its first view, but not cancellation, an unrelated startup error, a superseded opening, or an error after readiness. Check the observable report, not private state. |
| `recovery/folded-reset` (P1, P4) | Reuse the crash fixture and native cut. Drop the interruption frame and hold the settled frame until the receipt reports the original `Unanswered` with reason `reset` and no answer. In `test/host.test.ts`, run the real source Host and installed CLI. Use the existing test preload pattern to register the harmless fixture tool, hold the real watch, and control borrowed stdout. Do not replace Terminal or the report. Hold a preceding write so the warning never reaches stdout. Assert exit `1`, no warning on stdout, and the exact fixed warning once immediately before the original stderr diagnostic. Compare the original error and receipt with the candidate. Then let stdout take the warning and return `false`. Assert one stdout warning, status `1`, and unchanged stderr without a warning. Also check that an ambiguous error after the write call cannot cause a retry on stderr. Do not release the held stdout write to make Host report. Release test holds in cleanup. |
| `recovery/folded-handoff` (P1, P4) | Extend the native earlier-answer fixture in `test/application.test.ts` to use real Terminal and recorded stdout. Let the earlier assistant text reach the stream while the result is still unknown. Drop the interruption frame, keep the native cut, and hold receipt publication to make the watch reconcile first. Verify the original receipt's answer predates the interrupted result. Assert the earlier text stays intact, in place, and unrepeated. Assert the exact warning once before the next prompt, then quit normally. The test proves stream bytes, not screen visibility. |
| `compaction/identity-and-freshness` (P3, P4) | Keep existing native retry, folded-gap, stale-stage, background, and receipt-path checks. For the new race, hold the first blocking delivery on an active Client after the real scan reads its placed receipt. Release the summary and confirm native settlement by receipt ID without waiting on the held Client lane. Then return the old page. Assert no wait ID and the same reply or error. Make this assertion fail on the rejected candidate and pass after the fix. Keep the pre-scan delay case. |
| `compaction/terminal-order` (P3, P4) | Keep the held-writer, TTY, pipe, pseudo-terminal, cancellation, and EPIPE checks. In one real Terminal window, pass consecutive fixture views for task A, a repeat of A, task B, and a repeat of B. Do not send an empty view between tasks. Assert one new plain line on each new ID, no extra lines on repeats, and both lines before the fixture reply. A once-per-window guard must fail this witness. Keep byte-order claims separate from screen visibility. |
| `launch/codemode` (P2, P4) | Extend the source loopback and installed launcher fixtures. On both paths compare unset, `0`, `1`, empty, and another value. Use explicit `0` for the old direct-only case. Check shell-over-file precedence on source and caller file isolation on installed. Check one direct read, one script read, no model helpers, normal no-script quit, and existing bounded exit with a running script. Keep help, search, and cancelled picker outside Host. |
| `launch/saved-filters` (P2) | Seed saved extension list and removal cases, then compare `tools` and `modelTools` restrictions through provider offers and a real script result. An allowed nested read remains possible when only its direct offer is hidden. A `tools` exclusion blocks both routes. Opt-out with an explicit unavailable saved name follows existing validation, without changing the saved choice or recovering work. |

Use the existing `bun run typecheck` and `bun run test` only after the implementation gate. This design review did not build, run tests, install, open a live or personal store, write Git, or create scratch files.

## Least confident decisions

1. Recovery ordering when a folded view and an earlier-answer or unanswered receipt race. Both paths must resolve the same bounded evidence before new output, without awaiting each other or expanding the scan. A blocked writer must not blur the difference between queue entry and handoff.
2. The final snapshot is the latest native check this delivery uses. Prove that settlement after the receipt scan suppresses an unseen wait. Keep already queued notices ahead of later output. The snapshot does not lock out later commits, and a pseudo-terminal does not prove screen visibility.
3. The small launcher predicate still crosses native saved filters. A test that compares only provider offers cannot prove nested access. Pair offer checks with actual reads and unchanged validation.
