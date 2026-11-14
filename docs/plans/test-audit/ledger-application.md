# Application test audit ledger

## Applied cutover note

The serialized candidate repairs A25 with an exact-null public list barrier and carries A23's list/done assertions into A38. Only then does it remove A23. Application now owns 40 declarations and 55 cases. The seven Harness predicates and local trace helper move to Runner without removal credit. A09 remains unchanged. Official line and branch coverage remain identical to the original baseline. A38 catches the early-list semantic mutation. A25 catches unguarded late delivery after settlement, but the proposed OR-to-AND mutation survives. See [results](results.md) for commands, source restoration hashes, and limits. Fresh reviewer `genu-test-preserve-application` approves the preservation evidence with no findings. The parent accepts the bounded audit, not the unmet removal target. The original ledger and proposal history below stay unchanged.

Read-only review at `dee1754ef9dff5f13bcd7f013dc2051b8f53a2ba`, on `chore/test-audit`.
This ledger covers all 41 declarations and 56 registered cases in `test/application.test.ts:99–1404`.
The seven declarations at lines 43–98 belong to Harness and are not classified here.

Result: **39 R, 1 F, 1 C, 0 D**. R means retain. F means retain and repair an assertion.
C means consolidate into an existing keeper after carrying the named assertions. D means delete without consolidation.
The single C offers one declaration, not several rows, toward the campaign target. It is not permission to delete now.
No source, test, fixture, dependency, configuration, or Git metadata changed in this lane.

## Scope, baseline, and limits

The whole default suite baseline is 101 declarations and 142 passing cases, with no failures or skips.
The campaign target is 21 removed declarations. Retention takes priority over that target.
This lane offers one conditional consolidation, leaving 20 declarations to find elsewhere if that consolidation passes later review.
The other 40 declarations retain named contracts. This is a complete lane review, not a sample of easy candidates.

The parent accepts the isolated Istanbul baseline and will reuse its exact tool and command after cuts.
There is no root-tooling promotion requirement for this lane.
Evidence is `docs/plans/test-audit/baseline.md`, `.test-output/test-audit-baseline-20261113T124427Z/inventory.json`, and `.test-output/test-audit-instrumentation-20261113T1256Z/handoff.json`.
The instrumenter is 6.0.3 and the coverage library is 3.2.2 in the ignored tool project.
Native Bun line coverage alone is not a valid branch baseline.

| Production owner | Istanbul lines | Istanbul branches |
| --- | ---: | ---: |
| `src/application.ts` | 449/468 | 373/429 |
| `src/chat.ts` | 94/144 | 102/135 |
| `src/terminal.ts` | 267/271 | 219/241 |
| Total | 810/883 | 694/805 |

The budget allows at most two percentage points of loss in each metric, both total and per production file.
Compare exact covered/total ratios, not rounded display percentages.
The accepted collector measures only the three exact production paths in the parent process. It does not merge child execution.
No new coverage run, test, mutation, runtime probe, installation, or live request ran during this review.
Every proposed coverage delta remains `unmeasured until cutover`. No speed benefit is claimed.

## Connected owner and evidence

```mermaid
flowchart LR
  Host -->|opens| Application
  Terminal -->|observes| Application
  Application -->|drives| Native
  Native -->|stores| SQLite
```

The full Application owner and both production callers were read.
`src/chat.ts:163–234` owns startup, storage transfer, fatal notification, and joined closure.
`src/terminal.ts:247–247,310–365` consumes attachment, listing, creation, opening, rename, deletion, submission, and views.
`src/terminal.ts:148–231` consumes task identity, completed-entry identity, initial snapshots, and closure reasons.
These are real public boundaries, not test-only wrappers.

Owner anchors in `src/application.ts`:

- Lines 80–157 validate persisted metadata, membership, saved models/cwd/extensions/tools, and ownership ancestry.
- Lines 175–228 reconcile answers and transfer storage ownership, including failed opening.
- Lines 244–316 retain admission jobs, report fatal ownership, and reacquire saved work after activation.
- Lines 318–410 serialize listing and title/tombstone settlement with refusal checks.
- Lines 412–512 stage a replacement, settle selection, join the source, and activate the candidate.
- Lines 514–674 own Client lifetimes, projection, redaction, frame cutoffs, and receipt-derived final answers.
- Lines 675–730 distinguish uncertain admission from a known submission wait and preserve request identity.
- Lines 759–800 attach without selection writes and close native work before environment cleanup.

The installed project-local `@earendil-works/pi-durable` package is version 1.2.0.
Its public `dist/types.d.ts:774–793` says watch stop does not join an already-running callback.
Its `dist/types.d.ts:811–849` defines atomic settlement, fatal commit errors, and Session closure.
Its `dist/harness/types.d.ts:567–668` defines inspection, bounded watches, paused scheduling, and reacquisition.
Installed `dist/harness/harness.js:21–80,145–179` and `dist/harness/submissions.js:30–60,119–205` confirm those call paths.
Installed `dist/env/node.js:1160–1164` cleans active child processes. Application must join native invocations before that cleanup.
No global Pi installation was used as native evidence.

All Application test bodies, inline helpers, parameter tables, and the complete `provider.ts` and `reopen.ts` fixtures were read.
Relevant Terminal/Host keepers below were read with their setup and helpers.
The live acceptance case bodies were read only for overlap, not executed or counted as default-suite keepers.
Fixture `reply` supplies provider messages but does not implement Application selection, admission, projection, or storage behavior.
The fault gates wrap actual public storage/native boundaries and then delegate to native behavior.
They do not justify retiring a production injection interface because Application exposes no such interface.

### History that changes the judgment

`git log` shows `1730885` introduced the TypeScript Application/test paths. The earlier implementation used `.mjs` paths.
`dee1754` adds the conversations/model work in one feature commit. Separate feature commits do not identify every regression's origin.
The tracked verification records supply that detail:

- `docs/plans/terminal-agent/slice-1-verification.md`, “Corrections for the five review findings,” records real regressions for tool-phase text, handoff/frame cutoffs, and known-identity reconciliation cancellation. These map to lines 500 and 535 here and Terminal lines 951–980.
- The same record explains bounded-watch collapse, stale completed-answer suppression, nonjoining watch stop, and the failed native-tool acceptance. A passing fixture is not proof that P6 is solved.
- `docs/plans/typescript-bun/verification.md` preserves original assertions through migration and records the later live P6 failure and missing manual TTY proof. Those do not justify deleting deterministic native-tool coverage.
- `docs/plans/conversations-models/verification.md`, “S2 Application/Host implementation” and its failures, records raw admission ownership, paused startup, concurrent-open loser classification, and acquisition/close ordering.
- The same record's S3 sections explain full-store refusal, actual waiting/completing states, raw settlement after cancellation, retained native history, and the native draft-write correction. These are separate state and persistence contracts, not interchangeable happy paths.

No private settings, auth files, user stores, live transcripts, or raw historical model captures were read.

## Complete declaration ledger

All paths in this table are `test/application.test.ts`. Ranges include the complete declaration body.
“Cases” counts registrations without changing declaration counts. Each table-driven declaration receives one mark.

| # | Lines | Exact declaration name | Cases | Mark | Evidence and credible failure |
| --- | --- | --- | ---: | :---: | --- |
| A01 | 99–124 | `shared-conversation-and-busy-policy` | 1 | R | Shared Clients must use the same native Conversation. Reject/steer/default follow-up, grouped receipts, unchanged-ID deduplication, observation before dispatch, and increasing revisions are asserted. Replacing native busy policy or resubmitting duplicates breaks this API proof. Owner 581–591,675–730. |
| A02 | 126–154 | `detach-render-and-wait-isolation` | 1 | R | Cancelled waits retain the admitted work and known submission identity. Detach must not cancel the borrowed parent or a peer, deliver late views, or spread observer failure. The actual surviving peer answer and closure reasons detect ownership mistakes. Owner 545–569,624–637,675–730. |
| A03 | 156–185 | `initial-active-replaced-collapsed-final` | 1 | R | Initial idle/active/settled views differ. Replacements and true text removal remain visible, while redacted/opaque thinking stays private. Idle attach replays the final without an active response. A cached transcript or missing redaction filter fails these assertions. Owner 601–674. |
| A04 | 187–215 | `successive-identical-answers-delayed-final` | 1 | R | A held storage projection spans a genuinely newer completion with identical text. The original Client must advance to B's task and peers retain B. A text-based final watermark or stale receipt delivery fails. Terminal line 638 holds a native result instead, not this storage projection. |
| A05 | 217–238 | `nonfinal-tool-rounds-and-delayed-final` | 1 | R | Three actual native tool rounds end with a terminating tool. Live task count, final task attribution, and receipt entry identity are asserted. Selecting the first tool-round answer or losing terminating-tool attribution fails. Terminal line 638 ends with a later generation, not this terminating round. |
| A06 | 240–259 | `sqlite-reopen-and-failures: invalid identity/input, failed open cleanup and uncertainty` | 1 | R | Unknown ID, initial observer failure, blank input, closed attachment, cancelled opening, exactly-once storage close, and retained cleanup error are separate boundary checks. The body uses MemoryStorage, despite the name. Failed-open cleanup or input validation regressions remain independently detectable. |
| A07 | 261–276 | `opening-and-shutdown-order: admission failure stays uncertain, fatality and joined cancellation` | 1 | R | An actual storage commit failure makes input admission uncertain with request identity, ends the Client as failed, and permits repeated close. The title is broader than its assertions. Treating a failed raw input admission as a known receipt or ordinary cancellation fails. Selection/tombstone faults are different boundaries. |
| A08 | 278–316 | `sqlite-reopen-and-failures: confirmed process exit before close/crash recovery` | 1 | R | Forked hosts exit before sequential SQLite reopen. Normal replay, missing model/cwd identities, pending recovery after SIGKILL/SIGINT, and follow-up settlement are checked through `reopen.ts`. Memory fixtures and excluded live P5 do not replace crash/storage/process proof. |
| A09 | 318–359 | `admission uncertainty preserves request identity and requires explicit unchanged-ID retry` | 1 | R | Cancellation after native admission but before returning its receipt reports AdmissionUncertain with cause/request ID. The raw admission keeps caller context values, parent lifetime survives, and explicit same-ID retry returns the admitted ID with one request. Removing raw ownership or automatic resubmission fails. |
| A10 | 361–383 | `native read/write/edit/bash execute only on fresh test-owned inputs` | 1 | R | Real CodingTools use a temporary cwd and marker. Four non-error results, bash output, and exact `beta\n` bytes prove actual execution. P6's historical no-tool failure makes this integration proof worth retaining, not redundant with mocked tool calls. |
| A11 | 385–401 | `pending attach never replays the prior completed answer on later partial frames` | 1 | R | A new attachment joins after an old final but during a new run. Every later view excludes that old final until the new final appears. Resetting the startup floor after the initial frame leaks old content. A03 has no earlier completed answer. |
| A12 | 403–427 | `unanswered and missing persisted answer are explicit failures, not empty success` | 1 | R | A native unanswered receipt has no answer and produces an Unanswered problem. A missing referenced entry rejects with ReconciliationFailed through an actual transaction proxy. Treating absent storage proof as empty success or masking the specific error fails. |
| A13 | 429–466 | `opening-and-shutdown-order: cancelled root setup, invalid cwd, native join precedes environment cleanup` | 1 | R | Cancellation after the root commit still closes storage with an uncancelled context. Active close joins provider invocation before environment cleanup and ends the waiter/Client correctly. A06's pre-cancelled opening never reaches this acquired-root path. |
| A14 | 468–498 | `collapsed native watch frames retain the receipt-final answer` | 1 | R | A real native tool commits 140 changes while projection is held. Fewer views prove bounded queue collapse, while the final answer/task remains exact. Assuming every watch frame arrives loses receipt-final attribution. General streaming tests never force native queue collapse. |
| A15 | 500–533 | `review-3: handoff final survives idle attach and newer completion during its initial read` | 1 | R | Native handoff removes active-context membership. Idle final retrieval and a held initial frame must respect their history cutoff and then advance monotonically. The tracked review records both failures. Ordinary SQLite replay does not exercise the cutoff race. |
| A16 | 535–576 | `review-4: cancellation after settlement keeps known identity through queued reconciliation` | 1 | R | Native receipt settles before cancellation while projection blocks final reconciliation. Failure must remain SubmissionWaitFailed with request ID, submission ID, cause, and a persisted done receipt. A09 cancels before the caller acquires a receipt and cannot protect this phase. |
| A17 | 578–604 | `non-joining watch stop: detach drains a held projection without any late observer` | 1 | R | Detach remains pending while a real projection callback is held. After release, detach joins it and no late view arrives. Native WatchHandle explicitly leaves running callbacks caller-owned. A02 detaches without a held projector. |
| A18 | 612–659 | `s2: one SQLite store retains selection, context, latest answer, and two configured defaults` | 1 | R | Same-store creation/open/restart preserves selection, title defaults, no invented answer, old context/model, and a fresh Conversation's new default without inherited context. Host line 1419 changes databases, not same-store Conversation creation. S3 line 1120 uses one model. |
| A19 | 661–679 | `s2: Clients keep separate current IDs and viewers never persist startup selection` | 1 | R | Attach/list currentness belongs to each Client, while only deliberate open/create changes startup selection. Reopening the current ID must deliberately select it. Reading through a new viewer must not write selection or close peers. Terminal line 160 cannot inspect all these Client invariants. |
| A20 | 681–709 | `s2: legacy list is noncreating and follows filtered-empty pages, owned rows, tombstones, and forks` | 1 | R | SQLite contains 520 owned rows, an empty filtered middle page, an ownerless fork, and a tombstone. Listing must finish paging without creating legacy metadata. Native records remain retained and owned/deleted opens refuse. Stopping at a filtered-empty page loses the fork. |
| A21 | 711–743 | `s2: candidate staging leaves source usable, emits nothing, and preserves borrowed lifetime` | 1 | R | Candidate acquisition blocks outside admission. Source can still submit, candidate emits nothing before commit, command cancellation after success does not kill the replacement, and borrowed lifetime cancellation leaves independent peers alive. Deriving replacement lifetime from command/source scope fails. |
| A22 | 745–769 | `s2: cancelled candidate and known acquisition failure preserve source and authentic errors` | 1 | R | Pre-cancelled creation, unsafe titles, invalid numeric IDs, and a real acquisition-read fault preserve source usability and selection. The saved created ID remains truthful. A forged native code cannot become an authentic management diagnostic. This is API/privacy validation, not just command parsing. |
| A23 | 771–795 | `s2: raw native admission retains the lane after caller cancellation` | 1 | C | Same held-submission admission ordering as stronger A38 at 1262–1290. Carry the pending `list()` assertion and explicit retry's done-status assertion into A38 before removal. Full candidate evidence follows below. |
| A24 | 798–850 | `s2: paused startup validates ${kind} before any new dispatch` | 9 | R | All nine rows retain saved agent/history and assert zero requests before rejection. Selected/unselected/owned work, cwd, extensions, tools, model-tools, and deleted ancestry exercise distinct startup validation. A missing check can otherwise dispatch or silently replace saved work. Row evidence follows below. |
| A25 | 853–876 | `s2: cancellation during candidate acquisition discards only the candidate` | 1 | F | Keep this mid-acquisition cancellation regression. It asserts committed creation, unchanged selection, a surviving source, no views, and a retained candidate row. Its no-view/selection checks run immediately after gate release, before an explicit raw-job join. Repair the observation barrier, not the contract. |
| A26 | 878–901 | `s2: concurrent opens have one winner and an independent Client remains active` | 1 | R | Two real staged opens share a source. Exactly one succeeds and activates, while the loser reports authentic ClientClosed and a peer submits. The S2 history records the wrong cancellation classification. Serial or single-candidate tests cannot detect a two-winner handover. |
| A27 | 903–924 | `s2: cancellation during raw selection reports uncertainty, then finishes committed handover` | 1 | R | A held selection commit starts before waiter cancellation. The caller sees uncertain mutation/selection, but release still commits selection, detaches the source, and emits one initial view. Cancelling raw settlement or falsely reporting rollback fails. A39 changes metadata without handover. |
| A28 | 926–953 | `s2: postcommit cancellation joins old projection before activation and drops stale delivery` | 1 | R | Selection is committed while an old projector remains held. Activation waits for its join. Cancellation reports committed state, old delivery stays sealed, and release activates once with one native request. A17 does not select or activate a replacement. |
| A29 | 955–994 | `s2: uncertain native selection is fatal and close starts before joining a blocked acquisition` | 1 | R | A real selection commit fault produces SelectionUncertain and authentic fatal ownership without exposing native text. A separate held native watch acquisition requires native close to start before its join. Reversing shutdown order deadlocks. This is not the environment-cleanup order in A13. |
| A30 | 996–1016 | `s2: hidden idle root does not block a saved selection, but invalid metadata never falls back` | 1 | R | A hidden root has unusable model/cwd while a valid saved selection opens. Selecting that deleted root then fails without new requests. Validating every idle record is wrong, but silently falling back from a tombstone is also wrong. A24 covers unfinished work, not idle exclusions. |
| A31 | 1018–1043 | `s2: startup metadata validation rejects corrupt shapes and versions without fallback` | 1 | R | Nine internal cases seed real documents with extra keys, noncanonical IDs, unsafe titles, bad flags/container/selection, absent membership, and a new version. Startup refuses with exact authentic classifications and no dispatch. Normal generated metadata cannot prove migration/corruption handling. |
| A32 | 1045–1083 | `s2: paused recovery reconciles an unselected input and routes owned problems to the ownerless ancestor` | 1 | R | Saved unselected work dispatches only after initial attach, retains user context, and later exposes its final. A nested blocked Conversation's problem appears under its ownerless ancestor, never the unrelated selected Client. Root-only child recovery does not test either routing rule. |
| A33 | 1085–1118 | `s2: committed source cleanup failure notifies fatal ownership, but observer failure stays local` | 1 | R | Native watch-stop failure after committed selection reports committed fatal ownership without rollback. A candidate observer exception remains local and a peer still submits. Conflating observer errors with owner cleanup failure either kills healthy peers or hides fatal ownership. |
| A34 | 1120–1170 | `s3: five operations share one SQLite store and retain logically deleted native history` | 1 | R | SQLite CRUD preserves record/agent/provider/task/entry/receipt data and tombstones only metadata. Restart retains selection. A native fork from the hidden parent still receives saved context. Terminal line 338 checks fewer record families and no reopen/fork, so it cannot replace this storage proof. |
| A35 | 1172–1199 | `s3: rename trims safely, keeps selection and saved agent, and refreshes later views` | 1 | R | Unsafe/pre-cancelled/no-op rename leaves legacy metadata absent. Same-title rename performs zero writes, valid rename changes future titles without agent/selection mutation, and peer title changes invalidate old deletion confirmation. Terminal syntax tests do not prove the Client storage/API defaults. |
| A36 | 1201–1229 | `s3: deletion distinguishes current, startup selection, attached, changed title, missing, and deleted` | 1 | R | Direct Client calls assert each refusal and list status, cancelled no-mutation behavior, valid tombstoning, absent/deleted targets, sealed source, and invalid numeric IDs. Terminal line 492 only reads refusal summaries before calling delete, so it cannot prove these direct mutation guards. |
| A37 | 1231–1260 | `s3: a staged native acquisition pins its target against logical deletion` | 1 | R | An actual native watch acquisition holds an opening pin. Peer list/delete refuses, but peer rename remains available. Final handover refreshes the staged title. Terminal line 539 checks pre-confirmation refusal at an earlier acquisition point, not title refresh or direct deletion enforcement. |
| A38 | 1262–1290 | `s3: raw admission cannot be overtaken by delete after the private input waiter cancels` | 1 | R | After private wait cancellation, a raw submission remains owned. Delete cannot overtake settlement, then refuses actual all-store work, then succeeds after work completes. This is the keeper for A23. Carry its listing assertion before deletion of A23. |
| A39 | 1293–1318 | `s3: ${kind} owns raw metadata settlement after cancellation` | 2 | R | Both rename and delete hold a real metadata commit after cancellation. Each reports uncertain wait, blocks later list, then exposes the durable result with unchanged selection and usable source. Neither operation's branch is a substitute for the other. |
| A40 | 1321–1381 | `s3: all-store ${kind} work refuses deletion of an idle unrelated Conversation` | 7 | R | Actual SQLite task/receipt states in another Conversation refuse deletion, still permit rename, retain records, and dispatch no model work. Receipt-only rows explicitly have no tasks. Row evidence follows below. This guards the declared composition precondition, not arbitrary escaped native writers. |
| A41 | 1384–1404 | `s3: an unknown post-write failure reports uncertainty and retains durable metadata` | 1 | R | Storage writes the tombstone, then throws. The API/fatal signal retain uncertainty and the exact private cause without printing it. Reopened SQLite proves deletion committed and native history remains. A pre-write selection fault cannot prove truthful post-write uncertainty. |

### Table rows without count inflation

A24 is one declaration with nine registered rows. Every row is R:

| Row | Independent contract |
| --- | --- |
| `selected` | Missing model on the saved selected Conversation blocks startup. |
| `unselected-queued` | An unselected queued input must validate before resume. |
| `unselected-placed` | An unselected placed input must validate before resume. |
| `owned-background` | Owned/background work must validate its resolved saved model. |
| `cwd` | Missing saved cwd preserves native ENOENT identity at startup. |
| `extension` | A saved absent extension must fail rather than silently disappear. |
| `tool` | A saved absent tool must fail rather than silently disappear. |
| `model-tool` | An absent model-tool addition must fail through its separate saved representation. |
| `deleted-owner` | Work whose ownerless ancestor is deleted cannot run after restart. |

A39 is one declaration with two R rows. Rename settles a title, while delete settles a tombstone.
They share a mechanism but leave different durable data and use different guards.

A40 is one declaration with seven R rows:

| Row | Independent contract |
| --- | --- |
| `blocked` | Unregistered work remains unfinished even without runnable provider work. |
| `background` | Background work is included in the whole-store refusal, unlike ordinary foreground-idle checks. |
| `waiting` | A real native waiting task still owns unfinished work. |
| `completing` | A real native completing task still owns unfinished child work. |
| `queued-input` | Receipt-only queued input blocks deletion even when there are no tasks. |
| `placed-input` | Receipt-only placed input also blocks deletion. |
| `queued-write` | Passive queued writes are work, not only user-input receipts. |

A31's nine corruption cases are a loop inside one test body, not nine declarations or nine registered cases.
A01 and A06 also carry several assertions inside one declaration. Splitting those assertions is not deletion credit.

## Ranked consolidation evidence

There are no D candidates. There is exactly one high-confidence static C candidate.
It is ready for the parent's independent layer review, not for immediate cutover.

### Rank 1: A23 into A38

- Candidate: `s2: raw native admission retains the lane after caller cancellation`, `test/application.test.ts:771–795`.
- Actual detection: cancelling a waiter while `Storage.commit` holds a real submission must return AdmissionUncertain. A later `Client.list()` must remain pending until that raw commit settles. An explicit unchanged-ID retry must finish done.
- Production seam: `src/application.ts:249–256,328–350,675–730`. `withAdmission` retains its raw job, `submit` strips private wait cancellation from admitted native work, and `list` shares the admission lane.
- Non-test callers: Terminal submits ordinary input at `src/terminal.ts:363`, lists at 310 and 319, and deletes at 333. Host starts/joins Application close at `src/chat.ts:202–219`. These calls require the same ordering after private waits end. No native handle escapes through these callers.
- Existing stronger keeper: `s3: raw admission cannot be overtaken by delete after the private input waiter cancels`, `test/application.test.ts:1262–1290` (A38). It already holds the same submission write, cancels the waiter, checks AdmissionUncertain, refuses overtaking deletion, checks WorkPending, completes the same-ID retry, and then deletes successfully. It adds an actual harmful mutation consequence to the shared ordering proof.
- Assertions to carry before removal: enqueue `worker.list(ctx)` while the submission commit is still held. Track its resolution separately from deletion and assert it remains pending after the existing event-turn barrier. After release, await both operations and assert the listed target has `work_pending`. Also assert the existing same-ID retry receipt is `done`. Keep A38's final successful deletion after completion.
- Boundary of consolidation: do not replace the list assertion with the delete assertion alone. Listing and deletion each call `withAdmission`; a future list-only bypass must still fail the keeper. The added observation uses the same held admission, not an unrelated race or new scenario.
- Stronger proof that remains: A38 with the carried list assertion proves the exact old read-ordering observation plus safe deletion ordering. A09 at `test/application.test.ts:318–359` independently retains unchanged-ID receipt identity and one-request deduplication. No identity assertion is invented in the removed test.
- Test-support code unlocked: remove only A23's local MemoryStorage commit override, two deferred gates, `hold` flag, `listed` flag, and duplicate open/attach/retry setup. A38 already owns equivalent setup. No shared fixture export becomes dead.
- Production code unlocked: none. `withAdmission`, admission tracking, native submit, and list remain used by real callers and retained tests. Do not remove them or introduce a replacement seam.
- Coverage delta: `unmeasured until cutover`, total and per production file, lines and branches. Zero unique lines is neither assumed nor used as the reason.
- Readiness: assertions not carried, independent layer review not performed, post-cut coverage not measured. Removal count now is zero. Maximum proposed removal is one declaration/one registered case after those gates.

This recommendation does not combine independent API, storage, security, or regression proofs to reach a numeric target.
The old test's only scenario is the same held raw-admission event already present in the stronger keeper.

## Assertion repair, retained false positives, and overlap

A25 remains F, not a removal candidate.
Its cancellation happens during acquisition after durable creation, unlike A22's already-cancelled command.
The current assertions immediately after `release.resolve()` cannot rule out a later candidate activation or view.
Use a public settlement barrier before the final checks. For example, wait until the retained candidate row no longer reports `deleteRefusal: 'opening'` through `source.list(ctx)`.
That transition occurs after the candidate job releases its pin in `manage`'s `finally` at `src/application.ts:507–509`.
Then assert zero candidate views, root startup selection, the retained created row, and no attached candidate.
Preserve the existing authentic Cancelled/committed/unchanged outcome and surviving-source submission assertions.
Do not add a production reset hook, getter, timer extension, or replacement test for new code.
This repair was not implemented or tested here.

The main false positives are retained for these reasons:

| Apparent duplicate or weak pattern | Retention decision |
| --- | --- |
| A04 versus Terminal identical A/B output | Storage projection delay and native receipt-result delay are different races. The first checks Application's watermark, the second checks Terminal's per-task printed offsets. Keep both. |
| A05 versus Terminal multiple tool rounds | The Application case terminates in tool round three and checks final task/entry identity. Terminal's case returns a later generation and checks rendered offsets. Keep both. |
| A06 versus A13 opening cleanup | Pre-cancelled open and cancellation after native root commit acquire different resources. Keep exact storage close and uncancelled cleanup checks. |
| A09 versus A16 cancellation | Unknown receipt identity and known settled receipt reconciliation require different error codes. Historical review found the latter bug. Keep both. |
| A17 versus A28 draining | Plain detach and post-selection source join have different observable order. Keep both rather than merge an independent handover regression. |
| A18 versus A34 SQLite CRUD | Two configured defaults and no inherited context in a new same-store Conversation are absent from the S3 one-model case. Keep both. |
| A20's 520-row fixture | Empty filtered pages are a real pagination contract. Fixture size or slowness is not a deletion reason. |
| A24/A40 row families | Saved-work validation and full-store quiescence are independent contracts. Different states are not interchangeable coverage rows. |
| Native fault wrappers in A12/A29/A33/A41 | Each gates real native/storage settlement or cleanup and asserts an external result. They do not merely assert a private call shape. |
| A10 versus excluded live P6 | Native tools with a fake provider prove local integration. P6 asks a real model to choose tools and remains historically failing. Neither proof replaces the other. |

### Precise cross-lane keepers and their limits

These names identify surviving overlap. None alone authorizes deletion of a retained Application declaration.
The cross-lane owner must retain them or re-review the dependency before any future cut.

| Existing keeper | Precise proof and limit |
| --- | --- |
| `test/terminal.test.ts:35–46`, `terminal streams readable thinking and answer without duplicate final; pipe quit/EOF` | Asserts incremental printed bytes, once-only final, no opaque/redacted disclosure, and one native request. It does not inspect every raw Application view or busy policy. |
| `test/terminal.test.ts:160–194`, `S2 terminal: create, list and open stay local; activation replays once and clears presentation` | Asserts currentness, replay once on each activation, no commands in model messages, and borrowed output lifetime. It does not prove SQLite restart/default-model semantics. |
| `test/terminal.test.ts:338–392`, `S3 terminal: all five operations share SQLite history and keep commands and actual confirmation out of model input` | Asserts real warning/confirmation order, local-only command bytes, selected ID, native record/agent/entries retained. Application A34 additionally checks provider/tasks/receipts and restart/fork context. |
| `test/terminal.test.ts:471–490`, `S3 terminal: peer rename during confirmation requires a new warning and exact reconfirmation` | Asserts refusal and a new warning before exact reconfirmation. Direct API title comparison remains in A35/A36. |
| `test/terminal.test.ts:492–524`, `S3 terminal: current, startup-selected, attached and store-busy targets are refused before confirmation` | Asserts refusal text and absence of confirmation, not direct `Client.delete` error guards. Keep A36/A40. |
| `test/terminal.test.ts:539–568`, `S3 terminal: an opening target is refused before confirmation without holding the admission lane` | Holds native conversation acquisition and checks local refusal. A37 holds watch acquisition and checks direct delete plus late-title refresh. |
| `test/terminal.test.ts:617–636`, `terminal signal while waiting detaches only Client and restores listeners` | Asserts process listener restoration, no durable-generation cancellation, and a usable peer. It does not join a held Application projector. |
| `test/terminal.test.ts:638–698`, `nonfinal-tool-rounds-and-delayed-final: identical A/B preserve their own printed offsets` | Asserts distinct tasks, identical text, exactly two finals, and each old tool-round thought once. It holds native `wait`, not Application storage projection. |
| `test/terminal.test.ts:951–980`, `review-2: tool phase preserves streamed answer for existing and joining Clients` | Asserts a joining raw View already contains the committed tool-phase answer and both Terminals print it once. This is a historical Application regression already owned through the Terminal boundary. Do not duplicate or retire it as a renderer-only test. |
| `test/terminal.test.ts:1178–1207`, `host-catalog: real Host persists declared defaults without replacing a saved model` | Real Host/SQLite proves saved model retention and curated missing-model diagnostics. It does not create multiple Conversations in one store. |
| `test/terminal.test.ts:1419–1530`, `host-catalog: native Completions and SQLite preserve history across defaults and missing models` | Real native HTTP protocol and SQLite prove model identity, auth, context, no missing-model dispatch, and retained data. New defaults use a fresh database, so this is not a replacement for A18's same-store creation contract. |

No entire Application test is misplaced into another owner's suite.
A05 and A10 include native tool integration but exercise Application's environment and answer attribution through its public API.
A06's SQLite label, A07's broad shutdown label, and A05's delayed-final label exceed their actual bodies.
These are optional name corrections, not deletion credit or new test requirements.
No in-scope skips exist. The Harness declarations at lines 43–98 remain unclassified by this lane.

## Short layer-retirement proposal

Retire only the duplicate raw-admission read scenario A23 into A38 after the named assertions move.
Keep the real storage/provider boundary and its existing deferred gate. No whole file or fixture can retire from this lane.

| Layer | Proposal | Code unlocked |
| --- | --- | --- |
| Duplicate inline raw-admission scenario | Retire A23 after A38 covers pending list and done retry. | One local commit override, deferred gates, flags, and duplicate fixture/open setup. |
| Shared deterministic provider and reopen fixture | Retain. | None. They support crash/recovery, tool integration, Terminal, Host, and live acceptance. |
| Application public Client boundary | Retain. | None. Every method has real Terminal callers. No test-only export, production hook, reset, global, or injection parameter was found. |
| Candidate cancellation observation | Repair A25 in place. | None. Use the existing public opening-pin observation, not a new seam. |

The simpler alternative is to leave A23 unchanged and remove zero declarations from this lane.
That is preferable if carrying its list assertion complicates the keeper or the independent layer review finds a lost contract.
Do not move A18's default-model assertions into the S3 one-model test merely to gain another deletion.
Do not collapse A09/A16 or A17/A28 into unrelated scenarios for declaration credit.

Before any cut, the parent must perform the separate independent layer review.
Later cutover must preserve the named keepers, carry assertions first, run owner/sibling checks, and use the accepted identical Istanbul command.
Compare the total and every production file to the two-point line/branch budget.
Mutation checks belong to the later preservation phase, especially a list-only admission bypass.
No such result is claimed here.

A proposed future guidance gate follows the actual duplicate found here: before adding another raw-admission race test, name the existing gated native scenario.
Extend its observations only when they describe the same event. Keep different cancellation phases and durable outcomes independent.
This is a proposal, not an edit to `AGENTS.md` or global guidance.

## Preservation receipt

Read-only commands confirmed pinned HEAD and branch, empty staged paths, and no tracked diff for `src`, `test`, manifest, lock, or runner/compiler configuration.
Initial and final source hashes match the pinned feature verification record:

| File | SHA-256 |
| --- | --- |
| `src/application.ts` | `0f66c8fc02f60af56710fa004b0375471ee18ecc22d2ed0288d34e574c77f5d6` |
| `src/chat.ts` | `ac38f97e47247fb3a5ab989adb12dc90311672d41062b801964fc5fe1004f33c` |
| `src/terminal.ts` | `86f68c15c79d3f7d20f26b4ef927864204533ad100085a313828c9db80c849ce` |
| `test/application.test.ts` | `4bee849c6f717f8a5b76607b73d30cc5d535f87d36e20abdc79b8dba15e3bf3b` |

The ordered tracked payload checksum is `af4a6b826ee10c092767d79f9ceb270c07107229acdd37b7c2e07d795a696786`.
Recipe: `git ls-files src test package.json bun.lock bunfig.toml tsconfig.json | xargs shasum -a 256 | shasum -a 256`.
The same read-only recipe returned that value before and after drafting this ledger.
The raw index was not hashed before this lane. No before/after index-byte claim is made.

Only this lane's ledger was written. Other lanes share the checkout and own their separate ledgers.
No primary-checkout access, staging, commit, push, merge, branch change, source/test deletion, install, or recursive agent occurred.
Live-model controls, real acceptance scope, deadlines, cleanup budgets, and historical P6/manual-TTY/recovery-causality limits remain untouched.
The lane is a static review with one conditional consolidation and one retained assertion repair, not a completed pruning campaign.
