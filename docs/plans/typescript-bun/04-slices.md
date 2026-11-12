# Slice plan: one complete TypeScript + Bun migration

Gate4 self-review: **PASS under delegated authority**. One end-to-end slice carries the existing application, callers, tests, settings and persistence together. No partial JavaScript compatibility layer or new production Module. [Product](01-product.md), [Architecture](02-architecture.md) and [Program Design](03-program-design.md) define the scope.

## Slice 1 — preserve genu on the selected toolchain

Outcome: developers can install reproducibly, type-check, test and launch genu with Bun1.4.4; existing native saved work reopens without conversion/resubmission. Original real-acceptance gaps remain separate.

### 1. Protect the baseline before editing

- Confirm source/config/README match published baseline `7b368d86157d533b91b44a54e5303a286ab8df3a`; parent planning changes are expected. Capture hashes and the locked runtime dependency graph.
- Generate completed and interrupted test-owned SQLite stores using the unchanged Node fixture, within its existing30s bound and15s cleanup bound. Preserve a prior completed answer in the interrupted case. Record identities/configuration/cwd and verify old hosts exited before another owner opens either store.
- Keep these stores in place and ignored. No user/demo stores, server changes, additional runtime downloads or global installation.
- Review the baseline artifacts before moving on. A failed preparation is not a compatibility pass.

### 2. Make the coherent migration

- Apply the reviewed eight renames, grounded types, child-import/URL/flag changes, native Host/acceptance environment loading and early runtime checks. Preserve all46 behavioral cases and existing error/cancellation/cleanup semantics.
- Generate Bun's lock from the existing graph with normal manager commands; add only TypeScript6.0.3 and explicit Node declarations26.6.6. Compare the runtime graph at each manager transition. Never hand-edit or bypass a stale lock.
- Add the reviewed compiler/native Bun configuration and scripts. Retire the npm lock only after reproducibility checks. Update README and retire `.nvmrc`; keep domain terminology and historical evidence intact.
- Record real failures and bounded corrections. Any necessary design deviation needs a documented self-review and evidence before adoption, not a silent relaxation.

### 3. Verify the real result

- Real compiler version, strict zero-error check and file-list coverage of all eight migrated files; valid-call control passes, bad numeric-Context call fails with the expected type error.
- All46 original behavioral cases pass, plus bounded tests of actual migrated startup/settings/error handling. No deadline increases or disabled cases. Default tests require only the selected Bun/toolchain, not legacy Node.
- Actual package/direct launch preserve documented settings and cwd; native loading precedes sensitive imports. Runtime/env rejection precedes state creation and acceptance network work. Use dummy settings, isolated copies and network tripwires—not the user's settings/store—for offline checks.
- Positive supported-runtime evidence and one-time rejection under an already-installed unsupported runtime. Audit owned child runtime selection/cleanup; distinguish sampling from exhaustive proof.
- Reopen both Node-produced stores with migrated Bun. Verify saved IDs/configuration/cwd, idle replay/context, and pending recovery/follow-up without resubmission. Preserve the existing30s/15s bounds and record original/new owner exits.
- Frozen install and clean disposable install preserve manifest/lock hashes and normalized runtime dependency versions/integrities/edges. A disposable stale-manifest control must fail for lock inconsistency, not an unrelated network/compiler error.
- Keep commands, stdout/stderr, exit codes, deadlines and hashes in ignored evidence; summarize in `verification.md`. No fixture/synthetic result may stand in for live or manual acceptance.

### 4. Independently review and assess live behavior

- Freeze the implementation snapshot and request independent ponytail-review of the connected code against the published baseline, reviewed design and actual evidence. Correct verified findings within scope, then rerun affected checks; obtain a final review of the resulting snapshot.
- After offline correctness/review, run the unchanged live acceptance selection once against the existing configured server, using fresh test-owned workspaces and original per-case/cleanup budgets. Use an outer bound derived from those budgets; retain owned-process cleanup and sanitized logs. If prerequisites are unavailable, record that instead of changing the server, model or credentials.
- Do not retry for a passing result, tune P6, normalize its exact file bytes, or increase recovery deadlines. Classify observed failures carefully; similarity to a historical failure is not proof of cause. New migration regressions block completion until resolved or explicitly reported.
- Manual real-TTY acceptance remains unverified unless genuinely performed; automation or a pseudo-TTY is not a substitute. Original Slice1 is not declared complete just because migration checks pass.

### 5. Final self-review and delivery

- Review every acceptance claim against saved evidence and the final source hash. Report unavailable checks and unresolved original acceptance separately from verified migration checks.
- Audit changed/staged paths and publication hygiene. No secrets, local stores, dependencies, binaries or ignored evidence enter Git. Preserve native pins and unrelated work.
- Commit/push migration separately only after verification/review, using the existing repository-local identity and normal push; no force, hook bypass or auth/global changes. Record exact commit and remote verification. If blocked, preserve the evidence and report without masking failure.

## Self-review

PASS for plan completeness, not execution: the slice maps every Product outcome to an observable check, preserves the three Modules and native storage/test APIs, creates old-runtime state before deleting baseline entrypoints, uses real compiler/frozen-lock negative controls, and separates independent review/live/manual evidence. It introduces no second runtime support promise or speculative infrastructure. Implementation may now begin under the user's delegated authority; this slice is not DONE until its actual results are reviewed.
