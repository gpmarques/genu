# Gate reviews: Conversations and models

## Gate 1: parent review PASS

The parent reviewed the complete status, Product, native reuse note, terminal mockup, and handoff. The parent accepted Gate 1 under the user's delegated authority and reported no blocking findings. This is not a new explicit user approval.

The review covered five operations in one database, restart selection, title-only rename, and logical deletion with retained history. It also covered confirmation, conservative safety refusals, multiple declared models, configured defaults, unchanged older model/cwd, clear missing-model errors, and baseline preservation.

The reviewed four-file hash manifest was `.test-output/conversations-models-product-2zjJ0Zto/docs.sha256`. Its SHA-256 was `72ddc8f995aa26d4885b6c087f0b068db95f63f7a24982faaca295a6d0b125e7`. The same evidence folder contains `audit-final.json` and `handoff.json`. Approval-notice edits followed this reviewed snapshot. The later explicit amendment below supersedes the startup immutability wording. Do not compare the amended packet to this hash as if its Product text were unchanged.

The HTML is static, not runtime or browser-rendering proof. Native deletion safety, switching, model configuration, and startup recovery need later implementation evidence. Historical 64/64 offline success does not prove the feature. P6, manual real-TTY, and full original Product acceptance remain incomplete.

Gate 2 Architecture alone is authorized next. It requires a separate review. Program Design, slices, and implementation remain unauthorized at this checkpoint.

## Gate 2: original self-review, then REQUEST_CHANGES

The original self-review covered pagination, metadata, recovery, switching, and deletion but missed the early-detach failure. Independent review requested changes. Its MustFix is that the old Client must remain usable while a candidate is acquired/staged. The parent also rejected the duplicate raw-agent startup resolver in favor of public native reuse.

The model decision uses an explicit application catalog, multiple local descriptors, a default pair, scoped runtime credentials, and an explicitly enabled bounded native API-key subset. The draft resolves configuration lookup separately from `CHAT_DATA_DIR` and makes LLAMA environment mappings explicit. No global Pi runtime, session manager, inferred model metadata, or 42-provider framework is selected.

Source review is not runtime proof. Native inspection plus a later metadata commit is not called atomic. The argument relies on the fixed production built-ins/CodingTools composition and a shared application admission lane. Arbitrary post-terminal native tasks remain outside that guarantee.

Baseline evidence is `.test-output/conversations-models-architecture-6IMsMzER/`. Frozen install and the strict check passed. The one default selection FAILED with 56 passes and eight copied-bootstrap cwd-alias failures. No assertion, configuration, or deadline was changed, and no retry ran. That failed run remains historical evidence. The parent separately authorized the bounded diagnosis and fixture correction recorded below.

The original six-file packet manifest was `888dfd0f81eb8832f96b11856fb8e77c3488c18cf4e378fbebef2284bc3377ae`. Its Architecture hash was `7b8a61a183ce7045d666d11b038d66f704b519b1d1a6c56051d64ee671327a47`. It is not approved. The original Architecture is copied under `.test-output/conversations-models-cwd-bFPV1awt/before-review-revision/` for comparison.

## Gate 1 amendment: explicit parent re-review PASS

The parent explicitly reviewed and approved a narrow startup amendment under user delegation. Missing configuration must not substitute or overwrite the saved model, cwd, or agent configuration. It must not erase history, resubmit input, or start additional model/tool work before validation.

The removed promise was that rejected startup leaves every history/task byte unchanged. Native paused open is not read-only: it can reconcile running tasks to pending, finalize held outcomes, and append a retained aborted partial. Those writes preserve native execution/history semantics. The zero-bookkeeping requirement was an overstrong planning choice, not a verified user requirement.

The parent chose one paused Harness, public inspection/agent resolution, and supplemental public AgentDoc checks. A second raw resolver duplicates native composition without protecting a remaining requirement. Public agent resolution alone can omit missing saved extension/tool references, so the existing supplemental checks remain mandatory. Source: `D/harness/scheduler.js:129–156`, `D/harness/live.js:123–158`, `D/harness/generation.js:265–274`, and `D/harness/agent.js:159–200`, with aliases from [native reuse](native-reuse.md).

Product and mockup now say `Saved model unchanged; no replacement selected. Saved history retained.` They no longer promise that the whole Conversation is unchanged on missing-model startup. Ordinary rejected/cancelled metadata actions still make no metadata change.

The parent's switch correction also makes the commit phase explicit. Candidate acquisition and known pre-commit rejection preserve the source. A settled selection commit cannot be described as unchanged after later cancellation/failure. Critical post-commit cleanup failure requires Host teardown, not rollback or fallback.

## Baseline portability correction: self-review PASS at the first checkpoint

The parent separately authorized diagnosis after the red baseline and infrastructure interruption. Actual path witnesses identify the same directory by realpath and exact device/inode values. The minimal fix canonicalizes the copied fixture directory at creation, not the observed cwd or assertion.

The new regression ran red before the fix. Nine focused bootstrap cases then passed. A separate exact-helper wrong-directory control still failed at the unchanged equality. The final strict check passed once and the final default suite passed once, 65/65. All 64 original cases, assertions, and deadlines remain. See [verification](verification.md) and `.test-output/conversations-models-cwd-bFPV1awt/` for raw evidence, before/after hashes, diff, and process joins. No production, configuration, lock, or native behavior changed.

## Gate 2 revision: self-review PASS before final parent review

The revised switch reserves the candidate briefly, stages it outside the admission lane, and retains a usable source. Only the settled selection commit seals old admission/delivery. Old detach joins before candidate presentation activates. Candidate failure before commit joins/discards it without losing the source. Post-commit outcomes and critical cleanup failures are reported honestly. Separate admission turns and private already-admitted routines avoid nested-lane deadlocks.

Startup now uses one paused Harness and public native resolution. Supplemental saved-reference checks remain. Whole-store inspection covers selected, unselected, owned, background, waiting, completing, and blocked work before model/tool dispatch. No raw AgentDoc resolver or blanket zero-bookkeeping promise remains.

The bounded catalog/auth decisions remain, with unsupported optional descriptor fields rejected. At that checkpoint, independent fixture review and final Architecture review remained pending. Program Design, slices, and feature implementation were unstarted. The subsequent decisions follow.

## Gate 2: parent review PASS under delegated authority

The parent approved revised Gate 2 as design. It accepted the native-backed startup, staged handover, raw-admission ownership, and the presented strict/65-case task baseline. The original 56/8 run remains retained. This is parent approval under the user's delegation, not fabricated explicit user approval or feature runtime acceptance.

The reviewed combined fixture/seven-document manifest is `.test-output/conversations-models-cwd-bFPV1awt/review.sha256`. Its SHA-256 is `48a6d792afeba342152a36c595b387c5fc0f54423a6bc1b44471309c6b997e8e`. The reviewed Architecture SHA-256 is `153d925617ad5dd4bcd682df16057ddbf1a3ac2c7a12f43f5498a73c8c83cacd`. Gate 3 evidence preserves that Architecture before approval-notice changes. Current documents are not relabeled as that older snapshot.

Only Gate 3 Program Design documentation was authorized next. Gate 4, implementation, configuration examples, tests, installs, and additional baseline/runtime runs were not authorized.

## Independent fixture and revised Gate 2: PASS

The parent relayed an independent PASS with no remaining MustFix. The reviewer reconstructed the original `test/terminal.test.ts` byte-for-byte by reversing only the documented fixture, import, and regression edits. All 64 original bodies, assertions, and deadlines were preserved.

From saved artifacts, the reviewer checked the actual symlink regression red, the prelaunch canonicalization correction, and the wrong-physical-cwd red control. The reviewer reconfirmed corrected payload `425e966934a1804560f16ee63345316a3ec33660dbd281f82354fb982c37ed46` and combined manifest `48a6d792afeba342152a36c595b387c5fc0f54423a6bc1b44471309c6b997e8e`. The reviewer did not rerun tests, install packages, or change files.

The early-detach finding is closed at DESIGN level. The paused-startup amendment is truthful about allowed native bookkeeping. This review does not prove implemented switching, model selection, deletion, new feature runtime behavior, P6, manual real-TTY behavior, or full original Product acceptance.

## Gate 3: self-review PASS, then parent review PASS

[Program Design](03-program-design.md) compares exactly two feasible handover/admission Interfaces and selects the Client-bound replacement surface. It defines metadata, strict catalog fields, scoped auth, raw admission ownership, staged views, startup validation, deletion rechecks, file/call chains, and proposed integration cases. No implementation bodies or Gate 4 plan are included.

Self-review checked the design against approved Architecture and connected native declarations/implementations. It also checked per-Client current marking, global startup selection, create-before-open outcomes, source usability before commit, mandatory post-commit cleanup, and Host close bypass. New signatures and cases are proposed, not compiled or executed. Parent review was pending at that original checkpoint.

Gate 3 uses document/static preservation checks only. Production and the corrected fixture stay byte-identical to the accepted task payload. No compiler, test, installation, model request, database open, or new runtime probe runs. Historical P6, manual real-TTY, recovery-stall causality, and full original Product acceptance remain open.

The parent reviewed Program Design digest `1a4829679b2b1cd2ddeb7ec91c921091fb87efff77d3641851189fea715a53e5`. Its original handoff is `.test-output/conversations-models-program-izt9IvWV/handoff.json`. The parent passed Gate 3 under delegated authority on recording these two clarifications. Both now appear in Program Design:

1. Retain the source's original borrowed Client-lifetime Context internally. Derive the replacement's lasting private scope from it, not the source attachment scope or command-wait Context. Separate lifetime and operation fields/signatures. Command cancellation controls pre-commit staging and its own wait. Application owns raw settlement and mandatory post-commit handover. Tests cancel the wait after success, detach the old source, cancel the original lifetime, and cancel pre-commit staging. They prove replacement survival, eventual detach, source preservation, and independent Clients.
2. Authenticate curated configuration/management errors with a private class or brand. Arbitrary native `{ code, message }` objects are untrusted and raw causes remain internal. Terminal retains the source only on confirmed pre-commit rejection. Committed/uncertain handover takes a truthful Host-owned stop path. Ordinary command cancellation already uses `onStop` and Host close. No new recovery framework is authorized.

Preserve all existing cancellation, cleanup, error-identity, and borrowed-stream contracts. Native observation drain stays non-joining. Join owned projector callbacks, not a native watch invocation that waits on them. Ending one Client lifetime does not end independent Clients.

This is PARENT REVIEW PASS, not explicit user approval or feature runtime proof. Approval authorizes Gate 4 documentation only, not implementation.

## Gate 4: self-review PASS before parent review

[Slice plan](04-slices.md) defines three working vertical slices. S1 replaces fixed model assumptions through the actual Host/native Models and adapts fixtures. S2 adds create/list/open through Terminal/Application with metadata, handover, and restart. S3 adds rename/logical deletion and completes safety, offline proof, and documentation.

The existing working application supplies the faithful end-to-end starting path. No fake production stub or horizontal framework is added. Each slice ends with strict checking, the default suite, actual feature proof, saved evidence, and parent review. All 65 baseline cases and original acceptance safeguards remain required.

Self-review finds the plan consistent with the approved scope and Gate 3 clarifications. The short handoff is `.test-output/conversations-models-slices-handoff/handoff.json`. This pass changes documentation only. No compiler, tests, installation, runtime probes, source/test/configuration/example/README edits, or feature implementation run. Gate 4 parent review was pending at that documentation checkpoint.

## Gate 4: parent review PASS under delegated authority

The parent reviewed the full 60-line plan, digest `a22a38d7a9958d86c19a0a5723fba5fd666b3b57a58a8bf5462411134ecb74a3`, its handoff, and the actual Gate 3 clarifications. The parent accepted all three working vertical slices. The existing application is the faithful starting path, without a fake production stub.

This is delegated parent PASS, not explicit user approval. The parent authorized S1 implementation and offline verification only. Stop after S1 evidence and self-review for parent and independent review. S2 and S3 remain unauthorized.

## S1: initial implementation and self-review before REQUEST_CHANGES

S1 now replaces the fixed production model with the strict external catalog through the actual Host/native Models. It includes explicit multiple descriptors/defaults, provider-scoped runtime auth/URL mappings, the bounded optional built-in API-key subset, an import-safe loader, the nonsecret example, and README setup. Existing fixture and acceptance changes are configuration setup only. The native real-observation fixture delegates the selected saved model through the same loaded catalog.

Recovery reused the interrupted worker's actual partial code and saved strict/70-case success. A focused real-Host red exposed a remaining generic missing-model diagnostic. The correction adds only an authentic private saved-model error and Host formatter. It does not refactor Application admission, Client lifetimes, observation drain, recovery, or ownership. New real-Host forged-code/name/message cases reject native text as untrusted. No S2 management framework or command is implemented.

Final strict check exits 0. Final default suite exits 0 with 71/71: all 65 baseline cases plus six catalog cases. Public Host/native Models/Application/SQLite and test-owned HTTP prove defaults, old context/configuration preservation, missing-model no-dispatch, scoped auth, validation-before-state, and authentic diagnostics. The old failed cases/logs remain retained. Original terminal assertions/deadlines, acceptance case bodies/prompts/budgets, critical helpers, cwd equality/regression, and runner safeguards remain preserved. See [verification](verification.md).

Self-review read the connected loader, Host, Application opening/error path, fixtures, and all changed tests. It checked source without a fixed identity, strict shape validation without casts/shims, native auth isolation, import timing, no old-reference fallback, native observation attribution, unchanged ownership/lifecycle code, original-case preservation, and bounded joined cleanup. The six feature cases test actual boundaries, not only parser booleans. The narrow Application diagnostic is required S1 compatibility and was disclosed during recovery.

Evidence is `.test-output/conversations-models-s1-recovery-R0cvdgPH/`, including red/green/final command receipts, `final-audit.json`, payload/review manifests, self-review, and handoff. Final 18-file payload is `924973fcc4dc7ecb150582670b5310982852f27a9965ac070916e74ee2dd010f`, with the new example appended to the documented recipe. Primary HEAD, dirty lock, and raw index remain unchanged. No install, live evaluation, user configuration/store access, staging, commit, push, or delegation occurred.

That was the initial S1 self-review, not approval. The independent review below found a missed privacy boundary. The initial packet and all results remain unchanged historical evidence.

## S1 independent review: REQUEST_CHANGES, accepted by parent

The review at `.test-output/conversations-models-s1-review-LUa9wPWJ/review.md` found one privacy MustFix. Production Host was safe, but acceptance loaded the catalog without a handler. The real observation fixture initialized before its protected handler. Bun printed preserved cause chains with private malformed JSON and invalid URL data. The parent accepted this finding.

The reviewer ran strict checking of 11 files and the 71-case default suite once, both exit 0. Actual Bun reported 1.4.4 and revision 38afee6c8 despite its misleading binary-directory name. All 48 sampled process identities and three synchronous failure controls ended. Other S1 areas and preservation had no actionable finding. These results did not close the privacy defect and are not a fresh-policy-compliant review under the later instruction.

## S1 privacy correction: self-review PASS, fresh review pending

Only three payload paths change from the reviewed snapshot: `test/acceptance.test.ts`, `test/fixtures/reopen.ts`, and `test/terminal.test.ts`. Acceptance adds a plain try/catch boundary around its existing bootstrap/registration suffix. Failure prints generic text and sets exit code 1. No new hard exit, skip, substitute passing case, framework, export, or production change is added. Reopen moves initialization into its existing try/catch, before Store opening, and keeps its existing catch/finally cleanup.

Four real-entrypoint regressions use test-owned malformed JSON and invalid URLs, a fetch tripwire, and new state/artifact paths. The first red exposed uncaught failures. A sharper JSON witness reused the review's actual bare private token. All four then failed specifically on private token/URL output before code correction. The four pass after correction, requiring exit 1 and no request, Store, or artifacts. No live acceptance selection runs.

Final strict exit is 0. Final default exit is 0, 75/75, preserving all 71 prior cases. The static AST/source audit proves all earlier terminal test calls and acceptance case calls are unchanged. Acceptance's protected suffix, including helpers/prompts/assertions/deadlines and registration order, stays byte-identical without reindentation. Reopen's moved initialization has identical tokens with indentation changes only. Its old try body, catch, finally, and real-configuration helper stay byte-identical.

The correction is frozen at payload `cd9513ec643198a686a39b82ee1c7b0b1c835f62a6f97bd105be624cbcf5d37f`. Evidence is `.test-output/conversations-models-s1-privacy-hmbASp71/`. See [verification](verification.md) for commands, both red witnesses, cleanup, and recipe. Production, README/example, pins, compiler policy, and runner helpers remain frozen. Primary HEAD, dirty lock, and raw index are unchanged. No install, live selection, user configuration/store access, global repair, staging, commit, push, or delegation occurred.

Self-review accepts this narrow correction, not S1 approval. The parent will dispatch a FRESH S1 reviewer using `ponytail-review`. Parent approval and fresh review remain pending. S2/S3 remain unauthorized. P6, manual real-TTY, whole-store startup, and full original Product acceptance remain open.

## Workflow skill rules: effective from the latest user instruction

1. Gate 3 always uses `codebase-design` plus `ponytail`.
2. Implementing workers always use `ponytail` plus `karpathy-guidelines`.
3. Every slice implementation review uses a FRESH reviewer with `ponytail-review`. Do not substitute a resumed cross-slice reviewer.

The parent loaded both Gate 3 skills and reviewed the actual comparison, Module Interface, and deletion test. No earlier worker skill invocation is inferred. The current privacy-fix continuation read and uses `ponytail` and `karpathy-guidelines`. Older findings/reviews remain valid historical evidence, not retroactive policy compliance. Fresh S1 review was pending at that checkpoint. These rules are recorded here and in status only. No installed/global/workspace guidance change or new planning cycle is requested.

## Fresh S1 review and parent acceptance

The parent reports that fresh reviewer `genu-s1-fresh-review` returned APPROVE with no findings for payload `cd9513ec643198a686a39b82ee1c7b0b1c835f62a6f97bd105be624cbcf5d37f`. This is a fresh review, distinct from the resumed historical reviewer. The automatic review message is the parent receipt. No reviewer files were written. The review independently verified Bun 1.4.4 revision `38afee6c8`, binary SHA-256 `0a2237cdcfa0d16ef501d9acca9f0026309ef348bea7393a64e8d1e3609565cc`, strict exit 0, 75/75 cases once, four privacy entrypoint controls, and preserved acceptance bodies and old cases. The parent accepted S1 and authorized S2. S3 remains unauthorized. S1 handoff remains `.test-output/conversations-models-s1-privacy-hmbASp71/handoff.json`.

## S2 Application/Host self-review and parent integration boundary

The Application worker implemented its owned S2 portion after recording the fresh S1 PASS and parent acceptance above. It read and used `ponytail`, `karpathy-guidelines`, `simple-english`, and `show-me`. It used the installed public 1.2 SDK and no recursive agents. No independent S2 review or parent S2 acceptance is claimed.

Self-review covers native metadata/list/create/open, all-store paused validation and recovery, raw admission ownership, separated Client lifetimes, bounded native staging, one-winner handover, truthful mutation outcomes, local observer failure, fatal ownership notification, and close-before-join ordering. Actual SQLite/provider/native boundary tests exercise these paths. Application passes 51/51, including 24 new S2 cases. The original 27 cases, assertions, and deadlines stay retained. Two original helpers adapt only raw-gate release and native transaction receiver binding. A stronger 520-owned-row pagination case passes separately after the full run.

S2 integration is NOT approved. The single complete default run exits 1 with 103/105, including two failed existing Terminal cases. Strict exits 2 with five Terminal typing errors. All six new Terminal cases pass in that run. Terminal stays other-worker-owned and byte-identical to its frozen handoff. The Application worker did not patch it or retry the full suite. Exact blockers, minimal integration recommendations, hashes, commands, and limitations are in [verification](verification.md) and `.test-output/conversations-models-s2-application-75FCUULC/handoff.json`.

The parent must integrate Terminal and then dispatch a fresh S2 reviewer with `ponytail-review`. Do not resume the historical reviewer or advance to S3. No rename/delete stubs or extra feature scope were added.

## S2 fresh drain review and parent acceptance

The parent reports fresh reviewer `genu-s2-drain-fresh-review` APPROVE with no findings and accepts S2 payload `54a7b5a4c491e0f29ec7fdf4ffccbaa77915720b570e8802ea923b97a9b92a51`. The automatic report is the receipt. No reviewer file was written. Fresh checks passed strict exit 0 and 111/111 default cases once, in 1.45 and 29.00 seconds. The 90-second outer limit and 15-second owned cleanup were unused. Source hashes matched before and after. Bun was 1.4.4 revision `38afee6c8`, binary `0a2237cdcfa0d16ef501d9acca9f0026309ef348bea7393a64e8d1e3609565cc`.

The accepted Terminal uses native finished-based normal output drain and separate real cancellation. Six added regressions cover delayed successful output, cancellation during drain with late success/EPIPE, output/client failure during drain, and notifier failure. The prior 105-pass candidate was rejected for normal output loss and is not acceptance. History and red/intermediate checks remain in `.test-output/conversations-models-s2-drain-recovery-20261113/handoff.json`. Application/Host/Application tests/provider stayed unchanged from the earlier Application handoff. The parent now authorizes S3. This is delegated parent acceptance, not separate user approval.

## S3 candidate self-review and fresh final review boundary

The Application worker used `ponytail` and `karpathy-guidelines` for implementation and `simple-english`/`show-me` for communication. It added native metadata-only rename/logical delete and 15 native cases, reused the existing admission/ownership machinery, and completed the operator README. It did not edit Host/catalog, Terminal, provider, acceptance/reopen, runner helpers, dependencies, compiler policy, or runtime configuration. No recursive agents ran.

Self-review finds the owned scope complete. Application passes 66/66, including every prior Application case. Native proof covers the five operations, retained native data and fork history, all refusal states, exact title rechecks, all-store tasks/receipts, raw admission and metadata settlement after cancellation, and unknown post-write outcome with original cause identity. Fixed composition and sole ownership remain explicit preconditions, not universal quiescence.

The other worker froze Terminal source `86f68c15c79d3f7d20f26b4ef927864204533ad100085a313828c9db80c849ce` and tests `76fd17e0edf56d5c711f6e70c0265b241e987b4362f1fca1f192261e4ca70f9b`. Its single parent-authorized old negative-input adaptation uses malformed rename syntax now that rename is valid. Original assertions, expected counts, and deadlines remain unchanged. Do not claim byte identity for that one input fixture.

After both code writers stopped, one combined strict check passed and one combined default run passed 142/142. The supervisor used verified Bun 1.4.4 revision `38afee6c8`, existing flags, and unused 90-second outer/15-second cleanup limits. All source hashes matched before and after. Tested aggregate is `a8decafc7666d15b82750b7d6000fbb3b75e79faa6a31d2f9abd4e9c3ce6beaa`. The final aggregate is `0125303409e446b147a5020c4e53ad5f3b86b380327e23514e2f87feae6291f1`; only README result prose changed afterward. The code and tests stayed frozen. See [verification](verification.md) and the recovered frozen handoff at `.test-output/conversations-models-s3-recovery-20261113/handoff.json`.

At that handoff, this was self-review and offline verification, not fresh S3 review or parent acceptance. No staging, commit, push, publication, install, live acceptance, user-private data access, or global change ran during that checkpoint.

## Fresh S3 review and parent acceptance

Fresh reviewer `genu-s3-fresh-review` returned APPROVE with no findings. The parent accepts all three slices and the feature/offline milestone under delegated authority, not separate user approval. The automatic review report is the receipt. Independent strict checking passed once in 1.606 seconds. The default suite passed 142/142 once in 31.134 seconds: the accepted 111-case S2 baseline plus 15 Application and 16 Terminal cases. Frozen payload `0125303409e446b147a5020c4e53ad5f3b86b380327e23514e2f87feae6291f1` matched before and after. The reviewer verified all 18 recipe files and old-test preservation. The 90-second outer and 15-second cleanup allowances were unused. The reviewer changed no project files.

The parent also passed final feature/offline/local-delivery review. Minimum documentation updates, one normal local feature commit, and a primary `main` fast-forward are AUTHORIZED. The actual Git outcome belongs in the ignored delivery receipt, not a claim made before commit. Source, tests, configuration, examples, and lock remain frozen. No push, publication, or remote query is authorized. Historical failures stay retained. P6 causality, manual real-TTY, historical recovery-stall cause, and full original Product acceptance remain open.
