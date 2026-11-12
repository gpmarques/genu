# Status: TypeScript + Bun migration

## Scope and approvals

The user requested: publish the cleaned JavaScript/npm baseline first, then migrate to TypeScript + Bun. Baseline publication is complete. This migration is a separate change, not a redesign or a claim that the original Product acceptance is complete.

- Gate 1 — Product: APPROVED by explicit user selection; [scope](01-product.md).
- Gate 2 — Architecture: SELF-REVIEW PASS under delegated authority; [decision](02-architecture.md).
- Gate 3 — Program Design: SELF-REVIEW PASS; [design](03-program-design.md).
- Gate 4 — Slice plan: SELF-REVIEW PASS; [single end-to-end slice](04-slices.md).
- Implementation/offline review: VERIFIED; strict11-file checking and64/64 tests in primary/isolated copies, independently approved.
- Live assessment: COMPLETE, seven passes/one P6 failure; full Product/manualTTY acceptance remains incomplete.
- Migration implementation and bounded verification: COMPLETE with disclosed P6/manualTTY limits; this is not full Product acceptance.
- Final self-review: PASS for separate migration publication under delegated authority. Actual commit/push outcome belongs to the delivery receipt; approval alone is not proof of publication.

## Current result

Reviewed/executed aggregate: `307f62e0d4e564014fc457d69af50f6ae26583b3a97115dc3f2a04cd5039ad5a`. Native104-package/236-edge graph and three production Modules are preserved; Node-produced completed/interrupted stores reopen under Bun without resubmission. The standard compiler checks project code strictly; the known optional-peer declaration error remains disclosed under [declaration policy](declaration-policy-review.md).

One live selection exited1 after187.091s: runtime, P1–P4 and both P5 cases passed; P6 failed `Missing successful native read.` No tool-result events or marker were recorded. File-content/final-token assertions were not reached. The cause is unknown; similarity to historical failure does not rule out migration contribution. No retry or inner-deadline extension occurred. All11 Hosts and15 observed process identities ended; no external cleanup was needed. Evidence: `.test-output/typescript-bun-live-A1N9ch77/final-handoff.json`, raw `acceptance.stderr` and [verification](verification.md).

Parent self-review accepts the completed migration verification/live-assessment milestone with explicit P6/manualTTY limits—not a passing full Product. Parent inspected the final README, verification summary, raw live runner output and35-path publication audit. Final documentation accurately distinguishes current results from historical checkpoints. The audit found no unrelated paths, detected credentials, personal-host fingerprints or dangling local links; this is a scoped audit, not a universal secret guarantee.

Normal publication is authorized after removing one trailing space at the runtime assertion and verifying only that whitespace/documentation differs from reviewed307f62. The final source/documentation aggregate and exact Git outcome are recorded by the delivery evidence. No test rerun or passing claim is manufactured for documentation-only changes. Existing repository-local identity and normal push only; no force, hook bypass, auth/global change or extra live run. Global Bun remains1.3.10; the application requires1.4.4.

**User-delegated approval protocol:** after explicitly approving Gate1, the user instructed: “Don't ask me permission for anything else, however, everytime you reach a goal (a gate, a slice, etc) you should review it yourself and have verifiable evidence.” Proceed autonomously within the requested migration. Keep separate gate/slice checkpoints, review each against its acceptance criteria, and record evidence. Later checkpoints must be labeled self-reviewed under delegated authority, not falsely attributed to explicit user approval. No further permission prompts; stop and report only concrete blockers that cannot be safely resolved within scope. Preserve project isolation, existing credentials/server/user data, and avoid unnecessary global changes.

## Goal

- Target outcome: a type-checked development workflow and Bun-based toolchain while preserving terminal behavior, native execution ownership, durable data and lifecycle protections.
- User-visible proof: the same chat, streaming, tool and reopen/recovery behavior, with no silent resubmission or loss of existing data.
- Quantitative checks: preserve the existing 46 offline behavioral checks and add an explicit type-check step; establish the chosen runtime baseline. Existing live acceptance failures remain visible rather than being weakened or reclassified as passes.

## Starting point

- Published baseline: `7b368d86157d533b91b44a54e5303a286ab8df3a`, public https://github.com/gpmarques/genu; local/remote `main` matched on delivery.
- Native source/test/config aggregate: `5b76e0cb8713e3b76275c9f9679b5fbe9a07b46cafa9a6e1962afbec15c52ef8` (aggregate recipe in the original status).
- Baseline verification: 46/46 offline tests and eight syntax checks passed on Node 25.8.1. Node 24 and manual real-TTY evidence remain unverified. P6 live tool completion is inconsistent/failing; full post-fix real acceptance is incomplete.
- Carry forward the three Modules, native interfaces, existing tests, pinned libraries and approved lifecycle/error-handling behavior. See [original status](../terminal-agent/00-status.md) and [design](../terminal-agent/03-program-design.md).

## Search space

- Held fixed: Pi AI/pi-durable/Chord 1.2.0 and Inquirer 5.1.7; native Harness sole execution owner; one deep Application; same-process Clients; existing environment/data semantics and cancellation/output protections.
- Excluded: feature/UI redesign, custom persistence adapters without approval, startup-lock research, live model/server changes, global installs, silent Node fallback or unrelated dependencies.
- Native Bun1.4.4 compatibility was verified without a storage bridge or Node fallback.
- Architecture explicitly replaced the active Node24 requirement with Bun1.4.4; historical Node24 non-verification remains recorded, not relabeled as a pass.

## First experiment and evidence

Hypothesis: a supported Bun runtime can execute the existing native SQLite adapter and application behavior without an extra persistence layer.

Installed Bun 1.3.10 imported the pinned libraries and passed bounded offline streams/readline, cancellation, child-process/IPC and simulated-Inquirer probes. It cannot import `node:sqlite` (`ERR_UNKNOWN_BUILTIN_MODULE`). Native `bun:sqlite` supports raw SQL, but the pinned library has no exported Bun adapter; raw SQL success is not native Storage compatibility.

The unchanged offline suite ran once under Bun 1.3.10: 23 passes, five failures and one error. Observed incompatibilities include SQLite child startup, unsupported `t.mock`, and nested `node:test` registration. These are not established application defects. Bun also auto-loads additional environment files and expands variables unlike the existing Node launch; the old env-file flag was silently ignored. `--no-env-file` and native `util.parseEnv` passed targeted probes.

Evidence: `.test-output/typescript-bun-preflight-IOt82z7D/`. No live acceptance ran; no migration edits or installs occurred in that preflight.

## Approved newer-runtime experiment — complete

The user authorized one current stable Bun release in a temporary project-local directory. Official GitHub latest-release metadata identified Bun 1.4.4 as stable; the downloaded binary reports revision `38afee6c8`, and the official archive matched its published SHA-256 `c240d7f0ccb90c263a849fcdb09b7ee62630d921348ed6aafda86b9d577bc510`. Installed global Bun remains 1.3.10.

Bun 1.4.4 passed the pinned native Node SQLite adapter's API, file-backed CRUD, asynchronous transaction rollback, expired-handle, reopen/persistence and repeat-close probes. Fixture-backed Application submissions and saved-context reopen passed. The unchanged selected offline suite ran once: 46 passed, zero failed, exit0, about13.97s; original test limits unchanged, outer120s probe watchdog unused. Runtime sampling saw17 JavaScript processes on the explicit temporary binary and no mismatches/remaining owned children; sampling cannot prove every short-lived process was observed. No custom storage adapter or test-framework rewrite is indicated by this evidence.

At this historical preflight, environment differences remained: automatic extra env-file loading, variable expansion and the ignored old Node CLI flag. Native `process.loadEnvFile()` preserved literal variable text in a synthetic probe. The subsequent approved launch design and actual-host checks preserve precedence/loading timing, including the outer script runner; this preflight alone did not establish that.

Evidence: `.test-output/typescript-bun-newer-21XpkUWY/`, including capabilities/native-storage/env output, unchanged-suite output and runtime audit. Source/tests/config/README/native pins remained unchanged. No live acceptance, manual real-TTY evidence, Node-baseline rerun or TypeScript implementation occurred. Bun1.4.4 was only a candidate at that checkpoint; the subsequent implementation makes it the active verified requirement.

## Milestone reviews

- **Gate1 self-review: PASS for scope, not implementation.** The approved Product keeps the existing terminal/settings/conversation behavior, preserves all46 offline behavioral checks, excludes unrelated features and retains the real-acceptance gaps. It reuses the approved UI rather than redesigning it. Evidence: the published baseline commit above, [Product scope](01-product.md), original Product/design links and the unchanged46-test Bun1.4.4 run. No type-checked migration or real acceptance is claimed yet.
- **Gate2 self-review: PASS for architecture readiness.** Parent read the full architecture and the nine-case `launch-unfinished-results.json` in `.test-output/typescript-bun-architecture-env-tZ9I2yDT/`. Verified saved outcomes for configured startup/outer runner, shell and empty values, literal dollars, optional absence versus EISDIR, import timing, foreign cwd and explicit compiler routing. The initial negative control failed to show pollution and remains labeled accordingly; the fake checker is not actual TypeScript evidence. Native `env = false`, Host loading before dynamic imports and explicit Bun commands preserve scope without adding a loader/storage layer. Active runtime becomes Bun1.4.4; Node24's old unverified result is preserved, not declared passing. Parent corrected Client terminology and removed a machine-specific binary path from the public proposal.

- **Gate3 self-review: PASS for design readiness.** Parent checked all126 lines and `dependency-decision.json`: TypeScript6.0.3 has the explicit JavaScript compiler entry and no platform dependencies; Node declarations26.6.6 already exist in the locked graph. All eight files/callers and native ownership contracts are mapped. Added clarification that unsupported-runtime probes must not make legacy Node a permanent test prerequisite. Actual compilation/lock/persistence compatibility remains to be demonstrated.
- **Gate4 self-review: PASS for plan completeness.** Parent wrote and reviewed one vertical slice against Gates1–3: baseline stores before edits, coherent typing/runtime migration, real positive/negative checks, independent code review, bounded live evaluation, final evidence/publication audit. No implementation success is claimed by these planning passes.

## Implementation and correction history

The initial TypeScript implementation/offline verification and independent code review passed at aggregate `8d3c6b107907aad9aa0a048f9543aee77a3a7d3d88449afa7108f477cb3dedfe`. A later preflight established a runner incompatibility, so this is a reviewed historical checkpoint, not final migration approval. The slice's implementation and bounded assessment are now complete with disclosed acceptance limits; final publication was separately reviewed and authorized. The test-only corrections are now independently approved at307f62; production Modules remain byte-identical to the earlier approved implementation.

**Independent review: APPROVE, no actionable findings.** `genu-capture-p6` read all8 connected files and type-erased deltas against7b368d8, inspected lifecycle/error/settings/reconciliation behavior and the underlying compiler/lock/recovery evidence, and independently reran strict checking plus55/55 tests. Hash matched before/after; no watchdog was needed and all27 observed childPIDs ended. Evidence: `.test-output/typescript-bun-review-eRZKITgk/`. The reviewer inspected saved clean-install, negative-control and cross-runtime results rather than repeating setup. Parent integration self-review accepts this implementation/offline milestone; it does not clear live/manual gaps.

**Live preflight self-review: blocker confirmed before any live call.** With the same node:test probe, Bun completed the5.2s body within its5.5s limit but cut off the separate0.6s cleanup at5.502s. Node completed cleanup at5.806s and passed. Tagged Bun code applies the body timeout to an enclosing wrapper that also includes cleanup. Evidence: `.test-output/typescript-bun-live-preflight-m90O2c7G/` and [verification](verification.md). This is a runner migration defect, not an application/model failure; all3 observed probe children ended.

The [runner correction candidate](runner-policy-review.md) is complete at `0c37fce344e30916a488475a57d8fdafc4baab36875d9d868a2aebd4e69b2fac`. Parent inspected its design/self-review/handoff: PASS for candidate evidence, not final code approval. Both primary/reused isolated copies pass62/62 tests and strict checking of all11 files; the original55 cases plus7 controls, unchanged production Modules/live bodies, native graph and compiler-policy controls are recorded. All172 observed PIDs ended; no owned children/tools remain. No install or live selection occurred.

**Targeted review: FIX REQUIRED.** Independent strict checking/all62 tests passed on unchanged0c37, but an exact-helper probe demonstrated an input write at70.4ms under a25ms body deadline. Readiness was checked before another await, not at the write boundary (`test/acceptance.test.ts:142–143,156,242`). Evidence: `.test-output/typescript-bun-runner-review-dvQKvySR/review.md`. All41 observed/logged owned PIDs ended. The green suite did not establish correct admission timing.

The write-boundary fix is frozen at `307f62e0d4e564014fc457d69af50f6ae26583b3a97115dc3f2a04cd5039ad5a`. Parent inspected its handoff and verification: all3 input paths use an immediate deadline guard after readiness, with no intervening await. The new negative control blocks the write before timer delivery while cleanup still sends quit; the positive control preserves legitimate input. Primary/reused isolated suites pass64/64 and strict checking covers11 files. P1/P5 have documented guard-only substitutions; their full bodies are no longer byte-identical. Production/P6, prompts, assertions and budgets are unchanged. All96 observed PIDs ended.

**Targeted re-review: APPROVE, no actionable findings.** The reviewer independently observed zero late writes before timer delivery, valid input/cleanup, strict coverage of11 files and64/64 tests. All15 isolated files match; the307f62 hash matched before/after and all39 observed/logged owned PIDs ended. Evidence: `.test-output/typescript-bun-write-review-ZTNLL3yO/review.md`. Parent reviewed the report and accepts the corrected implementation/offline milestone.

The subsequently authorized live selection ran exactly once with the reviewed2,380s outer bound and unchanged inner budgets. Parent inspected its structured handoff, per-case outcomes and raw runner stderr: seven passes and the explicit P6 failure described in Current result. Both P5 cases reached recovery/follow-up/no-resubmission assertions; these current passes do not diagnose or prove a fix for the historical stall. Documentation finalization was reviewed. The only authorized executable-file cleanup after307f62 is one trailing space on the runtime assertion; all code semantics, prompts, assertions and budgets remain unchanged.

**Parent offline-evidence self-review: PASS, not code-review approval.** Parent inspected `verification.md`, `final-handoff.json`, `final-compiler-summary.json`, `clean-byte-identity.json` and both `node-to-bun-results.json` cases. The evidence reports55/55 primary and isolated clean-install tests, all46 original cases retained, strict/noEmit coverage of all8 files with zero project diagnostics, passing valid and failing Genu/native type controls, preserved104-package/236-edge graph and frozen-install controls. The completed case retained receipt8 then added only follow-up13; the interrupted case retained8/13 then added only follow-up18, recovered task14 once, and preserved earlier context/config/cwd. The final copied source/test/config/manifest bytes match. The subsequent independent reviews examined underlying checks, semantic deltas and evidence limitations rather than relying only on these initial summary counts.

The [declaration-policy amendment](declaration-policy-review.md) is implemented: standard project checks pass with skipLibCheck enabled; diagnostic-only checking without it exposes exactly the known vendor MCP TS2307 and zero project errors. All declaration validation remains explicitly unverified. The initial260 project errors and partial checkpoint `2d700bba09bbfaeb90c77808ec97f137a1d80468e30bd16d63df988b98b6702d` are preserved as historical failed evidence, not current status.

Initial offline evidence root: `.test-output/typescript-bun-migration-BWviLYcl/`; subsequent corrections/reviews/live results are indexed in [verification](verification.md). Publication authorization follows the reviewed35-path allowlist; the delivery receipt distinguishes staging/commit/push outcomes from this prior approval. Global Bun/server/credentials/user stores remain untouched. Current real streaming and both recovery/follow-up cases passed; P6 and manualTTY/full Product acceptance remain incomplete.
