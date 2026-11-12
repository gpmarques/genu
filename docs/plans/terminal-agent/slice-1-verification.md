# Slice 1 implementation checkpoint

Historical verification log. Each entry describes its recorded snapshot, not the current review state. See [current status](00-status.md) for the latest checkpoint and remaining acceptance limits.

Recorded 2026-11-07. The final smoke command finished at 03:28:23 UTC. Implementation and a bounded verification pass are complete for this checkpoint, not for Product acceptance. Do not mark the slice DONE. Independent ponytail-review remains the parent session's responsibility.

Correction handoff: [findings 1–5 implementation](#corrections-for-the-five-review-findings) is ready for independent re-review at snapshot `f3feda55f33a294e9cc33e23253603989d3eaeb9b5ae2cc3ce184c58841d3a00`. All 28 offline checks and syntax checks passed on Node 25.8.1. No real-model suite ran after these corrections. This is not review approval or a DONE declaration.

PRE-FIX evidence: the [verification-only follow-up](#verification-only-follow-up-2026-11-07) exercised the running localhost model on Node 25.8.1 at reviewed snapshot `f9ebc82d674bc0b24c82bbbd50b447b98ec649fcecae8fceaef4cebf5858cc36`. P1 and P4 passed. The old P2/P3 recorder-only assertions reported passes, but they do not prove live Terminal delivery. Both P5 cases failed a harness stage-order assertion after real recovery settlement and render. P6 failed because no native tool call executed. Node 24 and manual real-TTY proof remain outstanding.

## Scope and files

All work stayed in the genu repository. The checkout started with documentation only and unborn Git main. No branches, worktrees, staging, commits, remotes, pushes, or other-project changes occurred. Existing gate decisions and `00-status.md` remain unchanged.

Created exactly these approved runtime and supporting files:

- `src/chat.mjs`
- `src/application.mjs`
- `src/terminal.mjs`
- `test/application.test.mjs`
- `test/terminal.test.mjs`
- `test/acceptance.test.mjs`
- `test/fixtures/provider.mjs`
- `test/fixtures/reopen.mjs`
- `package.json`
- `package-lock.json`
- `.nvmrc`
- `.gitignore`
- `README.md`

This verification file is plan bookkeeping. Generated logs, fresh smoke state, and acceptance artifacts are ignored under `.test-output/`. Default tests removed their temporary workspaces and sequential SQLite fixtures after confirmed child exits. No model-server process, configuration, or demo state was changed. No subagents were spawned.

## Implemented path

```text
chat host -> openApplication -> native Harness/root/Storage
                    ^
              Terminal Client
```

The host owns Models/Registry and transfers Storage ownership to Application, including failed opening. Application owns the native Harness, saved-cwd environments, shared attachments, recovery waits, full-state projection, final reconciliation, and cleanup. Terminal owns input, labels, prompt cancellation, readiness, and per-task printed state. There are no additional production Modules, schedulers, stores, transports, guards, or public test hooks.

The Client Interface supports explicit Conversation IDs, initial snapshots before progress, shared logical Clients, native busy policies and grouped receipts, request identity, uncertain admission, isolated waits/detach, observer failure, and host closure. Pending receipts are reacquired once under a host-owned child Context. Later attachments join the existing host. Caller Contexts are never cancelled by Application.

Final attribution uses the persisted answer entry's `byTaskId`. Display logic handles replacement, collapsed watches, tool handover, delayed identical answers, final reconciliation, and retirement after outstanding own results drain. Pending attachments suppress the older completed answer across later frames, not only at initial delivery. Cleanup drains Application lanes because native watch stop does not join. Native close/join precedes environment cleanup.

Fixture-driven failures found and fixed two display problems: a final suffix started a separate `agent>` line, and stale readiness permitted a prompt during another Client's active response. Targeted checks and the full default suite passed after the fixes. This is verification by the implementation writer, not independent review approval.

## Dependencies and runtime

The authorized project-local `npm install` created the lock with normal npm resolution. It installed 105 packages and audited 106 packages, with zero reported vulnerabilities at that time. No global package or runtime was installed. `npm ls --depth=0` confirmed these exact direct dependencies:

- `@earendil-works/chord@1.2.0`
- `@earendil-works/pi-ai@1.2.0`
- `@earendil-works/pi-durable@1.2.0`
- `@inquirer/input@5.1.7`

The actual checked runtime was Node `v25.8.1` with npm `11.11.0`. Node 24 was unavailable in the checked Homebrew, nvm, mise, Volta, and fnm locations. `.nvmrc` selects 24, but this does not prove Node 24 execution. No runtime provisioning was attempted.

Applicable pinned declarations and native source were read before use. Genu imports its own installed dependencies, never reference-worktree modules. Demo source, fixtures, tests, drivers, and prose were not copied or adapted. Native dependency notices remain in installed packages. README records the provenance and notice requirements.

## Checks actually run

The final default command was:

```sh
npm test
```

Result: 20 tests passed, zero failed, zero cancelled, zero skipped. Final duration: 7324.60675 ms. Full output: `.test-output/unit-final.log`.

The passing checks include these behaviors through the Client Interface:

- Shared Conversation identity, two Clients, native followUp/steer/reject, grouped answers, and unchanged-ID deduplication.
- Shared borrowed parent Context, independent detach and wait cancellation, observer failure, and shared-parent cancellation.
- Initial fresh/active/idle state, replacements/removal, opaque/redacted thinking, and final attribution.
- Delayed identical A/B answers, several non-final tool rounds, and task-specific rendering without repeated old thinking.
- Native bounded-watch collapse after 140 committed progress changes, followed by persisted-final reconciliation.
- Actual native SQLite across child-process normal close, abrupt termination, graceful SIGINT, reopen/recovery, and follow-up. The old host exited before the next host opened the same store.
- Missing saved model/cwd, unknown Conversation, invalid input, `unanswered`, missing-answer reconciliation, fatal Storage failure, and uncertain admission with explicit unchanged-ID retry.
- Cancelled/failed opening, primary plus cleanup errors, idempotent closure, held callback draining, and native invocation join before environment cleanup.
- Actual native write/read/edit/bash on a fresh temporary marker file, driven by a provider fixture rather than a real model.
- Piped EOF/quit, SIGINT/SIGTERM behavior, color environments, listener restoration, and incremental terminal output.

These are native fixture and automated stream checks, not real-model or manual terminal acceptance. The fixture suite does not call an external model.

Syntax checks passed for all eight JavaScript source/test/fixture files:

```sh
for file in src/*.mjs test/*.mjs test/fixtures/*.mjs; do node --check "$file" || exit; done
npm ls --depth=0
```

The actual approved entry command also passed a fresh-state start/EOF smoke check with exit status 0:

```sh
CHAT_DATA_DIR=<fresh-test-owned-directory> npm run chat:resume:llama </dev/null
```

Its log is `.test-output/npm-smoke.log`. Its state is `.test-output/npm-smoke-7gOG0W/state.sqlite`. It reached `you>` and closed without a model request. This proves bootstrap/SQLite/Terminal/closure, not P1's completed model answer. The optional project-local `.env` was absent. Node continued without it.

## Initial real acceptance attempt (superseded by follow-up)

The effective approved localhost endpoint refused the connection: `ECONNREFUSED 127.0.0.1:8080`. The acceptance harness made a bounded localhost prerequisite probe and did not start model hosts after that prerequisite failed. No alternate provider, credential discovery, server restart, download, or configuration change was attempted.

The final command was:

```sh
npm run test:acceptance
```

Result: eight failed checks, zero passed, zero skipped, zero cancelled. One failure records the absent Node 24 baseline. Seven case failures record the unavailable localhost prerequisite. These are non-passing blocked checks, not eight observed product defects. The manual terminal procedure is separate and is not counted as an automated pass or skip.

Final log: `.test-output/acceptance-final.log`.

Final diagnostic artifact: `.test-output/acceptance-c6i7Ob/evidence.jsonl`.

Earlier bounded harness runs left `.test-output/acceptance-NLBCc7/` and `.test-output/acceptance-LmAd1a/`. The first harness revision included an explicit failing manual-evidence placeholder. The final harness instead keeps manual proof as the separate mandatory human procedure. It never labels missing manual evidence as passing.

At the initial checkpoint, Product acceptance was 0/6 verified:

- P1: Real completed answer and same-default reopen are blocked. Fresh-state start/EOF passed only as a smoke check.
- P2: Real readable thinking and answer growth are blocked. Fixture streaming is not a substitute.
- P3: Real no-readable-thinking answer streaming is blocked. Opaque/redacted fixture filtering passed.
- P4: Real three-turn last-answer-only replay and context-dependent follow-up are blocked. Native-fixture persistence/replay passed.
- P5: Real graceful and abrupt interruption recovery, persisted settlement/render, and follow-up are blocked. Fixture SQLite recovery passed.
- P6: Real-model tool interaction and manual real-TTY evidence are outstanding. Actual tools with a provider fixture, pipes, colors, and signals passed.

No generation-request/HTTP/readable-content/recovered-render evidence from a real model exists in this pass. The real harness is authored but its model-facing path remains unverified. Its native hooks preserve serial-only HTTP association, and its callback records HTTP response receipt, not first body byte.

The historical approximately 150-second recovery stall still has no established cause or fix. Fixture recovery does not resolve that risk. The acceptance budgets remain setup 60 seconds, recovery settlement plus render 150 seconds, a separate follow-up budget of 150 seconds, and owned-process cleanup 15 seconds. No production timeout policy was added.

## Initial remaining work (historical)

Arrange independent ponytail-review of the connected implementation and tests. Provide access to the existing reachable localhost server and an approved Node 24 runtime before the next real acceptance pass. Do not provision either implicitly. Rerun bounded acceptance only after those prerequisites change.

Run the manual real-TTY procedure in README.md in a fresh workspace. The current tool connection reports `stdinTTY: false` and `stdoutTTY: false`. No PTY dependency or unrelated terminal manipulation was used. Record actual input, labels, incremental streaming, prompt cancellation, normal quit, and terminal restoration. Pipes and fixture assertions do not satisfy this requirement.

Operate one running genu instance per store. Automatic duplicate-process protection remains deferred and unenforced. Tools retain host-user permissions, not an OS sandbox. Do not accept the slice until real-model checks, Node 24, manual terminal evidence, and independent review all pass.

## Verification-only follow-up: 2026-11-07

The user reported that the existing localhost server was running and authorized one real acceptance retry. This pass used the current command without modifying it. No source, tests, scripts, README, manifest, lock, dependency, runtime, or server configuration changed. No runtime download or install occurred. Only generated test-owned artifacts and this verification record changed. The independent connected-code review remained separate.

Runtime: Node `v25.8.1`, npm `11.11.0`. Command, from the genu project:

```sh
npm run test:acceptance
```

The command started at `2026-11-07T14:37:11Z` and finished at `14:42:16Z`. Exit status was **1**. Node reported eight checks: four passed, four failed, zero skipped, zero cancelled. Test duration was `304700.4325 ms`. The unmodified Node command continued through its sequential cases after assertions failed. No second acceptance invocation or model retry followed this pass.

One failure is the expected baseline gap: the unchanged Node 24 assertion saw major version `25`, not `24`. It was not removed, skipped, weakened, or reclassified as passing. Node 24 is needed to verify the advertised minimum, not to exercise the model path on the existing Node 25 runtime. Provisioning remains unapproved.

The localhost prerequisite returned HTTP 200. Model behavior below is proved by actual request hooks, committed snapshots, native SQLite records, and rendered output, not inferred from that health result. HTTP observations mean response receipt, not first body byte. Request association is confined to each serial host lifetime. The interrupted host's confirmed exit ends its observation interval before the replacement host begins.

### Artifacts and snapshot integrity

All paths are relative to the genu project:

- Command log: `.test-output/verification-only-rVXnbycp/acceptance.log`.
- Command exit status: `.test-output/verification-only-rVXnbycp/exit-status.txt`.
- Raw timestamped evidence: `.test-output/acceptance-85MgL2/evidence.jsonl`.
- Derived per-host timelines and passive native-store inspection: `.test-output/verification-only-rVXnbycp/summary.json`.
- Pre-run hashes: `.test-output/verification-only-rVXnbycp/snapshot-before.sha256`.
- Post-run hashes: `.test-output/verification-only-rVXnbycp/snapshot-after.sha256`.

The before/after SHA-256 files match exactly for all three production files, all five test/fixture files, `package.json`, `package-lock.json`, and `README.md`. The comparison command exited 0. No implementation edit occurred during review. Each case used fresh test-owned state under `.test-output/acceptance-85MgL2/`.

### Per-Product results

- P1 PASSED, `3858.189459 ms`. The actual npm entry command completed a real answer, closed, and reopened native root ID 1. The reopened answer appeared once without reasoning or a picker. Its persisted input receipt is `done`.
- P2 old assertions PASSED, `41840.549042 ms`. The recorder observed 164 distinct native thinking snapshots before answer text and 87 native answer snapshots before provider completion. Settlement and a final render occurred. Finding 5 means these recorder assertions do not prove live Terminal delivery. P2 acceptance remains unverified.
- P3 old assertions PASSED, `17671.112083 ms`. The recorder observed no readable thinking and 100 distinct native answer snapshots before provider completion. It did not prove actual Terminal answer growth during generation. P3 acceptance remains unverified.
- P4 PASSED, `26379.83425 ms`. Three real turns completed. Normal quit/reopen displayed only the latest completed entry, ID 19, once. A context-dependent follow-up retained the saved code and shape and completed as entry 23.
- P5 SIGINT FAILED, `81843.079916 ms`. Recovery reached persisted settlement and final render inside the 150-second bound. The next assertion selected restored old partial content as fresh request content and failed its timestamp ordering. Required follow-up and final duplicate-completion assertions did not run.
- P5 SIGKILL FAILED, `114784.352333 ms`. The same measurement failure occurred after genuine SQLite crash/reopen recovery reached persisted settlement and final render inside the bound. Required follow-up and final duplicate-completion assertions did not run.
- P6 FAILED, `18185.826375 ms`. The first native-tool assertion failed with `Missing successful native read.` No native tool-result event or tool task exists. The marker file was not created. Manual real-TTY evidence also remains unverified.

The old command reported four case passes, but only P1 and P4 establish complete Product checks here. P2/P3 have supporting native-stream evidence, not proof of live Terminal delivery. P5 and P6 remain non-passing. The Node 24 gap is separate from the two P5 harness failures and the P6 tool-interaction failure. Pipes do not satisfy manual terminal acceptance.

### P5: exact failure stage and observed recovery

Both cases fail at `test/acceptance.test.mjs:118`, called at line 225. `assertStages()` selects the first nonempty response snapshot with the recovered native task ID. On reopen, that snapshot is the initial restored partial, before the new request and HTTP response. It contains five characters of saved thinking. The native task ID remains 9 across recovery. New readable content for the restarted request arrives later, after its HTTP response.

SIGINT case, UTC:

```text
Old host exit confirmed: 14:38:42.643
Restore:                14:38:42.969
Initial saved partial:  14:38:42.973
Generation request:     14:38:42.979
HTTP response receipt:  14:38:43.067
Fresh readable content: 14:38:43.582
Persisted settlement:   14:40:03.627
Final render:           14:40:03.637
Recovered host exit:    14:40:03.649
```

SIGKILL case, UTC:

```text
Old host SIGKILL exit:  14:40:04.635
Restore:               14:40:04.976
Initial saved partial: 14:40:04.979
Generation request:    14:40:04.985
HTTP response receipt: 14:40:05.066
Fresh readable content:14:40:05.661
Persisted settlement:  14:41:58.409
Final render:          14:41:58.426
Recovered host exit:   14:41:58.437
```

The assertion compares the initial saved partial against the later HTTP timestamp. This is an observed harness measurement defect, not a 150-second recovery timeout. The stored traces also show actual fresh content after HTTP receipt. No test or instrumentation fix was made during this verification-only pass.

Restore-to-render took 80.668 seconds for SIGINT and 113.450 seconds for SIGKILL. The unmodified reopen-to-render budget assertion passed before the stage assertion failed. Each case's entire duration, including setup and cleanup, was below 150 seconds. This does not establish a product latency guarantee.

Both reopened stores contain one input receipt, native ID 8, now `done` with answer entry 12 attributed to task 9. The request IDs remained unchanged:

- SIGINT: `b59426d9-4be1-4e65-bd3e-5485ea4a8f5b`.
- SIGKILL: `6a7fb70b-f2a9-45f5-afb6-7eea7f174f0f`.

The original host exited before the same store reopened. Recovery performed no new input admission or manual resubmission. Passive native reads after all case hosts exited confirmed the saved receipts and answer attribution.

The failed assertion precedes follow-up submission and the duplicate-final assertion. Neither case sent the required follow-up. Do not promote the partial recovery evidence to a P5 pass. The historical stall was not reproduced in these two recoveries, but its cause remains unknown and no fix is established.

### P6: exact observed tool path

The saved system entry offered all four native tools: `read`, `write`, `edit`, and `bash`. The only task in the store is terminal generation task 9. Assistant entry 11 has stop reason `stop`, thinking/text content, and no normalized `toolCall` part. There are no tool-result entries or native tool tasks. The workspace contains only `state.sqlite`, not `marker.txt`.

The actual answer was ordinary text:

```text
write marker.txt with alpha followed by a newline
```

That text is not a native write, read, edit, or bash execution. The failure is not merely a missing logging hook: persisted native records and the absent file also show no tool execution. The trace does not establish whether the deeper cause is model behavior or provider normalization. No alternate model, provider, generation setting, or server configuration was tried.

### Cleanup and next boundary

All 11 case host lifetimes have recorded exits. Ten exited with code 0. The intended abrupt-interruption host exited from SIGKILL. Failed cases ran the existing cleanup hooks, and recovered hosts exited normally. There were no cleanup deadline failures. A process audit at `2026-11-07T14:49:40.459Z` found no remaining Node drivers for these acceptance artifacts before any correction source edit. Its record is `.test-output/verification-only-rVXnbycp/cleanup-confirmation.json`. Test-owned SQLite files and evidence remain for inspection. The user-managed server was left running and untouched.

Manual real-TTY input, prompt cancellation, and terminal restoration remain unverified. The recorded test connection is non-TTY. Independent review and Node 24 verification also remain outstanding. `00-status.md` and gate decisions were not edited by this follow-up.

The verification-only phase stopped here without patching or rerunning. The parent subsequently authorized corrections for the five independent review findings, recorded below. The next real acceptance pass must still prove both recovery follow-ups, duplicate-final behavior, and actual native tools. No scope, dependency, runtime, backend, hosting, or server change is implicitly approved by these results.

## Corrections for the five review findings

The user authorized these corrections after the independent REJECT review. Before any source edit, the one pre-fix acceptance invocation had finished, all 11 host exits were recorded, and the process audit found no remaining acceptance Node drivers. The reviewed aggregate hash still matched `f9ebc82d674bc0b24c82bbbd50b447b98ec649fcecae8fceaef4cebf5858cc36` at that boundary. The pre-fix evidence above remains tied to that snapshot.

This correction pass used ponytail and karpathy-guidelines. It kept the three-file production structure and existing Client Interface. It added no dependency, runtime, public option, production instrumentation, transport, or guard. No model/server/configuration change, credential discovery, staging, commit, branch, or worktree operation occurred. `src/chat.mjs`, README, manifests, lock, `.nvmrc`, and `.gitignore` remain unchanged. Parent-owned status and review verdict files were not edited.

### Scoped source and test changes

`src/terminal.mjs` addresses finding 1. It handles asynchronous Writable errors with a local listener and owned write-callback tracking. Output failure cancels only Terminal's private work and attachment. Cleanup does not write to failed output. It drains its writes and the error event turn before removing its listener. It preserves independent primary, output, and cleanup errors. There is no global uncaught-exception handler.

The EPIPE regression runs in a child process so the original uncaught stream error can fail without a global error handler. Another Client shares the borrowed parent and has active native work. After Terminal fails, that parent remains uncancelled, the native provider remains active, and the other Client completes. The test also checks zero writes after failure and listener removal. Another focused test checks preservation of independent primary, output, and cleanup errors.

`src/application.mjs` addresses finding 2. When native tool execution removes `live.generation` but retains the run and tool slots, projection reads that task's committed AssistantEntry. It does not invent an empty replacement. A generation that genuinely has empty or absent message content still replaces presentation normally. This also works for a Client joining during tool execution, without an attachment-local transcript cache.

The terminating-tool regression first streams `ONE_FINAL_ANSWER`, then enters a held native tool phase. It checks both an existing Terminal and a joining Terminal. Each prints the completed answer once. The joining initial view already contains the committed answer before settlement. Existing genuine replacement/removal checks remain unchanged and pass.

`src/application.mjs` addresses finding 3. Receipt selection still uses successful input references and answer-entry order. It can retrieve the referenced persisted final outside active-context membership. The captured frame's maximum entry ID limits selection to that frame's history cutoff, so a later completion cannot leak into an earlier initial snapshot. Delivery retains the existing completed-entry watermark and serialization lane.

The native handoff regression resets active context, then attaches an idle Client. It checks that the persisted final still appears without reasoning/history replay. A second attachment holds its initial read while a genuinely newer answer completes. Its initial view still shows the earlier final, then advances to the newer final without regression.

`src/application.mjs` addresses finding 4. Known-admission handling now includes queued final reconciliation after settlement. Cancellation in that phase returns `SubmissionWaitFailed` with the request ID, submission ID, and cause. Specific `ReconciliationFailed` errors are not masked. Admission uncertainty and native busy handling remain unchanged.

The held-lane regression waits for actual native settlement, allows reconciliation to queue, cancels the wait, then releases projection. It checks the known identities and the still-successful persisted receipt. The existing explicit missing-answer regression still returns `ReconciliationFailed`.

`test/acceptance.test.mjs`, `test/fixtures/reopen.mjs`, and `test/fixtures/provider.mjs` address finding 5. Real streaming now requires two timestamped, strictly growing thinking deliveries before answer text, and two growing answer deliveries before provider completion. P3 instead requires no thinking and growing answer deliveries. Both actual Terminal write calls and received stdout bytes must pass the predicate. Native recorder growth remains supporting evidence, not proof of Terminal delivery.

The fixture driver captures actual writes through the existing test-owned output Seam, only during its real Terminal call. The parent captures stdout receipt times immediately. This adds no production hook or configuration. The pure test predicate does not count formatting newlines or partial labels as thinking growth.

The negative native-fixture case has growing recorder views but buffers actual Terminal delivery until persisted completion. The streaming predicate rejects it. Additional negative cases reject a whole-thinking reveal and a final-only answer. A no-thinking positive case passes, and invented thinking is rejected. No criterion or deadline was weakened. The known pre-fix P5 `assertStages()` selection defect was not silently included in these five corrections and remains an explicit follow-up item.

### Red and green verification

Before production changes, the four new production regressions failed against the reviewed code:

```sh
node --test --test-name-pattern='review-[1-4]:' test/application.test.mjs test/terminal.test.mjs
```

Exit status 1. Zero of four passed. Failures reproduced the uncaught EPIPE, duplicate terminating-tool answer, missing idle handoff final, and bare post-settlement AbortError. Log: `.test-output/corrections-20261107/regressions-red.log`.

After the corrections, the focused command was:

```sh
node --test --test-name-pattern='review-[1-5]:' test/application.test.mjs test/terminal.test.mjs
```

Exit status 0. Eight of eight passed, with zero failed/skipped/cancelled. The negative streaming test passes because the predicate correctly rejects final-only delivery. Finding 5 had no shared output predicate in the reviewed implementation, so its new negative predicate tests are not misreported as pre-existing red tests. Log: `.test-output/corrections-20261107/regressions-green.log`.

Final full offline command:

```sh
npm test
```

Exit status 0. All 28 tests passed, with zero failed, skipped, or cancelled. Duration: `8384.945083 ms`. All 20 prior checks remain present and passed. These checks use native fixtures and fresh test-owned resources, not external models. Log: `.test-output/corrections-20261107/unit.log`.

Syntax checks passed for all eight JavaScript files. `npm ls --depth=0` confirmed the same four pinned direct dependencies. Runtime remained Node `v25.8.1`, npm `11.11.0`. No install or Node 24 provisioning occurred.

```sh
for file in src/*.mjs test/*.mjs test/fixtures/*.mjs; do node --check "$file" || exit; done
npm ls --depth=0
```

### Re-review snapshot and exact remaining checks

The seven changed source/test files are `src/application.mjs`, `src/terminal.mjs`, `test/application.test.mjs`, `test/terminal.test.mjs`, `test/acceptance.test.mjs`, `test/fixtures/provider.mjs`, and `test/fixtures/reopen.mjs`. This verification record is the only changed plan document.

The generated unified source/test diff is `.test-output/corrections-20261107/changes.diff`. Original files, pre/post hashes, and check logs are retained in that directory. The final aggregate snapshot is:

```text
f3feda55f33a294e9cc33e23253603989d3eaeb9b5ae2cc3ce184c58841d3a00
```

It uses the same hash command as independent review:

```sh
shasum -a 256 src/*.mjs test/*.mjs test/fixtures/*.mjs README.md package.json package-lock.json .nvmrc .gitignore | shasum -a 256
```

```text
Pre-fix real pass and cleanup
  -> Four production regressions fail
  -> Scoped corrections and stronger streaming oracle
  -> Eight focused checks and 28 offline checks pass
  -> Independent re-review pending
```

No full real acceptance suite ran after these corrections. The next boundary is independent re-review, not acceptance approval. These checks remain outstanding:

- Re-review of the five corrections against the connected implementation and new regressions.
- Post-fix real P2/P3 evidence under the stronger actual-output predicates. Old recorder-only passes are not sufficient.
- The P5 fresh-request stage-selection defect, both required follow-ups, and final duplicate-completion checks. The pre-fix recovered render evidence does not complete P5.
- P6 actual native read/write/edit/bash through the unchanged real model/provider. Pre-fix evidence had no tool calls or marker file, and this correction pass did not change that model behavior.
- Node 24 baseline execution. Download/provisioning is still unapproved, and the unchanged baseline assertion remains non-passing on Node 25.
- Manual real-TTY input, incremental delivery, cancellation, quit, and terminal restoration.

Do not mark the slice DONE or revise the independent REJECT verdict based on the implementation writer's checks. The parent owns re-review, status, further acceptance authorization, and any additional scoped correction decision.

## Recovered checkpoint and bounded TTY correction (2026-11-08)

The recovered source aggregate was `686819e2cc365208c9a8744ac6cb8e3e534897f1a5588a38a4789856f4e8e7f6`. The correction author confirmed this aggregate before editing. The recovered logs in `.test-output/corrections-20261108/` record:

- `blocked-output-red.log`: three failures. `blocked-output-green.log`: five passes.
- `p5-selector-red.log`: nine failures and one pass. `p5-selector-green.log`: ten passes.
- `unit.log`: 41 passes, zero failures, skips, or cancellations, in `8390.247667 ms` on Node 25.8.1.

The recovered author reported eight successful syntax checks. The independent reviewer inspected the saved 41-test log rather than rerunning that full suite. The reviewer separately ran and approved the ten focused P5 checks. None of this evidence proved the TTY correction, live behavior, or Node 24 compatibility.

The exact saved probe in `.test-output/corrections-20261108/tty-probe-CBm14IPw/` exposed the remaining defect with actual installed Inquirer and simulated TTY streams. Its held prompt write bypassed the output guard. Cancellation returned with no output error listener and with `writableEnded:true`. Releasing EPIPE crashed the isolated child in 317 ms. Its peer completed before error injection, so that probe did not prove peer survival after the late error.

### Scoped change and I/O lifetime

Only `src/terminal.mjs`, `test/terminal.test.mjs`, and this append-only record changed. No P5 files, dependencies, public interfaces, or host ownership rules changed.

Each native Inquirer prompt now receives a fresh private Node Writable. The stream forwards writes through the existing pending-I/O guard and forwards the destination's TTY dimensions. Inquirer ends this owned stream rather than the borrowed output. A fresh stream permits later prompts after an earlier prompt ends.

Write callbacks still control stream progress. Cancellation does not wait for held output callbacks. Terminal detaches its Client, retains its private Context ownership, and clears the guard's notification reference before returning. The remaining guard observes late I/O without retaining Terminal's notification callback. It removes the borrowed output's error listener after the pending writes settle. The prompt stream removes its own error listener on close. Terminal does not close the shared Application or end, destroy, or unref borrowed streams.

```text
Inquirer -> prompt-owned Writable -> pending-I/O guard -> borrowed output
Cancel   -> Client detach -> clear notification -> Terminal returns
Late I/O -> callback/error observation -> retire pending-I/O listeners
```

Five self-contained tests use actual installed Inquirer in isolated children with simulated TTY input/output. Each child has an eight-second parent kill deadline and test cleanup. No ignored probe file is imported at test time. The tests cover:

- Caller cancellation and SIGINT returning before a held prompt callback. EPIPE is then injected while another Client's fixture work remains active. That work finishes only after injection.
- Separate host closure while the prompt callback remains held, followed by late error or success. The returned Terminal promise does not change its outcome.
- Empty, answered, and quit prompts on the same borrowed output. The output remains open after normal prompt completion and cancellation.

The error cases assert ownership before error injection. Node can auto-destroy its own Writable after EPIPE. That is not evidence that Terminal directly destroyed the borrowed stream. The late-success and normal-completion cases also assert that the borrowed output remains undestroyed. All cases check restored raw mode and signal listeners. Pending guards retire after callback release.

### Commands and saved evidence

All commands ran from the genu repository root. New evidence is in `.test-output/tty-correction-20261108-xGcoFtnf/`. Prior backups, including `.test-output/tty-correction-20261108/`, remain untouched.

```sh
node --test --test-name-pattern='^tty-output:' test/terminal.test.mjs
node --test test/terminal.test.mjs
npm test
for file in src/*.mjs test/*.mjs test/fixtures/*.mjs; do node --check "$file" || exit; done
```

The first command ran before the production edit and again afterward. Red: exit 1, five failures, zero passes. Three children reproduced uncaught late EPIPE. The other two exposed borrowed-output closure. Green: exit 0, five passes. Logs: `tty-red.log` and `tty-green.log`.

The focused Terminal command passed all 19 tests. Log: `terminal-green.log`. The single new full offline run passed all 46 tests with zero failures, skips, or cancellations in `7728.640833 ms`. Log: `unit.log`. Syntax checks passed for all eight actual project `.mjs` files. Log: `syntax.log`. Runtime: Node `v25.8.1`, npm `11.11.0`. All model work used fixtures. No acceptance command, external model request, server call, package patch, runtime download, or Git mutation occurred.

Baseline and corrected file copies, the exact three-file unified diff, command results, and checksums are retained in `baseline/`, `new/`, `changes.diff`, `commands.md`, and the `*.sha256` files. The new source aggregate is:

```text
4a51fe1217732a6f8bfeaf57565ab8db1ae1b12228518b0679789966ecd5f775
```

The aggregate uses the unchanged command:

```sh
shasum -a256 src/*.mjs test/*.mjs test/fixtures/*.mjs README.md package.json package-lock.json .nvmrc .gitignore | shasum -a256
```

Protected P5 hashes remain unchanged:

```text
0d9f90d17178a68eb087c7f7ee99dbc7e494847808fdc4722696f56990ba3d4b  test/fixtures/provider.mjs
8439860fe4fc0b845dfa040bbb1dc0b590daa8ea03729837de44722092af49c8  test/acceptance.test.mjs
86f69c17a9f951452e24fd0c00682daa240ddf0bf2c3a88bec750813920c38fd  test/application.test.mjs
```

This is an offline simulated-TTY correction, not manual real-TTY acceptance. Node 24 and all remaining live acceptance checks remain unverified. Overall slice approval remains withheld. Stop for independent Terminal review. The parent owns status, review records, and further acceptance authorization.

## User-approved P6 prompt clarification and one bounded original check

The user selected “Clarify the prompt” rather than relaxing the assertion. Only the P6 prompt literal in `test/acceptance.test.mjs:245` changed. The final file requirement remains exactly `beta\n`, five bytes. No trimming, normalization, tool implementation, provider, model, configuration, fixture, deadline, or Node 24 prerequisite changed.

Exact rendered prompt change:

```diff
-Use your tools in this order: write marker.txt with exactly alpha followed by a newline; read marker.txt; edit alpha to beta in marker.txt; run bash command "cat marker.txt". Do not use any other paths. After the tools finish, reply TOOL_OK.
+Use your tools in this order: write marker.txt with exactly "alpha\n" (\n means exactly one LF newline character, six bytes total, no extra newline or blank line); read marker.txt; edit alpha to beta in marker.txt; run bash command "cat marker.txt". Do not use any other paths. After the tools finish, reply TOOL_OK.
```

The new submitted prompt has 316 characters and no embedded LF or CR. Its two displayed `\n` sequences are literal backslash-plus-n notation. The JavaScript source uses `\\n` to preserve that notation. The saved input exactly matches the rendered prompt. The unchanged native read/write/edit/bash order, marker-only restriction, alpha-to-beta edit, bash command, and `TOOL_OK` instruction remain intact.

Before-copy, source diff, rendered old/new prompts, and scope assertions are in `.test-output/p6-prompt-aO5Gc8Go/`. The scope check proves that replacing each prompt literal with one common placeholder makes the before/after test files byte-identical. The complete P5 block is also byte-identical. Every other file in the source aggregate remains unchanged. `node --check test/acceptance.test.mjs` passed with exit 0; its stdout and stderr are retained.

One original-runner invocation ran on Node `v25.8.1`:

```sh
node --env-file-if-exists=.env --test --test-concurrency=1 --test-name-pattern='^(Node 24 baseline runtime|P6-terminal-and-tools: real native read/write/edit/bash in a test-owned workspace)$' test/acceptance.test.mjs
```

The runner exited 1 in `11030.070375 ms`. The unchanged `Node 24 baseline runtime` assertion failed because major version 25 is not 24. Separately, P6 failed in `10845.768916 ms` at `settledRender`: `input: empty or error-only answers do not pass.` Its final assistant entry 19, attributed to generation task 18, has `stopReason: stop` and empty content. Input receipt 8 nevertheless settled `done` against that entry. This is the observed failure, not a claim about its server-side cause.

Actual native execution reached write and read. Tool tasks 12 and 16 completed with non-error result entries 13 and 17. No edit or bash call/task/result was recorded. The normalized write call still supplied seven content characters with two trailing LF characters. The final marker contains exactly `alpha\n\n`, seven bytes, hexadecimal `616c7068610a0a`, not the required `beta\n`. Its SHA-256 is `1d9e9bdc4ffd505aa2ee64c024f8bece1a280d14e5b47807529fe12e8668effe`.

The tool-success loop, final file assertion, and `TOOL_OK` assertion were not reached because `turn()` threw first. No `TOOL_OK` final answer was observed. These unreached assertions are distinct from the established empty-answer failure and the observed incomplete tool sequence/file contents.

The original localhost prerequisite returned HTTP 200. Exactly one input, three serial generation requests, and three matching HTTP 200 responses were recorded. No second invocation, retry by this worker, resubmission, prompt iteration, server change, wire instrumentation, or capture-driver repair occurred. The original 150-second turn, 170-second P6, 5-second prerequisite fetch, and 15-second owned-process cleanup limits remain unchanged. No deadline expired. The original after-hook stopped owned host 11678, which exited 0 without a signal 20 ms after persisted settlement. Its recorded PID is no longer alive. No external process termination was needed.

Artifacts in `.test-output/p6-prompt-aO5Gc8Go/` include `acceptance-before.mjs`, `acceptance-after.mjs`, `verification-before.md`, `prompt.diff`, `old-rendered-prompt.txt`, `new-rendered-prompt.txt`, `scope-check.json`, syntax logs, `exact-command.txt`, runner stdout/stderr, extracted child stdout/stderr, `run-metadata.txt`, `exit-code.txt`, before/after snapshots and aggregates, `harness-summary.json`, `durable-summary.json`, and `summary.json`. The `original-harness` symlink preserves access to `.test-output/acceptance-4NhmUk/`, including `evidence.jsonl`, `P6/state.sqlite`, and `P6/marker.txt`. SQLite inspection was read-only after host exit. No stderr was discarded.

The baseline aggregate was `4a51fe1217732a6f8bfeaf57565ab8db1ae1b12228518b0679789966ecd5f775`. The new aggregate matched before and after execution:

```text
5b76e0cb8713e3b76275c9f9679b5fbe9a07b46cafa9a6e1962afbec15c52ef8
```

The new `test/acceptance.test.mjs` SHA-256 is:

```text
c2cfe10232423ea1fef271037f67fcf0404566e3b9d1f20a95f56c6ed91ce441
```

Only the authorized prompt literal and this append changed outside ignored artifacts. Native source and P5 semantics remain unchanged. This prompt-adjusted check is separate from the earlier unchanged-prompt run, which executed all four tools but failed the extra-newline assertion. The clarification did not produce a passing P6 run. No Node 24, manual real-TTY, full Product, or full-slice completion claim follows. Work stopped after the one authorized verification invocation.

## One user-authorized repeat with the clarified prompt unchanged

The user requested one more run to observe behavior. One invocation used the unchanged 316-character prompt and the existing original runner:

```sh
node --env-file-if-exists=.env --test --test-concurrency=1 --test-name-pattern='^(Node 24 baseline runtime|P6-terminal-and-tools: real native read/write/edit/bash in a test-owned workspace)$' test/acceptance.test.mjs
```

Runner exit was 1 after `8531.573417 ms`. The Node 24 assertion failed separately on Node `v25.8.1`. P6 failed after `8362.369292 ms` at `settledRender` with `input: empty or error-only answers do not pass.` No test, prompt, configuration, provider, model, server, or native source changed.

Chronological behavior: generation task 9 emitted one write call in assistant entry 11. Native write task 12 completed successfully and saved result entry 13. Its actual content argument, in JSON escaped notation, was `"alpha\\n"`: seven characters ending in a literal backslash and the letter n, not an LF newline. No read, edit, or bash call/task/result followed. Generation task 14 then returned empty assistant entry 15. Input receipt 8 settled `done` against that entry.

The marker exists and contains exactly the same seven bytes. Its JSON string is `"alpha\\n"`, hexadecimal `616c7068615c6e`. There is no LF byte. This nonempty file is distinct from the final assistant text, which is exactly `""`. The unchanged expected file content remains `beta\n`, five bytes.

The final assistant has `stopReason: stop`, `rawStopReason: stop`, no error message, and no content blocks or thinking characters. Native generation task 14 completed without an abort request. Recorded final usage is input 292, cache-read 668, output 1, reasoning 0, total 961 tokens. Saved evidence does not establish a model, server, or SDK cause.

The localhost prerequisite passed with HTTP 200. One input produced two serial generation requests and two matching HTTP 200 responses, plus the original single `/models` prerequisite request. P6's nonempty-answer assertion failed before the tool-success loop, exact-file assertion, and `TOOL_OK` assertion ran. No final `TOOL_OK` text was observed. No test was rerun again.

The original 170-second P6, 150-second turn, and 15-second owned-process cleanup limits remained unchanged. No deadline expired. The original after-hook cleaned up owned host 13080, which exited 0 without a signal 17 ms after settlement. Its recorded PID is no longer alive. No external process termination was needed.

Artifacts: `.test-output/p6-repeat-3GGecMA2/` retains the exact command, runner and child stdout/stderr, runtime/exit metadata, before/after snapshots and aggregates, and `summary.json`. Its `original-harness` symlink points to `.test-output/acceptance-rLh284/`, including `evidence.jsonl`, `P6/state.sqlite`, and `P6/marker.txt`. Only this run's evidence was inspected. SQLite was read-only after host exit.

The aggregate matched before and after: `5b76e0cb8713e3b76275c9f9679b5fbe9a07b46cafa9a6e1962afbec15c52ef8`. The saved prompt hash is `75e500024bc261c2d5d01a93d8859c3bf0a24da6b073c7d94d41bbaa5156cf52`, unchanged from the prior clarified-prompt run.

Unlike the prior clarified-prompt run, which executed write/read and left `alpha\n\n`, this run executed write only and left literal backslash-n bytes. Both ended with an empty final assistant and recorded normal stop. This append is the only non-ignored edit. No additional investigation, implementation change, or acceptance claim follows.
