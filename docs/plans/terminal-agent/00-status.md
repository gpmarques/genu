# Status: genu terminal agent

## Approval and scope

- Gate 1 — Product: APPROVED 2026-10-27.
- Gate 2 — Architecture: APPROVED, including Design A amendment recorded 2026-11-06; original baseline approved 2026-10-29.
- Gate 3 — Program Design: APPROVED after independent review and expanded proposal.
- Gate 4 — Slice plan: APPROVED by explicit user selection.

**Slice 1: IN PROGRESS, not DONE.** Deliver exactly one complete end-to-end slice. Use ponytail + karpathy-guidelines for implementation and ponytail-review for independent review. Do not reopen completed gates or repeat Design It Twice.

Design approval hash: `9c659ee22a449e66dc23af6b3554a8aed5c6b8b1c9b73813fbb1a76da4f4acad`. Slice-plan approval hash: `f312c54cb77b0f06f57ad1532887827b05490770bf9b2300de5eb9615ab42fd6`. These identify reviewed documents before approval bookkeeping, not implementation approval.

## Current delivery sequence

1. The user authorized committing/pushing the current JavaScript/npm baseline, then migrating to TypeScript + Bun as a separate change. Do not mix migration implementation into the initial publication.
2. Create **public** GitHub repository `gpmarques/genu` using existing authentication. User approved repository-local commit identity `Guilherme Marques <13891876+gpmarques@users.noreply.github.com>`; do not change global Git configuration.
3. Keep the planning/diagnostic notes. Publication audit found no secrets or concrete security blocker; the user approved redacting identifying local paths/environment details and labeling historical status passages. Bounded cleanup is complete: 14 notes were edited, four needed no changes, and the parent removed this status file's absolute project path. Historical hashes identify pre-redaction snapshots. Source, tests, README, dependencies and model/server settings remain unchanged. Cleanup evidence is retained locally under `.test-output/publication-cleanup-9RaKo3Yr/`.
4. **Baseline committed and pushed:** `7b368d86157d533b91b44a54e5303a286ab8df3a`, public [gpmarques/genu](https://github.com/gpmarques/genu). Exactly 33 approved files committed; `main` tracks `origin/main`, GitHub default is `main`, remote/local SHA matched and working tree was clean on delivery. Fresh prepublication checks passed 46/46 offline tests and 8/8 syntax checks on Node25.8.1. One documentation EOF blank line was removed before commit; cached whitespace check passed. Push succeeded once; successful-push stderr was not retained, but exit/upstream/visibility/remote SHA were verified. Evidence: `.test-output/initial-publication-iPiijM4Y/`. This publication is NOT completed Product acceptance.
5. **TypeScript + Bun migration preflight is complete**; follow [migration status](../typescript-bun/00-status.md). Installed Bun1.3.10 was incompatible, but the user-authorized isolated stable Bun1.4.4 evaluation passed native Storage probes and all46 unchanged offline tests without a custom adapter. Global Bun/source/tests/config remain unchanged. Environment-loading differences still need an explicit design. Migration Gate1 is user-approved. The user then delegated all further permissions to autonomous self-review with verifiable milestone evidence. Migration Gates2–4 passed parent self-review with recorded design/probe evidence. The TypeScript+Bun implementation and offline evidence are frozen at `8d3c6b107907aad9aa0a048f9543aee77a3a7d3d88449afa7108f477cb3dedfe`:55/55 primary and isolated tests, strict project typecheck, unchanged native graph and fixture-backed Node-to-Bun recovery. Parent reviewed the evidence summaries; independent connected-code review APPROVED with no findings and independently passed strictcheck/55 tests on the unchanged hash. Live preflight then found that Bun's node:test wrapper includes cleanup inside the body timeout, unlike the verified Node baseline. Zero live selections ran. The test-only correction reports62/62 primary/isolated checks and strict coverage of11 files, with production code and live bodies unchanged. Targeted review reproduced a late input write; the307f62 correction now has independent APPROVAL with zero late writes in the reproduced scheduling gap, strict11-file checking and64/64 tests. The one-shot migrated live selection has now run: runtime, P1–P4 and both P5 recovery/follow-up cases passed; P6 failed the first native-read success assertion, with no tool results/marker. Cause remains unknown; exact-file/final-token assertions were not reached. All11 Hosts exited, no retries/deadline extensions occurred, and manualTTY remains unverified. See the migration verification for current evidence; historical results below remain historical. Migration implementation/bounded verification are complete with these limits, and separate normal publication is authorized after the final hygiene check; the delivery receipt records the actual Git outcome. Original full Product acceptance is still IN PROGRESS because P6/manualTTY remain incomplete. Parent owns planning/status edits; preserve native pins and unresolved acceptance history.

The sections below retain implementation and acceptance evidence. Historical reports of stopped agents, source hashes and then-pending tasks describe their recorded checkpoints, not the current delivery sequence above.

## Recovered pre-TTY checkpoint (historical)

The long Terminal/P5 correction pass ended with a provider/agent error after 265m6s, without a final report. The user requested continuation. Both its retained-context handoff and an independent read-only disk/process inventory have now returned. Do not restart implementation or overwrite recovered work.

**Last independently checked source aggregate hash, before the active fresh-session TTY correction:**

`686819e2cc365208c9a8744ac6cb8e3e534897f1a5588a38a4789856f4e8e7f6`

```sh
shasum -a 256 src/*.mjs test/*.mjs test/fixtures/*.mjs README.md package.json package-lock.json .nvmrc .gitignore | shasum -a 256
```

- The original five implementation-review findings were corrected and independently checked at previous snapshot `f3feda55f33a294e9cc33e23253603989d3eaeb9b5ae2cc3ce184c58841d3a00`. That review remained REJECT because its output cleanup introduced a blocked-write cancellation hang. See [review record](slice-1-review.md).
- The recovered pass implements nonblocking output cleanup and the P5 fresh-content selector. Five files changed: `src/terminal.mjs`, `test/terminal.test.mjs`, `test/application.test.mjs`, `test/acceptance.test.mjs`, and `test/fixtures/provider.mjs`.
- Independent inventory inspected the new saved red/green logs and **41/41 passing offline tests**, zero failed/skipped/cancelled, on Node 25.8.1. This was log inspection, not an independent rerun. Author also reports all eight syntax checks passing. Source timestamps precede the final logs/hash.
- A bounded actual-Inquirer/simulated-TTY probe has now PROVED a remaining defect at this snapshot: Terminal returns on cancellation and the peer/host cleanup can finish, but the held prompt write has no surviving error listener. Releasing it with EPIPE crashes the isolated child; prompt cancellation also leaves the borrowed output `writableEnded:true`. Artifacts: `.test-output/corrections-20261108/tty-probe-CBm14IPw/`. This is not manual real-TTY acceptance.
- The inventory found no matching genu test Node processes using a bounded filter. Git still reports untracked project files; no reset/staging/commit occurred. `slice-1-verification.md` has not yet been updated for this correction pass.

Recovered artifacts: `.test-output/corrections-20261108/`:

- `blocked-output-red.log`: 3 failed; `blocked-output-green.log`: 5 passed.
- `p5-selector-red.log`: 9 failed, 1 passed; `p5-selector-green.log`: 10 passed.
- `p5-historical-replay.json`: both archived recoveries select later changed content, not restored partials. This does not prove follow-ups.
- `unit.log`: 41 passed, approximately 8.39s, recorded 2026-11-08 01:50:53 −0300.
- `changes.diff`, `snapshot-before.sha256`, `snapshot-after.sha256`.

## Implementation review checkpoint — Terminal and P5 corrections approved

**Independently reviewed aggregate before the user-authorized P6 prompt clarification, matching at start/end:** `4a51fe1217732a6f8bfeaf57565ab8db1ae1b12228518b0679789966ecd5f775`.

`genu-review-interface-comparison` returned **APPROVE for Terminal corrections, no findings**, closing both blocked-output cancellation and Inquirer late-EPIPE/borrowed-output closure. Each prompt has a fresh owned forwarding Writable using the pending-I/O guard; cancellation and host cleanup do not await held callbacks, late errors are contained, resources retire and successive prompts remain usable. Tests inject late EPIPE while another Client is still active and prove its later completion. The three P5 hashes remain unchanged, so P5-only approval remains valid. All reported implementation-review findings are now closed; real Product acceptance remains incomplete.

Independent checks on Node25.8.1: `npm test`46/46, zero failed/skipped/cancelled, approximately7.784s; all8 syntax checks passed. This includes19 Terminal tests. Author additionally recorded five new regressions red before production edit and green afterward. Evidence: `.test-output/tty-correction-20261108-xGcoFtnf/`; [review record](slice-1-review.md); [verification history](slice-1-verification.md). Only `src/terminal.mjs`, `test/terminal.test.mjs`, and append-only verification history changed in the TTY pass. Both authors and reviewer have stopped. SimulatedTTY does not satisfy manualTTY acceptance.

## P6 and correction history

1. **User-authorized P6 prompt clarification completed; its one verification FAILED.** Only the prompt literal and verification append changed. Submitted prompt was316characters on one line, explicitly requesting quoted `alpha\n`, exactly one LF/six bytes/no blank line. Syntax passed; author verified all other source/config/P5 code byte-identical. New aggregate `5b76e0cb8713e3b76275c9f9679b5fbe9a07b46cafa9a6e1962afbec15c52ef8`; acceptance.test.mjs hash `c2cfe10232423ea1fef271037f67fcf0404566e3b9d1f20a95f56c6ed91ce441`. Write/read succeeded, edit/bash absent; final assistant text empty, so later tool/file/TOOL_OK assertions were not reached. Marker and saved write arguments contained `alpha\n\n` (seven bytes). Node24 prerequisite failed separately onNode25.8.1. Runner exit1 after11.03s, no deadline expiry; owned host exited0 and ended. Evidence: `.test-output/p6-prompt-aO5Gc8Go/`; verification appended. No further edit/rerun. The bounded read-only metadata inspection is complete; that task has ended. Final generation task18/assistant entry19 records `stopReason:stop`, `rawStopReason:stop`, terminal/completed, `abortRequested:false`, no errorMessage, and ZERO content blocks/text/thinking/tool calls. Usage: input29, cache-read957, output29, reasoning0, total1015; no request token limit recorded. Three generation requests/three HTTP200 responses plus one successful /models prerequisite. No recorded length-limit stop/error/abort/deadline failure. Raw chunks were not captured, so server-empty-output versus normalization/filtering or another cause remains unknown; instruction-following failure is not established. Evidence: `.test-output/p6-prompt-aO5Gc8Go/original-harness/P6/state.sqlite` and adjacent `evidence.jsonl`. No new run or change occurred.
2. `genu-review-interface-comparison`: **P5 correction APPROVED, no findings.** Independently ran `node --test --test-name-pattern='^p5-stage:' test/application.test.mjs`:10 passed, zero failures/skips/cancellations on Node25.8.1. Aggregate and the three scoped file hashes were checked; see [review record](slice-1-review.md). The latest Terminal review reconfirmed these three P5 hashes unchanged. This approval does not satisfy real P5 recovery/follow-up acceptance.
3. Terminal correction review is complete and recorded above; reviewer is idle. Do not repeat completed correction/review work. Implementation correction approval is not real acceptance completion.
4. `genu-capture-p6` stopped after the diagnostic child failed during bootstrap, before Application/SQLite: ZERO input submissions/HTTP requests/retries. Child exit1 after155ms; stderr was discarded, so the exception is unknown. No server/normalization/tool conclusion is possible. Evidence: `.test-output/p6-capture-l4tnDECI/`; exact command `node --env-file-if-exists=.env .test-output/p6-capture-l4tnDECI/driver.mjs`. Limits were setup60s, turn including setup150s, overall170s, cleanup15s; no deadline/forced kill, no owned hosts remained. Source aggregate unchanged4a51fe12…. Diagnosis note appended. Worker is stopped. The user subsequently instructed **“Run the original tool check against the existing server.”** One unchanged original P6 invocation has now completed. All four native tools succeeded in order (write/read/edit/bash), but the exact file assertion failed: `marker.txt` was `beta\n\n`, not `beta\n`. The saved write-call content already supplied two newlines; this does not establish a file-tool mutation bug. `TOOL_OK` appeared in the final answer, but that assertion was not reached after the file assertion failed. Five generation requests/five HTTP200 responses belonged to one input/run, with no rerun. Node24 prerequisite separately failed on Node25.8.1. Runner exit1 after~15.03s; owned host exit0, no remaining owned hosts/deadline expiry. Original P6/cleanup limits170s/15s unchanged. Logs/hashes: `.test-output/p6-original-RJ9Se1Cu/`; original evidence: `.test-output/acceptance-C9KXEl/evidence.jsonl`, SQLite/marker underP6/. Stderr retained. Source aggregate unchanged4a51fe12…. The prior zero-tool outcome did not recur; its historical cause is not established. P6 remains non-passing. Do not trim tool output or weaken expected bytes. The later user-authorized prompt clarification and its single verification run are described in item1; no automatic retry is allowed.
5. Complete the required post-fix real acceptance, runtime and manual evidence, and final independent review before marking DONE.

`genu-diagnose-acceptance` has completed its offline task; do not resume it merely to check status or repeat the probe. Reports arrive automatically. The first capture failed before any request. Original P6 ran all four tools but failed exact bytes. The clarified-prompt P6 also failed, now after write/read with empty final text. Saved final-generation metadata confirms an empty message with normal stop, not its cause. The user-authorized **one additional unchanged run** has completed and worker stopped. Only write executed successfully (task12/result13); read/edit/bash absent. Its supplied argument and file were seven bytes `61 6c 70 68 61 5c 6e`: alpha followed by literal backslash+n, NOT a newline. Next generation had stop/rawStopReason=stop, no error, zero content blocks, output1/reasoning0/total961 tokens, and empty final text. P6 failed nonempty-answer assertion; tool/file/TOOL_OK assertions were not reached. One input, two generation requests/two HTTP200 responses plus successful server prerequisite. P6 took8.36s; runner exit1 after8.53s; host exit0 and ended, no deadline expiry. Node24 failed separately onNode25.8.1. Evidence `.test-output/p6-repeat-3GGecMA2/`; verification appended; aggregate unchanged5b76e0cb8713e3b76275c9f9679b5fbe9a07b46cafa9a6e1962afbec15c52ef8. Same prompt now yielded write-only/literal backslash+n rather than prior write/read/two LF bytes; both ended empty with normal stop, cause unknown. No further run, investigation, source/config change or instrumentation is assigned. No post-fix full real acceptance suite has run.

## Real acceptance: established facts and missing proof

These are **pre-fix** real results, not acceptance of the current snapshot:

| Check | Evidence |
| --- | --- |
| P1 startup/default Conversation | Passed real entry-command and reopen checks. |
| P2 readable thinking and answer streaming | Old recorder assertions passed, but did not prove actual Terminal delivery. Stronger current predicates await a real run. |
| P3 answer-only streaming | Same old-recorder limitation; actual Terminal streaming remains unverified. |
| P4 idle reopen/context | Passed real multi-turn/reopen/context-dependent follow-up checks. |
| P5 interruption/recovery | SIGINT and SIGKILL both settled and rendered within 150s, without resubmission. The old selector mistook restored partial text for fresh output and stopped before required follow-ups/duplicate-final checks. Current selector is corrected but real P5 remains incomplete. |
| P6 tools/terminal behavior | No native tool call/result/task or marker file; response was ordinary instruction text. Manual real-TTY evidence remains missing. |

All 11 hosts from that pre-fix real pass exited before correction source edits. The historical roughly 150-second recovery stall was not reproduced in those two cases, but its cause is still unknown; do not claim a fix for it.

**Node 24 remains unverified.** Current checked runtime is Node 25.8.1/npm 11.11.0. The user did not approve a runtime download or installation. Do not remove/weaken the Node 24 check to manufacture a pass.

## P6 diagnosis checkpoint

See [acceptance-diagnosis.md](acceptance-diagnosis.md) for exact commands and evidence.

- The full 241-character P6 prompt reached durable admission unchanged. Saved system metadata contains all four tool declarations.
- One isolated offline native Completions replay used the saved message/tool declarations, dummy auth, pre-import network tripwires and pre-HTTP abort. It reached `onPayload` once, recorded zero network attempts, and preserved the prompt plus four function-tool schemas.
- That reconstruction did not replay Harness/Models dispatch or establish the historical wire request, raw response, normalization or server behavior. Do not claim request forwarding or model incapability has been proved.
- The failed run's server-reported responseModel was `yuxinlu1/gemma-4-12B-coder-fable5-composer2.5-v1-GGUF`, while the configured request alias was `qwen3.5-0.8b-bf16`. This is a clue, not a cause or permission to change configuration.
- Historical hypotheses included an ordinary server/model response despite tool exposure, request/template handling losing tool exposure, or normalization missing a tool representation. Later runs executed native tools but also produced empty final messages; raw responses remain uncaptured. No live capture is currently assigned.

## Fixed implementation boundaries

- Project: this repository's root. Fresh genu-only state; no demo migration, login/picker, Conversation-management UI, extra transports or background service.
- Publication baseline: three production files, `src/chat.mjs` (host), `src/application.mjs` (deep Application), `src/terminal.mjs` (Client); JavaScript ESM, Node >=24, npm, Pi AI/pi-durable/Chord 1.2.0 and `@inquirer/input` 5.1.7. TypeScript + Bun migration is user-requested only after the baseline commit/push; no migration changes have begun. Preserve the native-library pins unless a further change is approved.
- Host owns Models/Registry; Application owns Storage, Harness and execution environments. Native Harness is the execution owner; Conversation is a handle. No coding-agent AgentSession, second execution/persistence loop, copied transcript, speculative managers or public test knobs.
- Multiple logical Clients share one Application/Conversation in one process. Borrowed Contexts remain untouched; Client/wait cancellation uses private scopes. Detach or render failure must not withdraw admitted input, cancel another Client, or close the host. Native watch stop does not join an active callback: drain owned observation work and join native execution before environment disposal.
- Preserve native busy/grouped answers, immutable request IDs, admission uncertainty, unsuccessful outcomes, task-based stream/final reconciliation, actual readable thinking only, and latest-answer-only idle replay. Foreground command exit closes the host; last-Client detach does not.

For the output-cancellation correction: never destroy/end/unref borrowed streams, add a production timeout/hard exit/global exception handler, or let Terminal close the shared Application. Cancellation must not await blocked output callbacks, while native work still drains. Handle late output errors safely, retire listeners once outstanding I/O settles, and do not promise that an already-returned call can report future errors.

## Deferred startup protection

The user explicitly said **“Let's ignore this issue for now then.”** Operate one running genu instance per store; this is a precondition, not an enforced guarantee. Do not add or research database flags, locks, PID/heartbeat/keeper schemes, platform restrictions, guard dependencies or competing-owner tests. This deferral does not waive recovery, cleanup or input-admission correctness.

## Verification and safety limits

- All six Product checks remain required. Fixtures/pipes/Node25 success do not substitute for actual model/tool/SQLite/recovery, Node24, or manual real-TTY evidence.
- Interruption budgets: setup60s; reopen through persisted recovered settlement AND render150s; a separate150s from recovered render through prompt readiness, follow-up admission, settlement AND render; cleanup15s. These are test limits, not production timeout policies. Error-only completion, timeout or resubmission cannot pass.
- Trace restore → request → HTTP response receipt → fresh readable content → persisted settlement → render. HTTP receipt is not first body byte. Correlate only serial, unambiguous requests; confirm old host exit before reopening its store.
- Preserve the user-managed model server, credentials, user state, demo and unrelated projects. Use fresh test-owned resources. No server restart/config change, credential discovery/dumps, global installs, Git staging/commits/remotes/pushes, branch/worktree operations or unrelated edits without explicit approval.
- Genu is a fresh integration. Demo source, tests, fixtures, drivers and prose must not be copied or closely adapted; no tracked demo license was found. Its worktree and uncommitted streaming patch remain untouched.

## Sources and resume guidance

Approved [Product](01-product.md), [Architecture](02-architecture.md), [Program Design](03-program-design.md), [Slice plan](04-slices.md), and [CONTEXT.md](../../../CONTEXT.md) are authoritative. Pinned installed native1.2.0 sources/tagged docs establish SDK contracts; global coding-agent0.99.1/current main do not. See [source evidence](source-evidence.md), [design review](gate3-review.md), [implementation review](slice-1-review.md), [verification history](slice-1-verification.md), and [acceptance diagnosis](acceptance-diagnosis.md).

The paused native MCP plan, unrelated pi-config work and demo work are outside this task. Follow the current delivery sequence above, retaining the unfinished slice's verified evidence and unresolved acceptance. Do not restart completed implementation work or deferred startup-guard research; evaluate the newly requested language/toolchain migration separately after publication.
