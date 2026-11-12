# TypeScript and Bun migration verification

## Current status

Parent accepted the corrected offline milestone and completed one-shot live assessment, not full Product acceptance.

- Strict TypeScript checking covers all eleven source/test/fixture files. All 64 default tests pass in both primary and isolated installations.
- The one full live selection returned seven passes and one failure. Runtime, P1 through P4, actual Terminal streaming, and both real P5 recovery/follow-up cases passed.
- P6 failed `Missing successful native read.` It recorded no native tool results or marker file. File-byte and final `TOOL_OK` assertions were not reached. The cause is unknown, and migration contribution is not ruled out.
- Manual real-TTY evidence is still missing. The current recovery passes do not diagnose or prove a fix for the historical stall.
- Bun 1.4.4 is required. The verified temporary executable was used without changing global Bun 1.3.10. Native pins and the 104-package/236-edge runtime graph remain unchanged.
- `skipLibCheck` skips validation of all `.d.ts` files. Imported signatures still constrain project code. A diagnostic-only check without that flag exposes exactly the known optional genai MCP TS2307 and zero project errors.

The reviewed and executed aggregate was `307f62e0d4e564014fc457d69af50f6ae26583b3a97115dc3f2a04cd5039ad5a`. Final delivery changes README and removes exactly one trailing ASCII space from the acceptance runtime assertion. Every other runtime/source/test/configuration/lock byte matches that approved snapshot. Strict checking passed once after the trim over all eleven files. The recorded 64-test and one-shot live outcomes were not rerun. Detailed historical checkpoints follow; their earlier counts and failures are not current results.

## Frozen implementation

Current source/test/configuration/README aggregate: `f400b2ec38a9d21adb41ba72ecd2199fe81eb6e19f4b0549fd3096d3925b2fce`.

Only README and the single trailing-space removal change this aggregate from the reviewed/executed `307f62` snapshot. This verification document is outside that recipe. The prior README-only audit aggregate was `3e5f11eb5ec94c7252523db25977bf5ea39b715e912ac676403e46a90de1c8ec`.

The independently approved offline baseline remains `8d3c6b107907aad9aa0a048f9543aee77a3a7d3d88449afa7108f477cb3dedfe`. The current candidate adds the runner correction and the actual write-boundary guard described below.

```sh
shasum -a 256 src/*.ts test/*.ts test/fixtures/*.ts README.md package.json bun.lock bunfig.toml tsconfig.json .gitignore | shasum -a 256
```

Original migration evidence is under `.test-output/typescript-bun-migration-BWviLYcl/`. Later sections name their separate evidence directories. `<clean-copy>` means the external test-owned directory recorded in `clean-location.json`; machine-specific paths stay in ignored evidence. At the original offline checkpoint, no global runtime installation, Git publication, real settings/store access, server change or live-model acceptance occurred.

## Original offline checkpoint: eight files and 55 tests

| Check | Verified result | Evidence |
| --- | --- | --- |
| Original behavior | Original 27 Application + 19 Terminal cases passed after typing. | `typed-offline-01.*` |
| Final default suite | 55 passed, zero failed, exit 0, about 14.52s. Includes the original 46 and nine new runtime/actual-bootstrap cases. | `primary-offline-final.*` |
| Final compiler | Real TypeScript 6.0.3, strict/noEmit, zero project errors; all eight migrated files covered. | `compiler-version.*`, `primary-typecheck-final.*`, `typecheck-coverage-final.*`, `final-compiler-summary.json` |
| Signature controls | Valid Genu/native calls pass. Numeric Context and numeric native Chord AbortSignal each fail with only their specific TS2345, not unresolved imports. | `compiler-controls.*`, `compiler-positive/bad-genu/bad-native.*` |
| Declaration diagnostic | With `--skipLibCheck false`, exit 2 exposes exactly the known genai MCP TS2307 and zero project errors. | `declarations-final.*` |
| Saved Node work | Both completed and prior-completed-plus-unfinished stores reopen in Bun with saved IDs/configuration/cwd, replay/recovery/render and follow-up, without resubmission. | `node-to-bun.*`, `node-to-bun-results.json` |
| Runtime rejection | Installed legacy runtimes reject actual Host/acceptance entry before settings, state or fetch. These are one-time controls, not default-suite dependencies. | `unsupported-runtime-results.json`, `unsupported-*` |
| Frozen installation | Primary frozen install and external fresh frozen install preserve manifest/lock hashes and the runtime graph. | `primary-frozen.*`, `clean-frozen-install-cwd.*`, `graph-*.stdout` |
| Isolated execution | The same fresh copy passes real typecheck and all 55 default tests, with zero failures. No primary-project ancestor, NODE_PATH cleared, automatic runtime installs disabled. | `clean-location.json`, `clean-resolution.*`, `clean-typecheck.*`, `clean-offline.*`, `clean-byte-identity.json` |
| Frozen negative | Changing only the disposable TypeScript version fails for frozen-lock inconsistency. Original manifest restored; lock unchanged. | `stale-lock*` |
| Source audit | Original names/deadlines retained; 149 original assertions retained after documented type-erasure/ID/error-guard binding normalization. Both embedded child programs differ only in imports. Actual Host/acceptance import ordering audited. P6 block is byte-identical. | `source-audit.*`, `assertion-audit.json`, `assertion-audit-final.*` |

The locked runtime graph remains the four original pins, 104 reachable package versions with integrities, and 236 dependency edges after import, development dependency addition, primary frozen install and clean install. Only TypeScript 6.0.3 and explicit Node declarations 26.6.6 were added as development dependencies. The npm lock and `.nvmrc` were retired only after reproducibility checks. `CONTEXT.md` and historical terminal plans remain unchanged by this implementation.

## Baseline and recovery checkpoint

Before source edits, the aggregate matched published commit `7b368d86157d533b91b44a54e5303a286ab8df3a`: `5b76e0cb8713e3b76275c9f9679b5fbe9a07b46cafa9a6e1962afbec15c52ef8`. The unchanged Node fixture created completed state and prior completed state followed by an interrupted run. Both normal hosts exited 0; the interrupted host reached a partial then exited through the owned SIGKILL. Each invocation stayed within 30 seconds. Old-owner exits were confirmed before storage-only inspection, which did not open a Harness or reconcile pending work.

The later Bun controller retained original submission/request IDs and the pending task identity, produced one recovered final, then admitted exactly one new follow-up. Saved configuration/cwd stayed authoritative despite deliberately different creation settings. Receipts excluded resubmission. Per-case 30-second and owned-cleanup 15-second bounds were unchanged. The original stores were not regenerated. The recovery proof preceded only later Host indentation and unknown-error metadata guard refinements; recovery/storage logic stayed unchanged, and the final default suites rechecked native close/crash/reopen and error isolation.

Evidence includes `baseline-checkpoint.json`, `baseline-hosts.json`, `node-states-before.json`, baseline source copies, runtime graph snapshots, and per-host logs. This is Node 25 baseline migration evidence, not a Node 24 pass or proof of real-model recovery.

## Failures, corrections and declaration policy

The first real compiler check failed with 260 unfinished project diagnostics and one vendor import error. Project typing reduced this to exactly the vendor error before the policy amendment. Parent and independent policy review then approved changing only `skipLibCheck` to true. No peer install, native upgrade/patch, ambient shim, explicit `any`, suppression or project-file exclusion was added. Earlier blocked snapshots and diagnostics remain retained (`compiler-blocker.json`, `typecheck-01/02/03.*`).

`skipLibCheck` skips validation of **all `.d.ts` files**, not only genai. Imported signatures still constrain project code, as the real Genu/native negative controls demonstrate. Universal vendor declaration soundness is not claimed. The final diagnostic-only check still exposes the absent optional Google MCP peer. See [declaration-policy review](declaration-policy-review.md).

The first new bootstrap regression run failed because BUN_OPTIONS treated quoted preload paths literally. Child stderr exposed the preload-not-found error. A fixed relative test-owned preload corrected the harness; all nine selected cases then passed. No application behavior or assertion was weakened. A first clean-install command also routed `install` as a script when global flags preceded it; changing the actual working directory fixed command routing. The original external copy was reused. The assertion-text audit initially retained equivalent typed-arrow parentheses; normalizing that syntax completed comparison without changing project code.

Actual bootstrap tests use byte-identical source and the real manifest/configuration in fresh test-owned copies. They verify package/direct launch, shell and empty-value precedence, literal dollars, ignored extra environment files, optional absence, saved cwd and sanitized failure. Active pre-import tripwires prove early acceptance errors occur before network/artifact work. Runner-injected environment variables are not evidence of total `process.env` identity; claims concern the documented application settings.

## Original offline handoff limitations

Every recorded outer watchdog was probe-only and unused. Original test deadlines were not increased. Supervisors observed no remaining owned children; process sampling can miss short-lived children. Runtime trace assertions and explicit child executable selection supplement sampling. No Node/older-Bun dependency was added to the permanent default suite.

The primary and isolated copies contain byte-identical reviewed source/tests/manifests/configuration. The isolated copy has its own installed dependencies and test temporary directory, cannot search the primary project's ancestors, and passes both actual commands. It remains available for review via the ignored alias.

No unchanged P6 live run or manual real-TTY acceptance was performed. P6 remains historically inconsistent/failing, real recovery acceptance is incomplete, and the old recovery stall has no verified cause or fix. Fixture success does not clear those limits. At the original handoff, independent review was pending; no commit, staging or push occurred.

## Independent review completed

Independent reviewer `genu-capture-p6` approved frozen aggregate `8d3c6b107907aad9aa0a048f9543aee77a3a7d3d88449afa7108f477cb3dedfe` with no findings in its implementation/offline scope. Independent strict checking passed in 1.67 seconds; all 55 default tests passed in 14.62 seconds. Before/after hashes matched and all 27 observed child PIDs had ended. Evidence: `.test-output/typescript-bun-review-eRZKITgk/review.md`, `independent-checks.json`, and `final-audit.json`. Parent accepted this milestone, not live/manual acceptance.

## Live launch preflight: blocked before live calls

The frozen aggregate still matches and the selected executable reports Bun 1.4.4. Evidence for this phase is `.test-output/typescript-bun-live-preflight-m90O2c7G/`, especially `preflight-summary.json`, `runner-bun.*`, `runner-node.*`, and the tagged upstream `tag-node-test.ts` reference.

The existing selection has seven explicitly bounded cases: P1 180s, P2/P3/P6 170s each, P4 650s, and both P5 cases 390s each. Their total is 2,120s. P5 settlement and follow-up retain separate 150s limits. Each owned-host cleanup allows 15s. A conservative outer inventory totals 2,300s: case limits plus the 5s prerequisite, eleven possible managed-host cleanups (165s), and the runner's 5s defaults for the runtime check and final log hook. This outer inventory was **not armed or used**; it cannot repair an inner runner deadline.

A harmless, settings-free probe demonstrated a runner incompatibility before the live entrypoint loaded. It uses the same `node:test` API: a 5.2s body under an explicit 5.5s body limit, followed by 0.6s of cleanup. Bun completed the body at 5.204s, so its 5s default did not truncate the explicit limit. It started cleanup, then its wrapper timed out at 5.502s and exited 1 before cleanup completed. The existing Node 25.8.1 baseline control ran the identical probe: cleanup completed at 5.806s and the test passed, exit 0. Both 12s probe watchdogs were unused and both supervisors found no owned children remaining.

The tagged Bun implementation explains the difference: `executeTestNode` disposes the body timer before `after` hooks, but `bunTestOptions` also passes that same timeout to the enclosing `bun:test` wrapper. The wrapper measures body **and cleanup**. This is a demonstrated test-runner migration incompatibility, not an observed application or model failure. No comparison with historical P5/P6 failures is supported.

The smallest required correction is runner-only: preserve every original body/manual deadline while allowing the separate wrapper to include the existing cleanup allowance. Increasing only the outer supervisor cannot correct the inner cutoff. That correction needs separate review; no implementation/test/configuration/README change was made here.

The actual `test:acceptance` selection was invoked **zero times**. The live entrypoint did not load configured settings, check the localhost prerequisite, start a Host, call a model or create an acceptance store in this phase. The runtime/P1/P2/P3/P4/both-P5/P6 test assertions were all not entered. Server availability is therefore unknown, not failed. P6 prompt/exact beta-plus-one-LF assertion and P5 native admission/recovery checks remain untouched and unexecuted. No raw-wire capture, retry, alternate endpoint/model, server change, install or Git action occurred. Manual real-TTY proof remains unverified. Work stopped at this verified preflight blocker.

## Runner correction at `0c37`

Evidence: `.test-output/typescript-bun-runner-PaRa5fwr/`. `design.md` records the choice before implementation. `self-review.md` records the connected-code review and comparison with the observed Node control. `source-audit.json` records unchanged files, live calls and strict coverage. This candidate needs fresh independent targeted review before any live run.

The tagged Bun code runs both `afterEach` and `t.after` inside its case wrapper. Moving hooks between those APIs does not separate their deadlines. Global `afterAll` loses per-case cleanup and ordering. Increasing only the wrapper grants extra body time. The chosen test-only adapter retains native `node:test` reporting and enforces the original body deadline separately. It then runs every cleanup hook sequentially, including after a timeout or assertion failure.

Each stop still waits at most 15s before SIGKILL, joins the owned exit and fails on that deadline. A later hook gets its own full limit. Single failures keep their identity. Multiple primary/cleanup failures retain their order in `AggregateError`. The initial scope checks protected Host starts and readiness. Targeted review later demonstrated that final input writes remained unguarded. The boundary correction below closes that gap. No production scheduler or SDK facade was added.

The wrapper reserves two cleanup slots because P1/P4/each P5 register two hosts. P2/P3/P6 register one. It also reserves 5s for forced-exit delivery and native reporting. That allowance does not extend a body timer or graceful-stop deadline.

| Case | Original body limit | Wrapper limit | Each graceful cleanup |
| --- | --- | --- | --- |
| P1 | 180s | 215s | 15s |
| P2/P3/P6 | 170s | 205s | 15s |
| P4 | 650s | 685s | 15s |
| Each P5 | 390s | 425s | 15s |

The runtime check and final log hook retain native defaults. The 5s localhost prerequisite and separate P5 150s settlement/follow-up limits remain unchanged. A future outer inventory based on these wrappers totals 2,380s, including the runtime/prerequisite/log-hook defaults. No acceptance watchdog was armed here.

### Durable regression results

Seven new offline cases exercise the actual helper without importing the live entrypoint. Five native child scenarios use owned workers. Two direct checks cover error identity and expired admissions.

| Control | Observed result |
| --- | --- |
| Body within 6s, cleanup beyond 6s | Body completed near 5.2s. Cleanup completed near 6.4s. Native case passed, exit 0. This crosses Bun's 5s floor. |
| Body overrun | Case failed at the original synthetic 1.2s limit. Owned cleanup completed near 1.3s. Child exit 1. |
| Two cleanup overruns | Each worker received its own 350ms synthetic limit, then SIGKILL. Both exits were joined and both errors survived. Child exit 1. |
| Body assertion plus two cleanup failures | Original assertion and both cleanup errors survived. Both workers exited. Child exit 1. |
| Quit/repeated stop/direct kill | Normal stdin quit, repeat stop and explicit SIGKILL each joined the owned exit. Child exit 0. |
| Error identity/order | Original primary and cleanup objects were retained, singly and together. |
| Expired continuation | A delayed body could not admit later work. |

Synthetic limits do not alter live limits. Child commands/stdout/stderr/exits are retained in `primary-controls-final/` and `clean-controls-final/`, with `regression-results-final.json`. Their 15s safety watchdogs did not fire. Earlier six-control checkpoints remain retained. The first compiler-only TS2322 in the new JSON event parser was fixed with a checked type predicate, not a cast or reduced strictness.

### Final checks and file map

Actual strict checking passed in primary and isolated copies: 1.544s and 1.548s. Both cover all eleven TypeScript files. The actual default suite passed **62/62** in both copies: all original 55 plus seven regressions. Supervised elapsed times were 24.052s and 24.091s. Evidence: `primary-typecheck-final.*`, `clean-typecheck-final.*`, `primary-offline-final.*`, and `clean-offline-final.*`. No outer watchdog fired and no sampled owned child remained.

New files are `test/fixtures/acceptance-case.ts`, `test/fixtures/runner.ts`, and `test/runner.test.ts`. Existing changes are confined to acceptance helper imports/stop delegation/body-scope boundaries and one default-script test filename. At the `0c37` candidate, all original live test calls were byte-identical, including names, assertions, body/manual limits, P5 request/task checks and the entire P6 block. All three production Modules, four other original test/fixture files, README, lock/compiler/runtime configuration, `.gitignore` and `CONTEXT.md` remain byte-identical to the approved baseline.

Real valid Genu/native calls still pass. Numeric Context and AbortSignal each produce only their specific TS2345. The final diagnostic-only declaration check still reports exactly the known genai MCP TS2307 and zero project errors. Accepted `skipLibCheck` policy remains unchanged. Evidence: `compiler-controls-final.json`, `compiler-final-*`, and `declarations-final.*`.

The same isolated installation was reused without installing anything. All fifteen source/test/manifest/lock/configuration files match the primary bytes. NODE_PATH is absent, dependency resolution stays in its own node_modules, and actual execution uses `--no-install`. The complete primary/clean runtime graphs remain the original 104 versions/integrities and 236 edges. The manifest changed only its default test filename list. Evidence: `clean-reuse.json`, `clean-resolution.stdout`, `graph-primary.stdout`, and `graph-clean.stdout`.

No live acceptance, server/prerequisite request, real application configuration/store access, runtime installation, global repair or Git action occurred. Manual real-TTY proof and historical live P5/P6 failures remain open. The unchanged production code retains the earlier scoped Node-store reopen evidence. Work stopped at that candidate for independent review.

## Actual input boundary correction

Targeted review requested one must-fix at `0c37`. Its exact-helper probe recorded a write at 70.390542ms under a 25ms body deadline, then rejected for timeout. Readiness checking preceded another await, so the final write escaped the guard. The earlier 62 green cases did not prove the actual side-effect boundary. The reviewer independently passed strict checking and the 62-test suite, with the hash unchanged. Evidence: `.test-output/typescript-bun-runner-review-dvQKvySR/review.md` and `late-write-result.json`.

The current phase uses that retained red. The old candidate matches the review's `acceptance-after.ts`. No old live or model run was repeated. New evidence is under `.test-output/typescript-bun-write-boundary-IJgvlFqe/`, including copied `reviewer-red-*`, `self-review.md`, `audit.json` and both sets of raw controls.

The shared `sendInput` helper awaits the existing readiness callback, checks the existing body scope, then writes with no intervening await. The checker reads the monotonic deadline directly. It therefore rejects an expired write even before the timeout callback runs. All three admission paths use it: private `turn`, direct P1 startup input and direct P5 interruption input. An AST/source audit finds no remaining raw model-input write/end/submit in acceptance. Startup stderr writes and cleanup quit are not model admissions.

P1 and P5 bodies now have exact guard-only substitutions for their readiness/write pairs. Their entire bodies are no longer byte-identical. Prompt text, input bytes, assertions, names and every body/manual/cleanup budget remain unchanged by exact source comparison. P2/P3/P4/P6 bodies remain byte-identical, including the entire P6 prompt and exact beta-plus-one-LF assertion. Existing scope/timer/wrapper/stop functions, production Modules, worker fixture, other tests, manifest, README, lock/compiler/runtime configuration and `CONTEXT.md` remain unchanged from `0c37`.

Two durable controls use the actual shared helper and a real Writable without importing the live entrypoint. The negative control checks readiness, then consumes an intervening microtask for 180ms under a 100ms body deadline. It blocks the model write before even a zero-delay timer is delivered. Cleanup still sends `/quit\n` outside the expired scope. The positive control preserves the exact legitimate input plus one newline. Both copies retain these structured results in `primary-controls/` and `clean-controls/` as `write-boundary-expired.json` and `write-boundary-positive.json`.

Actual strict checking passes over all eleven TypeScript files: 1.539s primary, 1.556s isolated. Actual default suites pass 64/64 in both copies: the earlier 62 plus two write-boundary controls. Supervised elapsed times are 24.206s and 24.274s. Both outer watchdogs were unused and no sampled owned child remained. Evidence: `primary-typecheck.*`, `clean-typecheck.*`, `primary-offline.*` and `clean-offline.*`.

Only `test/acceptance.test.ts`, `test/fixtures/acceptance-case.ts`, `test/runner.test.ts` and this verification note change. No new files or dependencies were added. The same isolated installation was updated without reinstalling, with all fifteen current source/manifest/lock/configuration files byte-matched. NODE_PATH was cleared and execution used `--no-install`. Real valid Genu/native calls pass. Numeric Context and AbortSignal retain their specific TS2345. Diagnostic-only declaration checking still reports exactly the known genai MCP TS2307 and zero project errors. Complete primary/clean graphs still match the original 104 package versions/integrities and 236 edges. The accepted declaration policy is unchanged.

No live selection, configured server request, real settings/user-store access, raw-wire repair, model exploration, Git action or global change occurred. Manual TTY and historical P5/P6 outcomes remain unverified. At that checkpoint, the source was frozen for targeted independent re-review, not live acceptance.

## Corrected offline re-review approved

The targeted reviewer approved `307f62e0d4e564014fc457d69af50f6ae26583b3a97115dc3f2a04cd5039ad5a` with no findings. Its revised exact-helper probe recorded zero late writes before timer delivery. Valid input and cleanup quit also passed. Independent strict checking covered eleven files in 1.670s, and all 64 default tests passed in 24.318s. All fifteen isolated files still matched. All 39 observed or explicitly logged owned PIDs had ended. Evidence: `.test-output/typescript-bun-write-review-ZTNLL3yO/review.md` and adjacent results. Parent accepted this corrected offline milestone before authorizing the live selection.

## One full live acceptance selection

Exactly one invocation ran against the existing configured localhost server using the reviewed Bun 1.4.4 source at `307f62`. That aggregate stayed unchanged throughout execution. No solved preflight experiment or separate live probe ran.

```sh
PATH="<verified-bun-dir>:$PATH" <verified-bun> --no-env-file --no-install run test:acceptance
```

The exact executable, command, version, hash, working directory, timing and inherited-environment policy are recorded in `.test-output/typescript-bun-live-A1N9ch77/attempt-started.json`. The supervisor changed only per-command PATH and fresh test-owned TMPDIR. The normal entrypoint loaded configuration. Server, model, auth, prompts and native environment-loading rules stayed unchanged.

The normal 5s prerequisite returned HTTP 200. The run exited 1 after 187.091s supervised, with seven passes and one failure. The 2,380s outer watchdog and separate 15s owned-cleanup bound were retained and unused. No inner deadline failed. Every original body/manual limit, separate P5 150s settlement/follow-up limit and individual 15s cleanup limit remained unchanged.

| Case | Result | Elapsed | Assertions reached |
| --- | --- | --- | --- |
| Bun runtime | PASS | 0.48ms | Exact 1.4.4 assertion. |
| P1 | PASS | 0.986s | All: package command, fresh SQLite completion, stable root, single replay and cleanup. |
| P2 | PASS | 16.835s | All: incremental thinking/answer snapshots, real Terminal/stdout streaming, native request/HTTP/content/settlement attribution and final once. |
| P3 | PASS | 8.257s | All: no supplied readable thinking, streamed answer/Terminal bytes and native attribution. |
| P4 | PASS | 12.705s | All: three turns, last answer replay once, context-dependent follow-up and cleanup. |
| P5 SIGINT | PASS | 71.174s | All: unfinished admission, old-owner exit, restore/pending state, original IDs/task, fresh native response, settlement/render once and follow-up within separate limits. |
| P5 SIGKILL | PASS | 72.036s | All corresponding interruption/recovery/follow-up assertions. |
| P6 | FAIL | 4.987s | Nonempty persisted completion/render/readiness passed. First tool-success check failed: `Missing successful native read.` |

Each fresh P5 store retained original receipt 8 and its request ID on generation task 9 after interruption. Recovery settled against answer 12. The deliberate follow-up used receipt 14, task 15 and answer 16. Recorded request/HTTP/fresh-content checks passed for both recovered and follow-up work. This is recovery of the original admission, not a new client resubmission. Complete IDs/timestamps and restore records are in `case-evidence.json` and `live-summary.json`.

P6 recorded one generation request and HTTP 200, completed receipt 8 against answer 11/task 9, and rendered a nonempty 180-character answer containing `TOOL_OK`. It recorded zero native tool-result events and created no marker file. The loop failed on read before checking write/edit/bash. The exact beta-plus-one-LF file assertion and final `TOOL_OK` assertion were not reached. The registered failure cleanup stopped its Host, which exited 0. The entire P6 body/prompt/assertions remained unchanged.

All seven stores/workspaces are fresh suite-owned directories under `.test-output/acceptance-NAjdI1/`. They remain available with `evidence.jsonl`. No user/demo store was used or opened by this worker. All eleven recorded Hosts exited: ten with code 0 and the intended interrupted Host with SIGKILL. The supervisor observed fifteen owned process identities and found none remaining. It used no external cleanup signal. Raw stdout/stderr are retained as `acceptance.stdout` and `acceptance.stderr`; the latter includes the exact failed assertion. `acceptance.result.json`, `case-evidence.json` and `live-summary.json` retain command/budget/exit and per-case evidence.

### Interpretation and stop

This run demonstrates passing P1 through both P5 checks on the migrated runtime. It does not diagnose or prove a fix for the historical recovery stall. P6 remains non-passing because native tool execution was not demonstrated.

An earlier Node 25 pre-fix P6 run also failed the read-success check with no tool results or marker. That earlier prompt/source differs. Later Node checks with the clarified prompt instead showed partial tool execution and empty finals. The current no-tool symptom is similar to historical evidence, but this single run does not establish its cause or prove that this exact failure predates migration. It cannot attribute the outcome to the model, provider/normalization or Bun, or rule out a migration regression. No raw-wire investigation or comparative retry occurred.

No second selection, alternate endpoint/model, server startup/reconfiguration, resubmission, assertion/budget change, install, global repair or Git action occurred. At the end of that phase, source/test/configuration/README remained frozen at the reviewed hash. Manual real-TTY acceptance remains separate and unverified. Work stopped after this single attempt and owned-process cleanup. Parent accepted the completed assessment, not full Product acceptance.

## Final documentation and pre-publication audit

Only README and this verification note changed in that documentation-only audit phase. README now states the current strict/default/live results and removes the stale claim that real interruption checks remain outstanding. Historical failures remain recorded. No runtime/source/test/configuration/lock bytes changed, so the reviewed 64-test and live results still apply without another execution.

Audit evidence is under `.test-output/typescript-bun-publication-KSWyoTq7/`. `allowlist.json` records all 35 intended publication paths, including deletions and intentional parent planning/status documents. `approved-byte-comparison.json` proves that README is the only changed aggregate file. File hashes and a baseline-to-proposal diff summary are retained separately. No broad staging command was used.

Read-only Git checks found local `main`, HEAD and public origin main at published baseline `7b368d86157d533b91b44a54e5303a286ab8df3a`, with origin `https://github.com/gpmarques/genu.git`. Repository-local author name/email match that baseline author. No staged changes, remote advance or unrelated path appeared. No fetch, branch mutation or global configuration change occurred.

The proposed payload contains text only, not settings, auth files, stores, binaries, dependencies or raw evidence. Local documentation links resolve. External links were inventoried, not fetched for this audit. Credential-pattern and personal-host/path scans found no real credential or fingerprint. `fixture-only`, `GATE_DUMMY_SECRET`, the redacted-thinking word `secret` and `genu-local-no-auth` are deliberate dummy strings, not usable credentials. The Authorization expression references a runtime environment variable; it does not publish its value. Lock integrity hashes and credential-provider package names are not secrets.

That audit found one trailing space at `test/acceptance.test.ts:148`. Tracked `git diff --check` passed, but the per-new-file no-index check reported the line. The documentation-only phase preserved the approved source and reported the finding. Parent subsequently authorized removing only that ASCII space before publication.

That audit did not clear P6 or manual-TTY acceptance. No model investigation, live retry, install, staging, commit or push occurred at that checkpoint. Parent subsequently completed final self-review and authorized normal publication.

## Authorized publication preparation

The final source differs from reviewed `307f62` only by one removed ASCII space at the end of the runtime assertion on line 148. The exact one-byte delta and every other runtime/source/test/configuration/lock hash are recorded in `.test-output/typescript-bun-publish-OKx5hKUP/preservation-proof.json`. Frozen parent planning/status documents were not edited. README also clarifies that a fresh manual workspace does not load the project's `.env`; nondefault server settings and a required key must already be exported. No credentials were read or copied, and commands/settings remain unchanged.

Real strict checking ran exactly once after the trim: exit 0, 1.953s, all eleven project files included, no watchdog use or owned children remaining. Evidence: `strict-after-trim.*`. The 64 default tests and one live seven-pass/one-failure assessment were not rerun. Their recorded outcomes and P6/manual-TTY limits remain unchanged.

The explicit publication allowlist contains 35 paths, including deletions and the frozen parent documents. Final privacy, local-link and per-new-file whitespace checks precede staging; the staged path set and `git diff --cached --check` must also pass. Local/remote main must still descend directly from baseline `7b368d86157d533b91b44a54e5303a286ab8df3a`. No force, hook bypass, auth repair, fetch, rebase, new runtime or extra live activity is authorized.

Parent authorized one separate migration commit and one normal push to the existing public origin. Authorization is not proof of publication. The exact staged audit, commit/push exits, resulting commit/remote SHA and final clean-tree check belong to the ignored delivery receipt under `.test-output/typescript-bun-publish-OKx5hKUP/`. This note is not edited after committing to record its own SHA. Publication does not imply full Product acceptance.
