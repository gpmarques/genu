# Terminal audit ledger

## Applied cutover note

Terminal retains all 31 actual Terminal/native integration declarations and 45 cases. Only the pure streaming predicate T32 moves intact into Runner under Harness ownership. The separate Host block and its local helpers move into Host. These moves earn zero removal credit. No Terminal assertion, native prompt case, output-lifecycle case, helper, or production path is removed. Host/Terminal siblings and final official coverage pass. Coverage is unchanged from the original baseline. Fresh reviewer `genu-test-preserve-host-terminal` approves the retained bodies and preservation evidence with no findings. The parent accepts the bounded audit. See [results](results.md) for commands and automatic review receipts. The original classifications and history below stay unchanged.

The Terminal lane has no ready deletion or consolidation candidate. It retains all 32 declarations. Each declaration guards observable output, input safety, lifecycle behavior, or the streaming evidence used by acceptance. Similar names do not establish duplicate proof.

This is a read-only review at `dee1754ef9dff5f13bcd7f013dc2051b8f53a2ba` on `chore/test-audit`. Only this ledger is written. No test, coverage run, mutation, runtime probe, install, or Git change runs in this phase. The parent owns the second review and any later edits.

## Scope and baseline

This lane owns exactly the 32 declarations at `test/terminal.test.ts:35–1030`, which register 46 cases. The later Host declarations are overlap evidence only. Their marks belong to the Host lane. Tables count once per declaration. All rows in each table receive the same mark here.

The campaign target remains at least 21 removals from 101 declarations, with 142 registered cases at baseline. The retention rule takes priority. This lane supplies zero ready removals, not 14 removals from table expansion. The parent must determine the campaign gap after combining lanes.

The baseline reports 142 passing cases, zero failures, and zero skips. These are inherited results, not new executions. Sources are `baseline.md` and `.test-output/test-audit-baseline-20261113T124427Z/inventory.json`. The latter records each declaration, table, registered name, and passing outcome.

The official baseline is `.test-output/test-audit-instrumentation-20261113T1256Z/handoff.json`, with `summary-78022.json` beside it. Istanbul versions remain locked at instrumenter 6.0.3 and coverage library 3.2.2 in that ignored tool project. The root manifest and lock remain unchanged.

| Production file | Covered/measured lines | Covered/measured branch slots |
| --- | ---: | ---: |
| `src/application.ts` | 449/468 | 373/429 |
| `src/chat.ts` | 94/144 | 102/135 |
| `src/terminal.ts` | 267/271 | 219/241 |
| Total | 810/883 | 694/805 |

The budget permits at most two percentage points of loss for lines and branches, both in total and in each production file. Use exact ratios, not rounded display percentages. Candidate coverage deltas are unmeasured. No coverage benefit is predicted.

The parent must reuse the baseline command after any authorized cut:

```sh
TOOL=.test-output/test-audit-instrumentation-20261113T1256Z
"$BUN" test --no-env-file --no-install --preload "./$TOOL/preload.mjs" \
  ./test/application.test.ts ./test/terminal.test.ts ./test/runner.test.ts
```

`BUN` means the verified binary recorded in the handoff, revision `1.4.4+38afee6c8`. This coverage observes only the parent process and the three exact production paths. Copied Hosts and child programs do not inherit the preload. Native Bun coverage has no branch records and is not an alternate branch baseline.

## Reading map and boundary

Locations below refer to the pinned files. `T` means `test/terminal.test.ts`, `A` means `test/application.test.ts`, `P` means `test/fixtures/provider.ts`, and `S` means `src/terminal.ts`. These aliases keep evidence readable without machine-specific paths.

The review read all 32 complete bodies, their tables, and their helpers. It also read all of `src/terminal.ts`, `src/chat.ts`, `src/application.ts`, and the four support files: `provider.ts`, `reopen.ts`, `runner.ts`, and `acceptance-case.ts`. Related Application tests, all Runner tests, the acceptance caller, and the relevant Host tests supplied overlap evidence. No acceptance entrypoint was imported or executed.

`src/chat.ts:199–217` is the production caller of `runTerminal`. Its stop callback starts Application closure before Terminal returns. `src/application.ts:48–67` defines the View and Client contract. Application owns native work and joined Client cleanup. Terminal borrows input/output, presents Views, parses local commands, and owns only its cancellation scope.

```mermaid
sequenceDiagram
    participant Host
    participant Terminal
    participant Client
    participant Output
    Host->>Terminal: start
    Terminal->>Client: attach
    Client-->>Terminal: observe
    Terminal->>Output: write
    Terminal-->>Host: notify
    Host->>Client: close
    Output-->>Terminal: settle
    Terminal-->>Host: return
```

The diagram shows normal completion. Cancellation can return before a held output callback settles. That separate branch needs independent proof.

Installed local manifests confirm pi-durable 1.2.0, pi-ai 1.2.0, and Inquirer input 5.1.7. `node_modules/@inquirer/core/dist/lib/create-prompt.js:48–107` pipes a MuteStream into the supplied destination and ends it during cleanup. Terminal therefore needs a fresh owned prompt stream. `node_modules/@earendil-works/pi-durable/dist/session/observation.js:185–188,265–275` shows that native watch stop settles closure without joining an already running callback. Application joins its own projection work. Neither fact permits deleting the output or stale-delivery regressions.

## Declaration ledger

`R` retains the stated contract. `F` retains a contract but requires repair of a weak assertion. `C` requires a named existing stronger keeper and any carried assertions before removal. `D` requires a named keeper or evidence that no contract exists. There are no `F`, `C`, or `D` marks.

Each row names the actual failure its assertions detect. References to other tests explain overlap, not an unproven replacement. Full table titles retain their source placeholders. Table values appear in the cases column.

| ID | Baseline location and exact declaration name | Cases | Mark | Contract and failure evidence |
| --- | --- | --- | --- | --- |
| T01 | `T:35` terminal streams readable thinking and answer without duplicate final; pipe quit/EOF | 1 | R | Readable channel labels, incremental concatenation, final deduplication, and no redacted/opaque thinking leak. `T:40–45` checks the actual transcript, one final occurrence, one request, and absent secret/signature text. `S:125–195,251–272,358–365` supplies presentation and pipe handling. A renderer that repeats the final or prints hidden thinking fails. `A:156` observes Views, not Terminal bytes. |
| T02 | `T:48` S2 output-drain: slow successful output preserves the final answer before normal return | 1 | R | Normal exit must deliver the complete answer and quit echo before return, even when Host closure starts first. `T:59–66` checks full bytes, one request/stop, borrowed-output lifetime, and listener retirement. `S:46–51,224–231,373–388` owns this distinction. A cancellation-only keeper does not catch premature normal return. |
| T03 | `T:70` S2 output-drain: cancellation during normal drain returns before one held callback; late `${lateFailure ? 'error' : 'success'}` retires it | 2: false/true | R | Expected Host closure does not cancel normal drain, but subsequent caller cancellation must interrupt it without a second physical callback. `T:88–105` checks completed native work, pending return before cancellation, one write, restored signals, one temporary error guard, and its retirement after late success/EPIPE. `S:24–36,100–104,224–231,373–388` owns it. T25 starts at blocked initial output, not after completed work and normal stop. |
| T04 | `T:110` S2 output-drain: `${failureSource}` failure interrupts normal drain and preserves error identity | 2: output/client | R | Both an output callback error and an active Client failure must interrupt a held normal drain with the original object. `T:124–137` checks pending drain first, exact identity, one forwarded write, retirement, and borrowed output. `S:109–112,224–231,373–392` has separate error sources. T24 has no normal-stop/drain phase. Neither row replaces the other. |
| T05 | `T:141` S2 output-drain: normal stop notifier failure retires output without joining its callback | 1 | R | A notifier throw on ordinary quit must bypass normal drain, preserve its identity, return with held I/O, and retire the remaining guard later. `T:151–157` checks each outcome. `S:100–104,373–392` contains the cleanup-error gate. T10 already has an aborted signal, so it cannot detect erroneous drain admission after a normal notifier failure. |
| T06 | `T:160` S2 terminal: create, list and open stay local; activation replays once and clears presentation | 1 | R | Command activation resets Terminal display state, replays one saved answer per activation, leaves empty Conversations empty, and labels this Client's current selection rather than a peer's startup selection. `T:169–193` checks repeated same-ID opens, untitled creation, list labels, exact answer count, one request, and no command leakage. `S:198–221,303–347` owns these output rules. T12 performs CRUD but lacks the repeated-activation and competing-current-label controls. |
| T07 | `T:196` S2 terminal: malformed and future commands never become model input; precommit failure keeps source usable | 1: 18 inputs inside body | R | Slash commands with invalid IDs, future names, extra arguments, or controls remain local errors. A genuine missing target leaves the source usable. `T:197–207` checks one error per command, one ordinary request, safe echo, a curated failure, and the later answer. `S:277–301,348–356` owns parser/recovery behavior. `A:745` accepts numeric API inputs, not lexical commands. T13 focuses on rename/delete, not this grammar. |
| T08 | `T:210` S2 terminal: stale source observation and closure cannot print or cancel activated replacement | 1 | R | Old observer and closed-promise callbacks must not affect a replacement. `T:231–240` injects both late deliveries after activation and requires no stale bytes plus a successful target answer. `S:198–205,224–230` holds two identity guards. `A:926` proves Application drops stale delivery, not that Terminal rejects a callback already holding its old observer. |
| T09 | `T:243` S2 terminal: unknown failure after committed activation stops without trusting native diagnostic fields | 1 | R | An unknown exception after replacement activation must stop, preserve identity, suppress private text, and prevent later input. `T:248–266` activates through the real open before throwing a forged error, then checks replacement ID, one stop, rejection identity, and no diagnostic or later echo. `S:348–356` must reject the changed-token path even when fields claim unchanged selection. T18 keeps the token unchanged and tests a different guard. |
| T10 | `T:269` S2 terminal: stop notifies owner before blocked command joins; notifier failure does not skip cleanup | 1 | R | Cancellation must notify Host before joining a blocked management call, and a notifier exception cannot skip detach. `T:280–297` holds open, checks detach has not started inside notification, releases open there, and requires exact notifier failure, one stop, completed detach, open output, and no listener. `S:100–104,235–238,373–388` owns order. Application shutdown tests do not call this Terminal callback. |
| T11 | `T:300` S2 terminal: EOF during a native model wait notifies owner without waiting for the model | 1 | R | Live pipe EOF must interrupt Terminal's own model wait without aborting durable work. `T:309–315` requires return before model completion, one stop, provider still unfinished and un-aborted, and open borrowed output. `S:251–271,358–385` handles the prefetched EOF. T22 uses SIGINT, not readline EOF. Buffered command input is a distinct control, not a replacement. |
| T12 | `T:338` S3 terminal: all five operations share SQLite history and keep commands and actual confirmation out of model input | 1 | R | End-to-end command routing, truthful non-erasure warning before confirmation, exact confirmed deletion, saved-history preservation, per-Conversation context, and model-input isolation. `T:357–391` checks agent/entries before and after rename/delete, warning order/content, hidden list membership, deleted-open error, selected ID, four requests and their context. `S:303–356` owns the interaction. `A:1120` proves deeper storage retention but never reads a confirmation or renders the warning. |
| T13 | `T:394` S3 terminal: strict rename/delete syntax and controls stay local; valid rename preserves internal spaces | 1: 21 malformed inputs inside body | R | Rename/delete lexical grammar and control-safe echo must reject locally while a valid title retains internal spaces. `T:396–411` checks all error counts, missing-target diagnostics, no warning/prompt for invalid targets, no unsafe text, one ordinary request, and no command leakage. `S:277–301,311–321` owns the parser. `A:1172,1201` cannot detect accepting `01`, extra lexical arguments, or accidental prompt admission. |
| T14 | `T:414` S3 terminal: wrong, empty and unsafe confirmation is consumed once, never submitted or deleted | 1: seven confirmations inside body | R | Confirmation is an exact, untrimmed, one-line decision, not a new command or model input. `T:415–434` includes empty, wrong case, leading/trailing spaces, wrong ID, injected slash command, and control text. It checks zero real-delete calls, cancellation text, retained list membership, unchanged selection, and zero requests. `S:325–332` owns exact matching. API deletion tests have no confirmation reader. |
| T15 | `T:439` S3 terminal: `${ending}` during confirmation stops without calling delete | 4: buffered EOF/live EOF/caller/SIGINT | R | Every listed pipe termination cancels an unfinished confirmation without deletion or leakage. `T:448–466` drives distinct timing/source paths and checks zero delete calls, retained target, one stop, zero requests, open output, no error guard, and restored signals. `S:251–271,325–332,373–388` owns them. T20 uses Inquirer, not readline buffering. The EOF rows exercise different `inputClosed`/prefetch timing and remain separate cases. |
| T16 | `T:471` S3 terminal: peer rename during confirmation requires a new warning and exact reconfirmation | 1 | R | The displayed title is part of deletion consent. `T:475–488` renames through a real peer, requires `TitleChanged` and the rerun instruction, confirms the target survives, then checks a new warning and successful exact confirmation. `S:325–332,351–354` owns presentation/recovery. `A:1172,1201` proves title rejection but not renewed warning or interaction recovery. |
| T17 | `T:492` S3 terminal: current, startup-selected, attached and store-busy targets are refused before confirmation | 1 | R | Terminal must translate four refusal reasons and avoid a misleading deletion prompt. `T:508–521` checks reason-specific output, absent warning/confirmation, and exactly the peer's existing model request. `S:318–322` maps public refusal values to text. `A:1201,1321` proves API refusal, not these labels or pre-confirmation routing. T19 covers the fifth mapping. |
| T18 | `T:526` S3 terminal: raw native-shaped rename failure is not trusted or printed | 1 | R | An unchanged active token must still require an authentic management error before printing or continuing. `T:528–536` injects forged `InvalidInput`/`mutation:none`, requires original rejection, no private text/curated-looking diagnostic/later input, zero requests, and one stop. `S:351–355` authenticates origin. T09 changes the token first and can pass even if authentication is removed. Host diagnostic tests do not execute Terminal's catch. |
| T19 | `T:539` S3 terminal: an opening target is refused before confirmation without holding the admission lane | 1 | R | A real held native acquisition must expose `opening` without preventing Terminal list/refusal and quit from completing. `T:543–566` gates native acquisition, requires the specific reason and no confirmation, completes Terminal before releasing acquisition, then joins the peer. `S:318–322` renders it. `A:1231` proves the native pin but never exercises this Terminal sequence. |
| T20 | `T:571` S3 terminal: native TTY confirmation `${response}` restores raw mode and borrowed output | 5: exact/wrong/EOF/caller/SIGINT | R | Actual Inquirer prompts must preserve exact confirmation semantics and restore terminal resources after every listed outcome. `T:575–605` checks warning, resulting membership, zero requests, at least two raw-mode activations, final raw mode/keypress cleanup, open output, retired guards, and signal restoration. `S:52–61,252–259,325–332` owns the TTY branch. T15 is not a substitute for native prompt cleanup. |
| T21 | `T:609` terminal replaces non-prefix text and removes old thinking without inventing content | 1 | R | Actual asserted contract: a non-prefix answer replacement starts a new labeled line and the extended replacement final appears once. `T:610–614` drives `old` to `new` to `new answer` and checks those bytes/count. `S:136–141,148–158` owns it. `A:156` supplies View-level replacement proof, not Terminal formatting. The name's broader thinking-removal phrase is not independent proof of an internal offset reset. No deletion follows from that title overclaim. |
| T22 | `T:617` terminal signal while waiting detaches only Client and restores listeners | 1 | R | SIGINT during Terminal's own active submission must cancel its wait, restore signal listeners, leave native work alive, and allow a later Client to finish. `T:626–635` checks those outcomes. `S:235–238,358–385` owns the signal/wait path. T11 tests pipe EOF. T26 tests a held TTY prompt while a peer owns work, not Terminal's own submission wait. |
| T23 | `T:638` nonfinal-tool-rounds-and-delayed-final: identical A/B preserve their own printed offsets | 1 | R | Answer identity must come from task/entry attribution, not equal text or whichever task is currently visible. `T:640–695` holds A's native receipt wait after several real tool rounds, starts identical B, then releases both. `T:693–697` requires distinct task IDs, equal answer text, two printed answers, and each old thought only once. `S:132–158,193–195` owns offsets/pruning. `A:187,217` validates Views/task attribution, not these printed offsets. T30 has one terminating answer, not delayed identical A/B. |
| T24 | `T:700` review-1: asynchronous EPIPE fails only Terminal and leaves another Client active | 1 | R | A pre-return asynchronous output failure must not crash Host, cancel the borrowed parent, write again, or abort another Client. `T:701–741` uses a child so an uncaught error fails it. Inner assertions require exact EPIPE identity, no later writes, retired listeners/signals, live peer, and eventual peer answer. `S:18–36,109–112,368–392` owns it. T26 injects only after Terminal already returned, when error reporting intentionally differs. |
| T25 | `T:746` blocked-output: `${cancellation}` returns before callback release, late `${lateFailure ? 'error' : 'success'}` retires safely | 3: SIGINT/error, caller/error, caller/success | R | Cancellation at held initial pipe output must return without cancelling the caller's lifetime or waiting for the callback. Host can close before the late callback; the sole guard must then retire. `T:756–780` checks return-before-release, parent abort state, stream ownership, closed storage, one guard, and final zero guards. `S:24–36,63–70,100–104` owns it. T03 starts after normal stop and completed native work. T27 uses actual prompt forwarding instead. |
| T26 | `T:912` tty-output: `${cancellation}` returns before held prompt EPIPE; active peer survives injection | 2: caller/SIGINT | R | Held actual Inquirer output must not block return. A late EPIPE must remain contained while another Client is still active and must not settle or abort that peer. `T:784–908` is the complete shared child helper. `T:837–883` checks peer pending before/after injection, exact borrowed state/guard count, then successful completion. Both cases also check raw mode, keypress, parent cancellation, signals, and child exit. `S:52–70` owns prompt forwarding. Pipe output never exercises Inquirer's destination-ending behavior. |
| T27 | `T:919` tty-output: host closes before held prompt callback; late `${error ? 'error' : 'success'}` is safe | 2: true/false | R | Application/storage cleanup must finish while native prompt I/O remains held; late success and EPIPE must retire the guard without changing the returned outcome. `T:854–871,886–908` checks storage closed before release, ownership before injection, guard retirement, raw mode/signals, and clean child exit. T26 keeps the host alive for peer work and cannot prove this ordering. |
| T28 | `T:926` tty-output: empty, answered and quit prompts keep borrowed output open | 1 | R | Multiple real prompts must reuse borrowed output safely even though each Inquirer prompt ends its destination. `T:820–835` drives empty input, ordinary input, then quit. It checks successive rendered prompts, one native answer/request, open/undestroyed output, and retired listeners. `S:52–61` must allocate a fresh prompt stream. T20 does not exercise the empty-input prompt cycle or an answered model turn. |
| T29 | `T:930` review-1: output failure does not erase independent primary and cleanup errors | 1 | R | Coincident output, submit, and detach errors must all survive with identity. `T:934–948` injects each error at its real boundary and checks all three objects in `AggregateError` plus retired output listener. `S:368–392` assembles Terminal errors. `test/runner.test.ts:104` tests `runCase`, not this independent assembler. T04 checks one failure at a time. |
| T30 | `T:951` review-2: tool phase preserves streamed answer for existing and joining Clients | 1 | R | Native tool termination must not erase committed streamed text or print the final twice, including for a Terminal that joins during tool execution. `T:953–979` holds a real terminating tool and requires both Terminals' answer counts, the joining initial View text, and visible pre-settlement answer. `src/application.ts:602–625` projects committed tool-phase text; `S:136–195` renders it. T23's continuing tool rounds and delayed A/B do not assert this joining/terminating case. |
| T31 | `T:983` review-5: actual Terminal delivery `${buffered ? 'at settlement must fail' : 'grows during generation'}` | 2: false/true | R | Streaming evidence must observe actual output delivery before provider completion, not merely growing Views. `T:984–1012` records completion via a native hook and bytes via Writable callbacks. Both rows require growing native Views. The buffered row proves every delivered byte is late and the predicate rejects it; the live row must pass. `P:184–220` is the oracle. `test/acceptance.test.ts:180–219` uses it but is excluded and unexecuted, not a default-suite keeper. |
| T32 | `T:1016` review-5: whole-thinking reveal, split labels, and final-only answers are not streaming | 1 | R | The helper must reject whole-thinking reveal, partial-label false growth, final-only answers, and invented thinking while accepting genuine no-thinking growth (`T:1017–1028`). The first case deliberately places unfinished `agen` after the thinking channel. Counting it as prior-channel content creates false thinking growth and makes the expected rejection fail. `P:190–215` owns partial-label exclusion and timed growth. T31's native buffer case does not isolate these parser rules. This helper control belongs to Harness, but moving it is not deletion. |

Counts: `R=32`, `F=0`, `C=0`, `D=0`. Registered cases: 46 retained. No table row is counted as a declaration removal.

## Assertion scope and misplaced ownership

T32 is not a negative control that passes for an unrelated reason. Its first sample contains one complete thinking reveal followed by a split `agent>` label. Without the partial-label exclusion at `P:193`, `agen` becomes extra content in the previous thinking channel. The recorded samples then falsely satisfy timed thinking growth, while the later answer also grows. The expected thinking rejection therefore detects the parser regression. The final-only, no-thinking positive, and invented-thinking assertions each address their stated guard as well. No repair or added assertion is recommended.

T32 tests only `assertTerminalStreaming`, not Terminal production. Treat it as misplaced helper verification owned by Harness. Keep its declaration in the campaign count. The parent can place it with provider-helper controls during a separately authorized owner cleanup. No new suite, test routing, or file move is required for this ledger. No disabled declarations occur in this lane.

T21's title also overstates what its assertions prove. Retain its genuine non-prefix replacement regression. Do not claim it proves erasure of already printed thinking or all internal thinking-offset resets. A narrower name is optional clarity, not a removal or a reason to add tests for unrelated code.

## Existing keepers and rejected deletion comparisons

These are the strongest inspected overlaps. None catches the complete same failure as the compared Terminal declaration. They are not `C` candidates. In particular, passing through the same production lines is not an assertion keeper.

| Contract group | Existing proof and precise baseline location | Remaining Terminal distinction |
| --- | --- | --- |
| Readable/hidden thinking and replacement | `A:156`, `initial-active-replaced-collapsed-final`, checks snapshots, redacted thinking, final task identity, and idle attachment. | T01 checks labels, actual hidden-byte absence, and final count. T21 checks the non-prefix printed line boundary. |
| Saved state and local CRUD | `A:612`, `s2: one SQLite store retains selection, context, latest answer, and two configured defaults`; `A:1120`, `s3: five operations share one SQLite store and retain logically deleted native history`. | T06 checks repeated activation/reset and a peer's different startup selection. T12 checks actual command/confirmation parsing, exact warning order, and model-input exclusion. |
| Current selection and deletion refusal | `A:661`, `s2: Clients keep separate current IDs and viewers never persist startup selection`; `A:1201`, `s3: deletion distinguishes current, startup selection, attached, changed title, missing, and deleted`; `A:1321`, `s3: all-store ${kind} work refuses deletion of an idle unrelated Conversation`. | T06 checks printed current markers. T17 checks refusal text and absence of a confirmation. API rejection alone cannot catch a wrong prompt or wrong reason. |
| Opening target | `A:1231`, `s3: a staged native acquisition pins its target against logical deletion`. | T19 proves Terminal can list/refuse/quit while acquisition is held and prints the fifth refusal reason. |
| Title consent | `A:1172`, `s3: rename trims safely, keeps selection and saved agent, and refreshes later views`; `A:1201`, deletion distinctions. | T16 checks the new warning, explicit rerun instruction, interaction recovery, and eventual reconfirmed delete. T14 checks exact untrimmed confirmation before API admission. |
| Handover and stale delivery | `A:711`, `s2: candidate staging leaves source usable, emits nothing, and preserves borrowed lifetime`; `A:926`, `s2: postcommit cancellation joins old projection before activation and drops stale delivery`. | T08 injects old callbacks after activation into Terminal itself. T09 rejects an unknown failure after token activation. Application's own delivery suppression cannot substitute for either Terminal guard. |
| Native diagnostics | `A:745`, `s2: cancelled candidate and known acquisition failure preserve source and authentic errors`; Host `T:1209`, `host-catalog: forged native diagnostics never print through the real Host`. | T18 reaches Terminal's unchanged-token `isManagementFailure` branch. T09 reaches changed-token rejection. Host tests do not exercise Terminal's management catch. |
| Stop/cleanup order | `A:429`, `opening-and-shutdown-order: cancelled root setup, invalid cwd, native join precedes environment cleanup`; `A:955`, `s2: uncertain native selection is fatal and close starts before joining a blocked acquisition`. | T10 tests the Terminal-to-Host callback ordering and a thrown notifier. T05 tests that throw without an already aborted signal. |
| Client isolation | `A:126`, `detach-render-and-wait-isolation`; `A:578`, `non-joining watch stop: detach drains a held projection without any late observer`. | T11/T22 invoke real EOF/SIGINT handling during Terminal's own wait. T24/T26 exercise actual output errors and peer survival. Native watch callback joining and borrowed output callback retirement are different lifetimes. |
| Delayed answer identity | `A:187`, `successive-identical-answers-delayed-final`; `A:217`, `nonfinal-tool-rounds-and-delayed-final`. | T23 checks actual equal-text A/B output counts and old thought suppression after several native handovers and delayed receipt wait. |
| Normal pipe output and buffered EOF | Host `T:1419`, `host-catalog: native Completions and SQLite preserve history across defaults and missing models`, including the real observation child's request/HTTP/completion trace. Host `T:1031`, `foreground command: empty pipe, quit, signal and color environments need no model`. | T02 checks slow successful output before return. T03/T04 interrupt normal drain. T11 distinguishes real EOF during work. T01/T06/T12 provide buffered command input controls. Empty-pipe exit or a fast HTTP answer does not prove held-output drain. No Host declaration is classified here. |
| Error aggregation | `test/runner.test.ts:104`, `runner: primary and cleanup errors keep identity and order`. | T29 exercises Terminal's independent output/primary/detach collector, not `runCase`. Deleting it leaves that collector's multi-error behavior unchecked. |
| Streaming evidence | T31 live/buffered output, plus acceptance `test/acceptance.test.ts:180–219`, `P2-readable-stream` and `P3-no-readable-thinking`. | T32 supplies parser-level negative controls and no-thinking behavior. T31's buffered failure does not exercise partial labels or invented thinking. Live acceptance is outside this campaign execution and cannot justify removing deterministic default controls. |

Retained false positives include the output families T02–T05/T24–T28, the pipe/TTY confirmation families T14–T15/T20, the two diagnostic-origin tests T09/T18, and the identity/tool tests T23/T30. They look repetitive by title. They have different failure timing, ownership, cancellation source, parser, or answer attribution. The distinctions are asserted, not assumed from code coverage.

## History that controls the decision

Git history connects the current files to `dee1754` (conversation management), `1730885` (TypeScript/Bun migration), and `7b368d8` (initial durable Terminal). The tracked review and verification records explain why these families exist. This review read those records, not private live artifacts.

- `docs/plans/terminal-agent/slice-1-review.md:12–52` records actual asynchronous EPIPE, duplicated terminating-tool final, persisted-final, cancelled-reconciliation, and false streaming-evidence failures. `slice-1-verification.md:255–298` records four production regressions red before correction. T24, T29, T30, and the streaming oracle are not speculative mocks of a desired implementation.
- `docs/plans/terminal-agent/slice-1-review.md:74–86` records a correction that blocked cancellation on output callbacks. `slice-1-verification.md:347–350` records three blocked-output failures before their fix. T25 protects the nonblocking cancellation requirement rather than a private pending-write counter.
- `docs/plans/terminal-agent/slice-1-review.md:116–137` and `slice-1-verification.md:353–395` record the separate actual-Inquirer defect. Cancellation ended borrowed output and left no late-error guard. Releasing EPIPE crashed the child. Later regressions injected EPIPE while a peer remained active. T26–T28 must not be replaced by pipe tests.
- `docs/plans/conversations-models/verification.md:189–207` records identity-header writes preventing late-success guard retirement, buffered EOF racing admission, and rejected normal-output-loss candidates. The accepted finished-based drain correction added six registered regressions. Those are four declarations, T02–T05, not six deletion credits. T03 distinguishes expected Host closure from caller cancellation during drain.
- `docs/plans/conversations-models/02-architecture.md:145` requires old-observer and closed-callback identity guards. `verification.md:248–250` records the S3 cases, including buffered/live EOF, confirmation, raw mode, and retained history. T08 and T14–T20 implement these separate user/lifecycle boundaries.

These are historical results, not new reproduction claims. The records also keep manual real-TTY and full real-model acceptance gaps open. Automated Inquirer plus simulated TTY is not manual platform acceptance.

## Ranked candidates and layer plan

Ready `D` candidates: none. Ready `C` candidates: none. There is no lowest-value-first removal batch to authorize in this lane. No candidate lacks a keeper field because no declaration is proposed for removal. Coverage delta remains unmeasured until a later authorized cutover.

No assertion repair is required for the actual contracts recorded here. T21's optional title clarification and T32's helper ownership move do not count toward the removal target.

Layer plan:

1. Retain the native Application/Terminal boundary with the deterministic provider as the network substitute. `P:85–144` supplies native provider events. It does not implement Terminal rendering, command parsing, stream ownership, or the assertions above.
2. Retain the child-based Inquirer/output layer. `ttyPromptChild` at `T:784–908` already shares five cases through one helper. Its children make uncaught stream failures observable without a global error handler. It is not a replay through a mocked prompt.
3. Retain the narrow fault/timing adapters. The overrides at `T:114–117,214–221,248–257,275–281,419–422,443–446,530–531,543–550,641–663,936–943` either delegate to real clients or inject a specific failure/race. Their assertions concern safe output, cancellation, admission, or error identity. No stronger existing boundary reproduces all of those injected conditions.
4. Give Harness ownership of the pure streaming-predicate controls. Retire no file and no runtime helper. No independent tests are pasted into a large keeper to manufacture declaration reductions.

No redundant helper or mocked layer is demonstrated. `terminal` at `T:22–33`, `s3Terminal` at `T:318–327`, and `s3Target` at `T:329–336` remain used by retained cases. Their roles differ: one buffered transaction, a live cancellable interaction, and setup of a safe inactive target. Combining them does not remove a behavioral declaration.

Production seam removal potential is zero for this lane's proposed work. `outputWriter` is private and used by `runTerminal`. `onStop` has the real Host caller at `src/chat.ts:211`. `runTerminal` also serves the observation fixture at `test/fixtures/reopen.ts:76`. `assertTerminalStreaming` serves real acceptance at `test/acceptance.test.ts:198–199,215–216`, in addition to T31/T32. Neither helper is kept alive only by removable tests.

A repository-wide caller search finds `TerminalStreams` exported but referenced only inside `src/terminal.ts`. That export is not a test-only production seam and no test deletion unlocks it. It is outside this pruning recommendation. No exported debug getter, reset hook, test injection option, or dead wrapper is introduced or proposed.

## Proposed future gate

Do not edit `AGENTS.md` in this phase. The evidence supports this bounded rule for the parent to consider:

> Before adding another Terminal regression, name its observable failure, its timing and ownership state, and the strongest existing keeper. Reuse the provider or TTY helper when it fits. Keep distinct normal-drain, cancelled-write, late-callback, native-prompt, buffered-EOF, and task-identity failures separate unless an existing keeper asserts the same failure. For a negative helper control, make the intended guard fail after unrelated guards pass. Require assertion evidence, not only shared line coverage, before removing a regression.

This rule preserves T32's deliberate partial-label negative control and avoids new duplicate setup without prohibiting credible independent race regressions.

## Preservation and limits

Before writing this ledger, `git rev-parse HEAD` matched the pin and the branch matched `chore/test-audit`. `git status --short` showed only the untracked campaign documentation directory. `git diff --exit-code HEAD -- src test package.json bun.lock bunfig.toml tsconfig.json` exited zero before and after the ledger write. The staged diff is empty. A static comparison against the saved inventory confirms all 32 declaration locations in order, 46 registered cases, and marks `R=32/F=0/C=0/D=0`. The ledger contains no absolute home paths. Production/test/root-configuration numstat is empty.

Observed source/test hashes match the recorded S3 payload:

| File | SHA-256 |
| --- | --- |
| `src/application.ts` | `0f66c8fc02f60af56710fa004b0375471ee18ecc22d2ed0288d34e574c77f5d6` |
| `src/chat.ts` | `ac38f97e47247fb3a5ab989adb12dc90311672d41062b801964fc5fe1004f33c` |
| `src/terminal.ts` | `86f68c15c79d3f7d20f26b4ef927864204533ad100085a313828c9db80c849ce` |
| `test/terminal.test.ts` | `76fd17e0edf56d5c711f6e70c0265b241e987b4362f1fca1f192261e4ca70f9b` |

No source, test, support, dependency, root configuration, index, or Git metadata is written. No test or mutation result is inferred from this static review. No private `.env`, authentication, user state, live evidence, supplied server, global installation, or primary checkout is inspected or changed. No child agent or owned runtime process is started. The only persistent write is `docs/plans/test-audit/ledger-terminal.md`.

The parent still needs an independent preservation pass and serialized tests/coverage for any accepted campaign edits. This lane does not claim a completed pruning target or measured post-cut coverage.
