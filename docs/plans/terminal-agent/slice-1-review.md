# Slice 1 independent implementation review

## First implementation — REJECT

Reviewed all newly created production, test/fixture, configuration, dependency and README files against approved Gates 1–4. This is an unborn repository with untracked additions; an empty Git diff is not an empty change.

**Reviewed snapshot:** `f9ebc82d674bc0b24c82bbbd50b447b98ec649fcecae8fceaef4cebf5858cc36`, independently confirmed by parent before corrections.

```sh
shasum -a 256 src/*.mjs test/*.mjs test/fixtures/*.mjs README.md package.json package-lock.json .nvmrc .gitignore | shasum -a 256
```

### 1. P1 — asynchronous output failure can crash the shared host

- Evidence: `src/terminal.mjs:35–40,108–119`.
- A Writable callback returning EPIPE emits an asynchronous error outside the synchronous observer exception path. No output-error listener handles it; the reproduction reached uncaughtException and would terminate the host.
- Smallest direction: handle output errors within Terminal, cancel its private work and detach, propagate the failure, and avoid writes to failed output during cleanup.
- Required regression: another attached Client's in-progress work survives. Do not mask this with a production/global uncaught-exception handler.

### 2. P1 — native tool termination duplicates the final answer

- Evidence: `src/application.mjs:200–208`; `src/terminal.mjs:46–51,65`.
- Tool execution removes live.generation while retaining its task. Projection emits empty text for that task, clearing printed state. A terminating tool then reconciles the already displayed assistant answer and prints it again.
- Native fixture reproduction streamed ONE_FINAL_ANSWER, invoked a terminating tool, and observed the complete answer twice.
- Smallest direction: preserve committed assistant presentation during the tool phase, without suppressing genuine replacement/removal.
- Required regression: Terminal plus native tool-controlled termination after streamed pre-tool answer text.

### 3. P2 — idle attachment omits a valid persisted final

- Evidence: `src/application.mjs:243–254`.
- Final answers qualify only when their entries are in frame.entries. Native active context is not complete history. Tool handoff can reset context while settling against the preceding assistant entry.
- Reproduction returned a successful attributed answer, then a new idle attachment had pending:false without completed.
- Smallest direction: load the latest successful receipt's persisted answer independently of active-context membership for idle startup, while preserving ordering against genuinely newer completions.
- Required regression: native handoff followed by a new idle attachment, without whole-history replay.

### 4. P2 — late cancellation loses known admission identity

- Evidence: `src/application.mjs:289–304`.
- Only submission.wait failures carry request/submission IDs. Cancellation after settlement while queued for final reconciliation escapes as bare native AbortError(code20), without either known ID.
- Reproduction held projection through provider completion, cancelled the wait, then released projection.
- Smallest direction: extend known-admission cancellation handling through queued reconciliation. Preserve specific reconciliation failures and attach known IDs to cancellation failures.
- Required regression: this exact post-settlement/queued-reconciliation timing.

### 5. P2 — streaming acceptance does not prove terminal delivery

- Evidence: `test/fixtures/reopen.mjs:56–62`; `test/acceptance.test.mjs:154–164,172–177`.
- Growth assertions inspect a separate recorder attachment. Terminal output is checked only after completion; a Terminal buffering until settlement can pass.
- Smallest direction: require timestamped actual terminal thinking/answer growth before completion. Observer growth is supporting evidence, not a substitute.
- Required regression: a final-only-output negative case must fail the acceptance predicate. Preserve the real-thinking and no-thinking distinctions and existing budgets.

## Independent checks

- Node v25.8.1, npm11.11.0.
- `npm test`: PASS20/20, no failures/skips/cancellations, approximately7.27seconds.
- Syntax checks for all source/test/fixture mjs files: PASS.
- Targeted offline native reproductions confirmed findings1–4.
- A fresh-state npm-host signal check confirmed its Node child exited; no cleanup finding arose from that check.
- Connected code, targeted installed-native callees, Git status and snapshot hashing were inspected. No project source/plan edits, installs, server/model calls or real acceptance run occurred in this review.

## Acceptance boundary and next work

These are implementation/harness findings, not renewed objections to deferred startup protection. No new dependency or public layer is needed. One runtime/store remains the operating precondition.

The implementation author's first real pass was blocked by localhost availability. The user subsequently reported the server ready, and a verification-only pass on existing Node25 is underway separately. Its results must be recorded at their actual snapshot; an old-harness streaming pass cannot prove terminal delivery in light of finding5. Node24 provisioning remains unapproved; manual real-TTY evidence is also outstanding.

Finish/clean up any already-running acceptance pass before source edits. Then apply surgical corrections with failing regressions, rerun relevant offline checks, and obtain focused independent re-review before declaring these findings resolved. Real acceptance, runtime baseline and manual evidence remain separate completion requirements. The slice is NOT DONE.

## Correction re-review — recovered final handoff: REJECT

Snapshot: f3feda55f33a294e9cc33e23253603989d3eaeb9b5ae2cc3ce184c58841d3a00, independently confirmed twice. The interrupted reviewer recovered its completed checks without rerunning them.

All five original findings are corrected in inspected code and regression coverage: EPIPE isolation/other-Client survival; existing/joining Client tool-phase deduplication with genuine replacement preserved; idle persisted final and newer-completion ordering; known IDs through cancelled reconciliation without masking ReconciliationFailed; actual Terminal-write and stdout streaming predicates with negative buffering cases.

Independent checks: Node v25.8.1; npm test28/28 passed (approximately8.45s); syntax checks for all8 mjs files passed; aggregate hash matched. No real-model streaming verification was performed.

### New P1 — cancellation waits indefinitely for blocked output

Evidence: src/terminal.mjs:177, await Promise.all([...writes]). A Writable holding its write callback models backpressure. SIGINT detaches the Client, but runTerminal cannot return until that callback completes; src/chat.mjs:43–47 therefore cannot reach host cleanup.

Independent offline reproduction compared the saved original Terminal with the corrected version using identical inputs:
- Original: returnedAfterSIGINT:true.
- Corrected: returnedAfterSIGINT:false.

Commands were inline node --input-type=module reproductions; scripts/output remain in reviewer session tool history, not a new artifact. This finding is substantiated; another investigation is not required before correction.

Smallest correction direction: cancellation must not depend on output draining, while late write errors remain safely handled. Preserve Application observation/native-work draining; do not confuse it with waiting indefinitely for output I/O. Add a held-write cancellation regression and retain the EPIPE/isolation/cleanup-error checks. No new production timeout policy, hard exit, borrowed-stream destruction, or global exception handler.

The review verdict remains REJECT because of this introduced regression. This is not a Product acceptance verdict. P5 selector correction, P6 diagnosis, post-fix real checks, Node24 and manualTTY evidence remain separate requirements.

## Focused P5 correction review — APPROVE (P5 predicate only)

Reviewed aggregate snapshot: `686819e2cc365208c9a8744ac6cb8e3e534897f1a5588a38a4789856f4e8e7f6`, independently calculated. Range: previous `f3feda55…` snapshot to this recovered correction. Reviewer: `genu-review-interface-comparison`. **No findings.**

The shared selector follows selected host/settlement → latest preceding request → matching HTTP response → changed readable content → provider completion/settlement. It verifies the answer's native task and persisted entry identity. The actual acceptance caller tags messages with their child host and retains persisted input/request identity checks plus prior-host exit confirmation.

Restored content is excluded even when it precedes `since`. Repeated/replayed content, initial snapshots, wrong-host/task events, pre-HTTP content and content after recorded provider completion cannot qualify. Events after the selected settlement cannot supply missing evidence. Regression cases include repeated requests on the same native task. The setup/recovery/follow-up/cleanup budgets remain60/150/150/15seconds. No production layer or dependency was added.

Independently executed on Node v25.8.1:

```sh
node --test --test-name-pattern='^p5-stage:' test/application.test.mjs
```

Result: **10 passed, zero failures/skips/cancellations**, approximately198ms. No full-suite rerun, model/server calls, source edits, installs or native-library investigation occurred.

Scoped file hashes:

```text
0d9f90d17178a68eb087c7f7ee99dbc7e494847808fdc4722696f56990ba3d4b  test/fixtures/provider.mjs
8439860fe4fc0b845dfa040bbb1dc0b590daa8ea03729837de44722092af49c8  test/acceptance.test.mjs
86f69c17a9f951452e24fd0c00682daa240ddf0bf2c3a88bec750813920c38fd  test/application.test.mjs
```

**Boundary:** this closes the P5 predicate correction review only. It does not approve Terminal shutdown, prove real recovery/follow-ups/duplicate-final handling, validate Node24, satisfy manualTTY, or approve the whole slice. Terminal correction review and its Inquirer-specific probe remain outstanding. A later Terminal-only edit need not reopen this scoped verdict if these files remain unchanged.

## Follow-up TTY diagnosis — proven defect, correction pending

At snapshot `686819e2cc365208c9a8744ac6cb8e3e534897f1a5588a38a4789856f4e8e7f6`, the author ran a bounded offline probe with actual installed Inquirer and simulated TTY streams:

```sh
node .test-output/corrections-20261108/tty-probe-CBm14IPw/run.mjs
```

It held the Writable callback for Inquirer's actual `you>` prompt. Caller cancellation returned from `runTerminal` before release, but the output then had zero error listeners and `writableEnded:true`. Another logical Client completed fixture work and Application cleanup finished. Releasing the held callback with EPIPE subsequently crashed the child with an uncaught Writable error. Exit1 in317ms on Node25.8.1; the12-second watchdog was not reached and the child ended.

Evidence: `child.mjs`, `run.mjs`, `stdout.log`, `stderr.log`, and `exit.json` in that directory. No global exception handler, live model request, server change or source edit occurred during diagnosis. This is an author-supplied concrete reproduction, not a new independent review verdict or manual real-TTY acceptance. The peer completed before error injection in this probe, so it is not late-error peer-survival proof.

The author is authorized to fix only Terminal's private prompt-output handling and terminal regressions, preserving borrowed-stream ownership and normal successive prompts. New regressions must inject late failure while a peer is still active before claiming survival; cancellation/host-cleanup-before-callback-release remains required. P5-reviewed files stay frozen. Focused independent Terminal re-review follows the correction handoff; overall approval remains withheld.

## Focused Terminal correction re-review — APPROVE

Reviewed range: `f3feda55…` → `686819e2…` → **`4a51fe1217732a6f8bfeaf57565ab8db1ae1b12228518b0679789966ecd5f775`**, matched independently at start and end. Reviewer: `genu-review-interface-comparison`. **No findings. Terminal corrections approved; both known output blockers closed.**

- Held-output cancellation no longer waits for write callbacks. SIGINT/caller cancellation returns and allows host cleanup. Remaining pending-I/O handling clears its Terminal notification reference and retires its listener when callbacks settle.
- Each Inquirer prompt receives a fresh owned forwarding Writable. Prompt writes go through the guard; native prompt cleanup ends that owned stream instead of borrowed output. Empty, answered and quit prompts work successively. Relevant installed Inquirer code confirms its internal output piping/cleanup behavior.
- Late-EPIPE tests inject error BEFORE releasing the other Client's provider gate, verify that work remains active after injection, then prove subsequent completion. Separate cases cover host cleanup before callback release and late success/error retirement.
- Existing EPIPE isolation, primary/cleanup-error preservation, replacement, streaming and delayed-final regressions pass. No production timeout, hard exit, global exception handler, borrowed-stream destruction or Terminal-driven shared-Application closure was introduced.

Independent checks on Node v25.8.1:

```sh
npm test
# 46 passed; zero failed/skipped/cancelled; 7783.934584ms; includes19 Terminal tests.
for file in src/*.mjs test/*.mjs test/fixtures/*.mjs; do node --check "$file" || exit; done
# All8 passed.
```

Terminal file hashes:

```text
04872e09f5a771be78f16e6c8e2838c726a045231ce04952a1609bb4f55d2581  src/terminal.mjs
cb74d66a6d21e0fce8035cb2666017904866e11fe76b7ee6f86cdbfaa928cb92  test/terminal.test.mjs
```

All three P5-scoped hashes match the prior approval recorded above; **P5 correction approval remains valid**. Together with the earlier confirmed original five corrections, no reported implementation-review finding remains open at this snapshot.

**Limits:** no live acceptance, model/server calls, source edits or installs occurred during review. Real streaming, corrected real recovery/follow-ups/duplicate-final checks, actual-model tools, Node24 and manual realTTY remain separate obligations. SimulatedTTY regressions are not manual acceptance. This approval does not mark the slice DONE.
