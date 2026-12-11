# Architecture: Durable feedback

## Architecture scope

Small system change. Host changes the registry that Pi Durable uses to resolve tool offers. Application adds two display facts to its existing interface with Terminal. The reopened decision also crosses the Terminal–Host seam: Host can carry a confirmed warning into its existing startup error. No new module, store, output channel, or dependency is needed.

## Fit

Keep the existing Host and registry. Keep one Harness store per installed workspace, its owner lock, and the source launch’s single-owner precondition for its configured store. Keep saved folders, model IDs, chat selection, and validation before recovery. Pi Durable still owns admission, recovery, replay, compaction, and receipts. A receipt records what happened to an input.

## Modules and seams

- Host chooses whether the existing registry includes Codemode. Pi Durable resolves saved choices and enforces tool eligibility. Host does not duplicate those rules.
- Application contains the core notice rules. It reads committed facts and sends the identities of a confirmed recovered turn and an observed blocking wait through the existing chat view. Terminal receives no native task records or store handles.
- Terminal owns the active attachment, notice order and deduplication, and the existing chat writer. It distinguishes a queued warning from one handed to the borrowed output stream.
- Host owns one in-memory warning handoff for the opening that can fail. Application supplies only its confirmed run identity. Terminal supplies its output ownership. Host uses the handoff only in its existing failure report. No module infers interruption from an error message.

Use the same chat view and writer for normal display. On failed opening, use the existing Host report instead of draining chat output. Draining can wait on a blocked stream and change failure timing. Sending the warning to both destinations can repeat it. Holding or reprinting reply text changes ordinary streaming. The handoff adds none of those behaviors. Keep the existing scope exclusions and stop rules.

## Existing contracts

- Genu: the source entry and the installed `src/cli.ts` both call `runHost` in `src/chat.ts`. Host gives Terminal stdout and reports failures on stderr after its existing cleanup. The installed report selects one diagnostic. The source report writes any applicable diagnostics and its error-count summary. Neither path takes raw provider error text.
- `src/application.ts` owns paused validation, confirmation, and exact-chat receipt and watch delivery. `src/terminal.ts` owns display and prompt order. A startup `View.problem` can reject readiness after queuing the warning. Failure skips the normal drain, so the queued line can be dropped before the borrowed stream receives it.
- Pi Durable’s public `Harness`, `Conversation.watch()`, and `Tx` supply paused inspection, committed views, and record reads. See the release sources and limits under [Dependency semantics](#dependency-semantics).

## Endpoints

None. Keep the existing model endpoints and shell and chat commands.

## Data

No new records, schema changes, migrations, or persistent notice flags. Keep recovery evidence and notice identities in memory. Use the exact workspace and chat, not a visible ancestor or another chat with the same call ID. Key the startup warning by the first placed receipt in that run. Key a compaction notice by the native compaction task in that chat, not by generation, reason, or the latest retry count. Neither notice enters the stored transcript or the model’s input.

Reuse the existing receipt scan and the bounded entry reader used for Codemode gaps. Add at most one entry scan per startup run and point reads for its captured tool round. Do not scan unrelated history or add work to ordinary turns to find interruptions.

The handoff holds only the confirmed, exact workspace, chat, and startup-turn identity and whether the warning reached native output. It survives existing cleanup only for the same failed opening. It carries no transcript, tool contents, or diagnostic payload.

## Flow

```mermaid
flowchart LR
    Shell -->|starts| Host
    Host -->|configures| Harness
    Host -->|opens| Application
    Harness -->|commits| Store
    Harness -->|publishes| Application
    Application -->|notifies| Terminal
    Terminal -->|queues| Writer
    Terminal -->|hands| Host
    Host -->|reports| Shell
```

## External

`GENU_CODEMODE`: unset or exactly `1` uses today’s opt-in extension and settings. `0`, the empty string, and all other strings leave it off. The source launch still reads its optional `.env`, with shell values taking precedence. The installed launcher still ignores the caller’s `.env` and Bun configuration. Keep `CodingTools`, Codemode model helpers off, the 256 MiB memory limit, and the existing shutdown order.

Help does not open a store. Listing, search, and the picker do not start Host, take runtime ownership, or open a Harness store. They retain their existing query-only reads of saved SQLite files. Host opens the selected runtime store only after a picker choice. Do not change the catalog, credentials, state paths, or installation.

## Structured protocol

Protocol: Host startup and ordered chat notices.

States: Host configures, validates paused work, then runs or fails as it does today. A startup warning is unresolved or confirmed. A confirmed warning can be pending in Terminal’s queue, handed to native output, or included in the failed-opening report. A nonmatching turn has none. A compaction can be absent, live but not observed, observed, then shown. Ending a wait does not remove its printed line.

Initial state: No notices shown in the terminal window. Capture recovery evidence after the existing validation and before anything can resume the paused Harness.

### Transitions

1. **Launch (P2, P4).** Choose the registry once in Host. Resolve saved extensions and tools through Pi Durable before recovery. A saved exact extension list or removal can exclude Codemode. A `tools` list or removal limits both direct and nested calls. `modelTools` changes only direct offers and cannot restore an excluded tool. The Codemode prompt section follows extension selection and grants no access. If opt-out makes an explicit saved name unavailable, keep the existing startup validation failure. Do not rewrite choices, substitute a tool, or start work in another workspace.
2. **Capture paused work (P1, P4).** For each exact chat, intersect `pi.live.run.inputs` with its placed input receipts from paused inspection. Exclude queued, settled, and write receipts. Capture the current generation’s model-issued tool round, if any, and scan only from the first placement through the paused tail. Follow the same run across a generation handover. A cut in the model context does not bound this scan.
3. **Confirm a warning (P1, P4).** Require a committed `pi.tool-result` with the structured `interrupted` diagnostic. Its writer must be a model-issued tool task whose failed or aborted outcome links to that exact result. Match the exact assistant entry, call ID, tool name, and owning generation. The assistant and result must belong to the startup turn and exact chat. Accept the pinned legacy model-only record. A nested result, ordinary failure, inherited record, or `done` slot alone never qualifies. The outer Codemode call qualifies only with its own saved interruption result.
4. **Reconcile resume (P1, P4).** Check results committed after the paused tail against only the model-issued task IDs captured in that startup round. If a frame folds away the result or the round ends, follow those task IDs to the outcome’s exact saved result. Share this bounded check between the watch and existing recovery receipt paths. Keep the bounded reconciliation on both publication paths, including for an unanswered receipt or one that names the earlier tool-calling assistant. Do not use the answer as the result bound. Do not hold previously available reply text for a later frame or native outcome. A still-live task is not a negative finding.
5. **Show a warning (P1, P4).** Keep confirmation with its own chat if it recovers out of view. In an active attachment, append “A tool call was interrupted. Genu cannot confirm what changed.” before any new recovered reply text or chat error after confirmation. If opening succeeds, queue it no later than the next prompt. Leave previously streamed text untouched. Keep one warning per startup run in that window, even across switches or repeated updates. Do not expose it in discovery or warn on a later launch for a settled turn.
6. **Observe and show a wait (P3, P4).** Accept a committed `pi.live.compactions` entry with `blocking: true` and an active run from the active chat view. A wait is observed when the attachment accepts such a live view for display. Do not infer it from a receipt, a stored summary, or `compactionFailure`. If both input and output are terminals, queue “Summarizing older messages before replying.” as a separate plain line, before output for the reply or error that follows that wait. Use the same output queue as the transcript and prompt. No cursor operations or erasure. Track each observed task independently, even when the watch folds away the gap between two waits.
7. **Settle or detach (P1, P3, P4).** Repeated views and retries do not repeat a line. When an observed wait settles, leave its queued line ahead of the reply or error. Do not discover notices from a stale view after the matching run settles. A wait folded away entirely or seen only in another chat gets no late notice. Background and manual summaries, piped output, and old attachment callbacks do not show wait lines. A still-live wait can be observed on attachment if the window has not shown it before.
8. **Report a failed opening (P1, P4).** Bind the handoff to the validated selected opening and its confirmed run. Do not take a warning from a background chat, a stale token, or an abandoned staged attachment. Retain confirmation even if the selected opening fails before its first view; use evidence already confirmed by Application, not a new read. If that opening exits with an existing error, and Terminal did not hand the line to stdout, Host prefixes the warning to the first existing startup diagnostic on stderr. Host takes it only after Terminal can no longer forward queued writes. Do not suppress or change any diagnostic. If stdout already owns the warning, do not send it again. Clear the fallback when opening succeeds, is superseded, or is cancelled without a recovery failure. Later cleanup errors do not make it eligible again. This does not clear Terminal’s window-level deduplication.

### Ordering, retries, and failures

Use the existing per-attachment ordered view lane and Terminal’s writer. Order recovery evidence before both watch-driven and receipt-driven publication. Only a watch frame or the current view at attachment can first show a wait. Before accepting a late frame, use the matching run’s existing settlement state. A receipt-driven delivery cannot introduce a wait from its cached view. Do not discard a notice already accepted in order merely because a newer view arrives before the write does. Old attachments cannot enqueue new lines after a switch. The writer keeps its existing stop and output-failure behavior.

Pi Durable retains all retry, timeout, and settlement rules. Notices do not set `View.problem`, change failure class, diagnostic selection, exit status, readiness, or cancellation. They do not ask for confirmation. An unrelated startup error without matching confirmation adds no warning. Unreadable evidence must not create a recovery error. Do not dispatch, retry, or resubmit any work to produce a notice.

Enqueueing in Terminal is not delivery ownership. Handing the line to the borrowed `Writable.write` is the cutoff, including when it returns `false` for backpressure. A stop that drops the queued line before that call leaves it eligible for the existing error report. If native output may have accepted any bytes, do not retry or transfer ownership on a late or ambiguous write error. Do not wait for a callback or add a drain. The existing error report keeps its ordering and uses only a fixed warning line, not new failure details.

## Dependency semantics

The initial review used Genu `867b221` and the lockfile. This reopening reads the paused Slice 3 candidate and existing release sources. The manifests in sibling `terminal-experience/node_modules/@earendil-works/` match the Genu lock: Pi Durable `1.2.0` and Pi Codemode `1.5.0`. Use only the public release surfaces.

| Dependency and source | Source-backed semantics | Properties |
| --- | --- | --- |
| Pi Durable `dist/index.d.ts`, `types.d.ts`, `harness/submissions.js` | Public paused inspection and committed task, entry, and scoped scans are available. `submission.wait()` can resume scheduling. Entry scans can include inherited records, so exact chat checks are required. | P1, P4 |
| Pi Durable `dist/entries.d.ts`, `harness/tool.d.ts`, `harness/tool.js`, `harness/generation.js`, `session/transaction.js` | The result has structured diagnostics and a writer. The tool task links the model-issued result. Nested results use the caller’s task document. The native run keeps its inputs at a generation handover. | P1, P4 |
| Pi Durable `README.md` (Watching a Conversation, Compaction), `dist/harness/view.js`, `harness/live.d.ts`, `harness/compaction.js`, `harness/live.js` | Committed watch callbacks are serialized, but pending frames can merge and attachment does not replay history. A generation-owned blocking compaction has a task ID that stays the same through retry. Success, no summary, abort, failure, fault, and orphan remove its live status. A stored failure can outlive it. | P1, P3, P4 |
| Pi Durable `dist/harness/agent.js`, `harness/tool.js`, `codemode/codemode.js`; Pi Codemode `dist/runtime/host.js`, `runtime/execution.js` | Extension choice and `tools` filter both routes before `modelTools` filters direct offers. Codemode uses the native callable tools and nested admission. Its constructor starts no worker. A worker starts when a script runs. The script VM does not restrain host tools beyond their existing permissions. | P2 |
| Genu `src/application.ts` (`openApplication`, `deliver`, `close`), `src/terminal.ts` (`observer`, `outputWriter`, `runTerminal`) | Application can confirm before attachment and clears recovery state at close. Active views render synchronously. The forwarding queue can still drop pending chunks when Terminal stops, including on startup failure. The handoff must already hold the proven identity. | P1, P4 |
| Genu `src/chat.ts` (`runHost`), `src/cli.ts` (`startChat`), `bin/genu`; installed Node-compatible `@types/node/stream.d.ts` and `process.d.ts` | The existing Host error seam writes to stderr. Chat output goes to stdout. A `false` return from `Writable.write` is backpressure, not proof of rejection. Callbacks can fail after handoff. These contracts do not prove physical delivery or cross-stream order on Bun. | P1, P4 |
| Genu `src/history.ts`, `src/cli.ts`, `bin/genu`, `README.md` | Launcher settings and discovery paths remain unchanged. | P2, P4 |

A1 requires readable saved history. A2 requires a working launch and readable saved choices. A3 requires working output on the relevant destination. Ordered chat writes and a prefixed stderr diagnostic each preserve order within their own stream. They do not promise screen visibility or which stream appears first when both already have bytes pending. An ambiguous native write failure, abrupt termination, and viewport changes can prevent a visible line. Source review does not establish end-to-end delivery for the new failure path. The accepted Slice 2 evidence in [Program Design](03-program-design.md#earned-evidence) stays unchanged. This reopening used no live state, builds, installs, or tests.
