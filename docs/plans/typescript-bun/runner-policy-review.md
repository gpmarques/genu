# Test-runner correction

## Verified need

Bun1.4.4 applies a node:test case timeout to both the body timer and an enclosing wrapper containing cleanup. In the retained control, the body finished at5.204s within5.5s; Bun cut off cleanup at5.502s. Node25 completed it at5.806s and passed. This is a runner migration incompatibility, not a live application failure. No live selection ran.

Moving between node:test afterEach and t.after does not escape that wrapper. Global afterAll loses per-case ownership/order; increasing only the wrapper weakens the body limit. Vendor patches, private API tricks and framework changes were rejected.

## Corrected candidate

A test-only Adapter retains native node:test reporting, independently enforces the original body limit, ends the body scope, then runs registered cleanup sequentially. Every owned-host stop retains its15s graceful limit, escalates to SIGKILL and joins the exit. Single errors preserve identity; multiple errors preserve their order. Native AsyncLocalStorage provides the body scope for guarding new work. Review of the initial candidate found that readiness-only checking did not guard the actual input write; the remediation below places that check at the side effect.

The wrapper reserves the original body limit plus two15s cleanup slots and5s for forced-exit delivery/reporting. P1/P4/each P5 register two hosts; P2/P3/P6 register one. The bookkeeping allowance adds no body or graceful-cleanup time. Seven wrappers plus unchanged runtime/prerequisite/final-hook defaults yield a conservative2,380s outer inventory, not an extension of any inner deadline.

Three test-only files were added: `test/fixtures/acceptance-case.ts`, `test/fixtures/runner.ts`, `test/runner.test.ts`. The compiler covers all11 TypeScript files. At the initial0c37 candidate, production Modules and live test calls/bodies were byte-identical to the earlier checkpoint. The later307f write-boundary correction preserves production/P6 exactly but adds guard-only substitutions to P1/P5; prompt bytes, assertions and budgets remain unchanged.

## Review and evidence

Parent design/evidence self-review initially passed for the corrective candidate, but targeted independent implementation review found a must-fix admission race. Although strict checking and all62 tests passed independently, a write occurred at70.4ms under a25ms deadline because readiness checking preceded another await. The candidate is NOT approved for live execution. Evidence: `.test-output/typescript-bun-runner-review-dvQKvySR/review.md`. A guard at the actual input-write boundary and an end-to-end boundary regression are required; broader production behavior and original budgets remain out of scope. Parent inspected `design.md`, `self-review.md`, `final-handoff.json` and updated verification notes under `.test-output/typescript-bun-runner-PaRa5fwr/`.

Candidate aggregate: `0c37fce344e30916a488475a57d8fdafc4baab36875d9d868a2aebd4e69b2fac`. Primary and reused isolated copies each pass strict checking and62/62 tests. Seven new controls cover cleanup beyond body time, body timeout plus cleanup, independent cleanup timeouts, combined failures, normal/repeated/forced stop, error identity/order and expired admissions. Existing declaration-policy controls and104-package/236-edge graph remain unchanged. No installs were needed.

## Write-boundary remediation

Candidate `307f62e0d4e564014fc457d69af50f6ae26583b3a97115dc3f2a04cd5039ad5a` guards all3 actual input paths after readiness and immediately before writing. The monotonic deadline is checked even before timer delivery. Two durable controls exercise the shared helper: expired work is blocked while cleanup can still quit, and valid input is written unchanged. Primary/isolated suites pass64/64 with all11 files strictly checked. Evidence: `.test-output/typescript-bun-write-boundary-IJgvlFqe/`.

Independent targeted re-review APPROVED307f62 with no findings. Its revised exact-helper probe recorded zero late writes before timer delivery; valid input/cleanup and an independent strictcheck/64-test run passed. Before/after hash matched, all15 isolated bytes matched, and all39 observed/logged owned PIDs ended. Evidence: `.test-output/typescript-bun-write-review-ZTNLL3yO/review.md`.

Parent inspected the handoff, verification and independent report and accepts the corrected offline milestone. The subsequent single live selection is recorded in [verification](verification.md): seven passes and one P6 failure. This runner-policy approval is not full Product/manual-TTY acceptance or publication approval.
