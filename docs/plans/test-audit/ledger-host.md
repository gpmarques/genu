# Host test audit ledger

## Applied cutover note

All twelve original Host declarations and their local bootstrap helpers first move into new `test/host.test.ts`. H08 imports that complete copied Host in a fresh child within the invalid-env workspace. H09 retains all 38 bad rows and both positives, with isolated nondefault-ID and raw exponent witnesses. After the 142-case pre-cut run and A23 cut, only H02 is removed. Host now owns 11 declarations and 20 cases. The direct/package literal runtime and executable assertions remain. Import, identifier, overflow, and runtime mutations fail at their intended assertions. A temporary child diagnostic confirms EISDIR causes the import mutation failure. All source and diagnostic bytes are restored. Coverage remains identical. See [results](results.md). Fresh reviewer `genu-test-preserve-host-terminal` approves with no findings. The parent accepts the bounded audit. The original classifications and history below stay unchanged.

Read-only owner review at `dee1754ef9dff5f13bcd7f013dc2051b8f53a2ba` on `chore/test-audit`. This lane owns exactly 12 declarations and 21 registered cases in `test/terminal.test.ts:1031–1559`. Earlier Terminal declarations belong to another lane. They were read only for overlap.

Result: R 9, F 2, C 0, D 1 declarations. Registered cases: R 18, F 2, C 0, D 1. The single deletion candidate removes one declaration, not any table rows. No deletion, move, assertion repair, test execution, mutation, installation, or configuration change occurred here.

## Scope and evidence

The campaign target is 21 removals from 101 default-suite declarations. The baseline registers 142 passing cases with zero skips. The retention bar takes priority over the target. This lane offers one removal and retains eleven declarations. It cannot supply the remaining campaign removals without losing named contracts.

The inventory is `.test-output/test-audit-baseline-20261113T124427Z/inventory.json`. The baseline report is `docs/plans/test-audit/baseline.md`. The official measurement receipt is `.test-output/test-audit-instrumentation-20261113T1256Z/handoff.json`.

| Official Istanbul baseline | Lines, covered/total | Branch slots, covered/total |
| --- | ---: | ---: |
| `src/application.ts` | 449/468 | 373/429 |
| `src/chat.ts` | 94/144 | 102/135 |
| `src/terminal.ts` | 267/271 | 219/241 |
| Production total | 810/883 | 694/805 |

Both metrics must stay within two percentage points of baseline, in total and for every production file. Compare exact ratios. The locked isolated tools are `istanbul-lib-instrument` 6.0.3 and `istanbul-lib-coverage` 3.2.2. They remain an ignored tool project. No root promotion is part of this lane.

This coverage measures only the parent process. It does not merge copied Host or CLI child execution. Zero recorded contribution from a CLI case is not zero behavioral value. All candidate coverage deltas remain unmeasured until serialized cutover.

The review read every owned callback, every loop/table, both copied-bootstrap helpers, all of `src/chat.ts`, relevant Application construction/validation/shutdown, and Terminal rendering/shutdown. It also read `test/fixtures/provider.ts`, `test/fixtures/reopen.ts`, `test/fixtures/acceptance-case.ts`, and the actual acceptance entrypoint. Local Native 1.2.0 auth implementation was inspected under this worktree's `node_modules`, not a global Pi installation.

```mermaid
flowchart LR
    Command -->|loads| Host
    Host -->|loads| Catalog
    Host -->|opens| Application
    Application -->|owns| Storage
    Host -->|runs| Terminal
    Acceptance -->|loads| Catalog
    Reopen -->|loads| Catalog
```

Acceptance and Reopen load the same catalog but have different error handlers. A production Host catch cannot protect either caller from an uncaught loader cause.

## Declaration ledger

R means retain. F means retain the contract and repair an existing weak witness. C means consolidate into a named stronger test. D means remove redundant proof. Locations below refer to the pinned source, before any future move.

| ID | Mark | Location and exact declaration name | Cases | Named contract and evidence |
| --- | --- | --- | ---: | --- |
| H01 | R | `test/terminal.test.ts:1031–1061`, `foreground command: empty pipe, quit, signal and color environments need no model` | 1 | Real CLI exits successfully on empty EOF, `/quit`, and SIGTERM. NO_COLOR suppresses forced color and FORCE_COLOR enables it on a pipe. It asserts actual child status and escape bytes at lines 1048–1060. Owner: `src/chat.ts:162–234`, `src/terminal.ts:116–119` and signal/shutdown handling. H03 lacks empty EOF and SIGTERM, so it is not a full keeper. |
| H02 | D | `test/terminal.test.ts:1063–1065`, `runtime-baseline-bun-1.4.4` | 1 | The one assertion rejects a default-suite process whose reported Bun version is not 1.4.4. H03's actual child trace already checks that version and the exact parent executable at lines 1125–1126. Full deletion evidence follows below. |
| H03 | R | `test/terminal.test.ts:1135–1161`, `host-env-package-and-direct: ${entry} ${settings}` | 6 | Direct and package startup honor literal dollar text, shell/empty-value precedence, optional absence, ignored extra env files, saved cwd, and zero submissions. The helper asserts actual runtime, executable, cwd, no fetch, and sanitized stderr at lines 1120–1129. The callback inspects real SQLite at lines 1146–1158. Owner: `src/chat.ts:170–200`, `bunfig.toml:2`, `package.json:11`. |
| H04 | R | `test/terminal.test.ts:1166–1175`, `host-env-error-before-resources: ${entry}` | 2 | A real `.env` directory error stops direct Host and acceptance startup with exit 1, no prompt, no state/artifacts, and the correct boundary diagnostic. Owner: `src/chat.ts:175–178`, `test/acceptance.test.ts:15–21`. The acceptance fixture copy intentionally fails before importing its uncopied helper files. H07 reaches a later catalog boundary and does not replace these loading-error controls. |
| H05 | R | `test/terminal.test.ts:1178–1207`, `host-catalog: real Host persists declared defaults without replacing a saved model` | 1 | Real direct/package CLI persists the declared pair, keeps the entire old agent when the default changes, applies the new default to fresh state, and reports an exact curated missing-model diagnostic without replacing saved configuration. Assertions: lines 1192–1206. Owner: `src/chat.ts:181–200,225–227`, `src/application.ts:121–131,188–224`. H11 does not execute Host `main()` or assert its diagnostic. |
| H06 | R | `test/terminal.test.ts:1209–1218`, `host-catalog: forged native diagnostics never print through the real Host` | 1 | Both forged native code/name combinations at actual `Harness.open` must fail generically without revealing their message or impersonating curated configuration/model diagnostics. Assertions: lines 1212–1216. Owner: `src/chat.ts:225–230`, `src/application.ts:165–167`. Neither H10's native wrapper check nor Terminal command error controls invoke this CLI formatter. |
| H07 | R | `test/terminal.test.ts:1222–1263`, `catalog-privacy: ${entry} rejects private ${invalid} before resources` | 4 | Actual acceptance and real Reopen entries must catch JSON parser/URL causes before state, artifacts, or fetch. They must exit 1 without printing private tokens or the complete URL. Assertions: lines 1251–1261. Owner: `test/acceptance.test.ts:36–46,289–292`, `test/fixtures/reopen.ts:18–35,96–109,112–113`. These are separate handlers, not duplicates of H06. |
| H08 | F | `test/terminal.test.ts:1267–1294`, `host-catalog: lookup and validation precede state creation; loader import is inert` | 1 | Retain cwd-relative/default lookup, independence from CHAT_DATA_DIR, and missing/malformed/empty-path failures before Store creation. Assertions: lines 1275–1292. Repair only the import-inert witness at lines 1269–1273, which checks a copied workspace while importing the original module into the parent process. Owner: `src/chat.ts:112–121,181,195–200,234`. Details below. |
| H09 | F | `test/terminal.test.ts:1296–1340`, `host-catalog: exact descriptor and environment boundaries` | 1 | Retain strict schema/default/provider/API/capability/numeric/URL validation, sanitized diagnostics, unmapped-variable isolation, and valid same-ID/different-provider catalogs. Assertions: lines 1324–1339. Repair two existing malformed witnesses: unsafe ID also invalidates the default, and JSON.stringify converts numeric overflow to null. Owner: `src/chat.ts:28–108,120–159`. Details below. |
| H10 | R | `test/terminal.test.ts:1342–1417`, `host-catalog: native auth is scoped and configuration errors authenticate origin` | 1 | Explicit built-in/custom credentials remain isolated, captured, runtime-only, and provider-scoped. It checks hidden bearer/workload/file inputs, empty/newline values, URL override scope, keyless isolation, wrapped native failures, retained cause identity, and native Responses selection. Assertions: lines 1355–1416. Owner: `src/chat.ts:123–159`. There is no equivalent scoped-auth keeper elsewhere. |
| H11 | R | `test/terminal.test.ts:1419–1530`, `host-catalog: native Completions and SQLite preserve history across defaults and missing models` | 1 | Actual Native Completions HTTP and SQLite preserve the saved model/context across changed defaults, isolate fresh history, send the mapped key, attribute observer HTTP/completion to the native task, reject a missing old model without replacement dispatch, retain all saved records, and exclude the key from closed databases/catalog. Assertions: lines 1465–1479,1496–1528. Owner: loader plus Application/Terminal and real Reopen observation. H05 has no actual model request or HTTP/key/context proof. |
| H12 | R | `test/terminal.test.ts:1532–1559`, `host-cwd-alias: real bootstrap preserves canonical cwd and rejects a different directory` | 1 | A controlled filesystem alias must retain canonical cwd and identical device/inode. A different physical directory must fail the original strict cwd assertion, not fail an earlier missing-catalog guard. Assertions: lines 1541–1557 and helper line 1127. Owner: copied-bootstrap harness serving real Host startup. Its platform regression is independent of ordinary H03 success. |

No owned declaration has skip, todo, only, or conditional skip. The baseline inventory also reports zero skips. No skip was silently removed or treated as a candidate.

## Tables and honest row coverage

H03 is one declaration with six registered cases. Retain every row: `direct literal`, `direct shell-empty`, `direct absent`, `package literal`, `package shell-empty`, and `package absent`. The package route adds the actual outer `bun run` and inner script boundary. It is not a redundant second name for direct execution.

For both routes, literal checks `state-$GENU_LITERAL`, not an expanded value. Shell-empty checks shell state and present-but-empty FORCE_COLOR overriding file `0`. Absent checks default `.genu`, ignoring `.env.local` and `.env.test`. All rows check saved launch cwd and zero input submissions. No row has a different mark.

H04 is one declaration with two registered R rows: `direct` and `acceptance`. H07 is one declaration with four registered R rows: `acceptance json`, `acceptance url`, `reopen json`, and `reopen url`. JSON causes and URL causes arise from different native error paths. Both callers need both witnesses.

H01's plain/forced/dumb settings are an internal loop, not three registered cases. Its SIGTERM child is also inside the same declaration. The dumb row only checks color absence on a pipe. It does not independently prove the TERM branch on a real TTY. Retain the declaration for its other distinct CLI contracts. Do not claim that this audit fills the TTY gap.

H06's two forged codes are an internal loop, not two declarations or registrations. H08's three invalid paths are internal rows. H09 contains 38 malformed values: 14 initial values plus 24 descriptor changes, including seven URL changes. Its positive unmapped-environment and same-ID/different-provider checks remain in the same declaration. H10's four invalid-environment objects are also internal rows.

H09's unsafe-ID and overflow rows need F repairs. The other malformed values retain their individual contracts. The declaration remains one F, not 38 removals or new registrations. H08's import witness needs F repair, while its existing lookup and CLI rows stay retained.

## Ranked removal candidate

### 1. H02: redundant positive runtime assertion

Mark: D. Confidence: high from the actual executable/trace chain. Estimated declaration reduction: one. Registered-case reduction: one. No C candidates are justified in this lane.

- Actual failure detected: the default test process reports `process.versions.bun !== '1.4.4'`. This test does not launch the Host, exercise its unsupported-runtime rejection, inspect package routing, or guard any extra version range.
- Production seam and non-test callers: the runtime gate is private `main()` at `src/chat.ts:170–174`, reached by the direct CLI and `package.json:11`. The assertion itself has no production caller or export. Acceptance independently gates its own startup at `test/acceptance.test.ts:11–14`.
- Existing stronger keeper: `host-env-package-and-direct: direct literal`, declared at `test/terminal.test.ts:1135`, uses `copiedLaunch` at lines 1080–1131. It spawns `process.execPath`, requires a trace, checks `value.bun === '1.4.4'`, and checks `value.execPath === process.execPath`. Thus the child uses the same executable as the test process and verifies its runtime. `host-env-package-and-direct: package literal` also checks outer/inner package execution. Preserve both rows and the runtime/executable assertions.
- Assertions to carry before deletion: none. The exact version assertion already exists at line 1125. The executable identity assertion at line 1126 gives the connection to the parent runtime. Do not replace them with manifest/engine string inspection.
- Unlocked dead production code: none. Do not delete the runtime guard, `main()`, or any export. Unlocked test support: none. `copiedHost`, `copiedLaunch`, and their trace checks remain needed by H03–H06/H08/H12. Only H02's three-line declaration can disappear.
- Coverage delta: unmeasured. The declaration executes no production statement. That is source evidence, not a measured zero. Parent must compare the same official coverage command after serialized deletion, including all three production files.
- Preservation control, not executed here: invert the supported-version condition in a disposable copied `src/chat.ts`. The named direct/package H03 keepers must fail their successful-start assertions. The existing trace version/executable assertions must remain intact. Restoring source byte-for-byte is mandatory. Historical unsupported-runtime controls are separate evidence, not a permanent dependency on an extra installed runtime.
- History: `git log -L 1063,1065:test/terminal.test.ts` attributes this assertion to `1730885`, the Bun migration. That same commit introduced the stronger copied-bootstrap trace/runtime assertions. The migration's positive-runtime contract survives in the real launch keeper.

Deleting H02 does not prove unsupported runtimes fail before all resources. That remains the production gate plus the separately recorded migration controls. H02 never proved that rejection contract either.

## Retained assertion repairs

These repairs preserve existing promises. They do not add tests for uncovered features. Neither repair counts toward the declaration-removal target. They are proposals only.

### H08: bind the import-inert check to its actual workspace

The test creates `workspace/.env` as a directory, then imports `../src/chat.ts` in the parent. That import resolves the original worktree module and runs with the parent's cwd. The `.genu` assertion checks the copied workspace instead. An unchanged SIGINT count is useful but insufficient to prove that import did not load settings or open resources.

Retain the declaration's current relative/default/missing/malformed/empty-path checks. Repair the import region inside that same declaration with a fresh child importing the copied module from the copied workspace. Keep a test-owned invalid `.env` and require successful import, no bootstrap diagnostic, no prompt, and no state creation. Check the child's own listener counts rather than unrelated parent listeners. Use explicit offline flags and test-owned environment values. Do not change parent cwd or inspect user settings.

A mutation that removes the `import.meta.main` gate must fail the repaired import assertion for invoking `main()`, not for an unrelated missing dependency. Use the complete copied source/dependency link already supplied by `copiedHost`. Do not add a loader export, reset hook, or general launch-mode framework to production.

### H09: isolate the intended rejection guard

The unsafe-ID row replaces `model-a` with `bad\u202ename`, while the default still refers to `model-a`. If identifier control-character validation disappears, default lookup still fails. The broad accepted error expression includes `ModelsDefaultUnavailable`, so the row can remain green for the wrong reason.

Repair that existing row by changing a nondefault descriptor's ID, or by updating its default pair consistently. Require the curated invalid-identifier location/code. Keep all other fields valid. Removing the identifier-control guard must then fail this witness rather than reach a missing-default rejection.

The overflow row sets a cost to `1e999` and then serializes it through JSON.stringify. Serialization changes Infinity to null. The loader therefore tests a wrong type, not numeric overflow. Retain the finite-number contract and repair the serialized witness to contain a raw valid JSON numeric exponent such as `1e999`. Require the existing curated cost rejection without echoing the value. Removing the finite-number check must then be observable.

The other malformed rows still matter. Do not collapse distinct API, credential-bearing-field, provider identity, capability, or URL rules to reach a count. No mutation or repair ran in this review, so neither repair is claimed effective yet.

## Keepers across lane boundaries

| Contract | Existing named keeper and location | Why it does not replace the owned Host proof |
| --- | --- | --- |
| Persisted model/context versus fresh default | `s2: one SQLite store retains selection, context, latest answer, and two configured defaults`, `test/application.test.ts:612–659` | Uses deterministic provider defaults. It does not execute the catalog loader, mapped HTTP authentication, or real Host CLI. Retain H05 and H11. |
| Paused startup validates old saved references | `s2: paused startup validates ${kind} before any new dispatch`, `test/application.test.ts:798–849` | Covers selected/unselected/recovering model, cwd, extension, tool, and ownership cases. It does not assert real Host formatting or catalog composition. Retain H05's exact CLI diagnostic. |
| Confirmed process exit and native recovery | `sqlite-reopen-and-failures: confirmed process exit before close/crash recovery`, `test/application.test.ts:278–316` | Uses deterministic Reopen modes and does not exercise `realConfiguration()` loader/privacy. Retain H07's real startup controls and H11's real observation request. |
| Terminal rejects native-shaped errors | `S2 terminal: unknown failure after committed activation stops without trusting native diagnostic fields`, `test/terminal.test.ts:243–267`, and `S3 terminal: raw native-shaped rename failure is not trusted or printed`, `test/terminal.test.ts:526–537` | These reject through in-process command handling, not `main()` stderr. Retain H06's actual forged Host diagnostics. |
| Client-only signal isolation | `terminal signal while waiting detaches only Client and restores listeners`, `test/terminal.test.ts:617–636` | Emits SIGINT in-process while another Client survives. It does not prove actual SIGTERM foreground process shutdown. Retain H01. |
| Begin Host closure before Terminal joins work | `S2 terminal: stop notifies owner before blocked command joins; notifier failure does not skip cleanup`, `test/terminal.test.ts:269–298`, and `S2 terminal: EOF during a native model wait notifies owner without waiting for the model`, `test/terminal.test.ts:300–317` | Tests Terminal's onStop contract. They complement the actual executable's shutdown path, not replace it. No cross-lane deletion is proposed. |

These are references, not reclassification of another lane's declarations. Live acceptance `P1-default-start` and `P4-last-answer-and-context` are excluded from the removal count and were not run. Their separate selection cannot substitute for default-suite CLI safeguards.

The current configurable provider/default selection is not a promise to replace historical pairs. H05/H11 deliberately retain `local/model-a` after the default becomes `local/model-b`. Real legacy data still requires its exact operator-declared provider/model pair, as README states. No automatic `llama` alias, fixed Qwen default, or inferred compatibility branch is justified by these tests.

## Retained false positives and mutation map

All entries below are source-backed mutation proposals for later preservation review, not executed results. They name actual current keeper assertions. Parent-only coverage cannot discharge them.

| Tempting cut | Keep because | Deliberate mutation and named catcher |
| --- | --- | --- |
| H01 appears to duplicate `/quit` success | Empty EOF, NO_COLOR conflict, and actual SIGTERM remain independent CLI behavior. | Ignore NO_COLOR in `src/terminal.ts:116`, then H01's plain row must fail its escape-byte assertion. Remove SIGTERM handling, then its signal child must fail the zero-status requirement. |
| H03 repeats six launches | Direct/package and all three environment settings protect separate startup routes and precedence rules. | Replace native literal env loading with expansion, or reverse shell precedence. Named `direct literal`/`package literal` must lose the literal state path. Named `direct shell-empty`/`package shell-empty` must fail state/color checks. No new test rows are needed. |
| H04 and H07 both fail before resources | Environment loading errors and later loader causes use different guards. | Ignore every `.env` error in Host. `host-env-error-before-resources: direct` must fail exit/prompt/state assertions. Remove acceptance's early loading-error exit. Its named `acceptance` row must reject the altered outcome. |
| H05 and H11 both change defaults | CLI wiring/diagnostics and actual Native HTTP/context behavior are different boundaries. | Hardcode Host's `agent.model` to the old pair. H05's fresh CLI state must fail. Change Application startup to rewrite saved agents to the new default. H05's old document equality and H11's request sequence/history must fail. |
| H06 appears to be a fabricated error test | Code/name forgery at public Harness opening reproduced a credible trust-boundary failure. | Replace private-class/management checks with a matching `code` test that prints `error.message`. `host-catalog: forged native diagnostics never print through the real Host` must expose its token and fail. |
| H07 tests test-support entrypoints | The actual acceptance and real Reopen entrypoints formerly leaked preserved raw causes. | Rethrow or print raw bootstrap causes in each caller independently. Named `catalog-privacy: acceptance rejects private json/url before resources` and corresponding `reopen` rows must fail on their tokens/full URL. H06 cannot catch either caller mutation. |
| H09 looks like an implementation table | It guards an operator-facing configuration schema, including rejecting credential-bearing overrides. | Permit descriptor `headers` through the strict field check. `host-catalog: exact descriptor and environment boundaries` must fail the corresponding rejection. Fix its two weak rows before claiming identifier/overflow mutation coverage. |
| H10 uses native prototype mocks | Public Native boundaries exercise credential isolation, native wrapping, and curated error origin without exporting private errors. | Expose the whole environment through authContext.env. H10's inspected Anthropic resolver must fail on the custom bearer/workload variables. Use one global LLAMA override/key for all providers. Its `other` provider URL and keyless auth assertions must fail. |
| H11 is relatively large/slow | It proves real Native Completions, persisted history, old-reference routing, HTTP attribution, and runtime-only auth. | Substitute the changed default on reopen. Its `['model-a','model-a','model-b']` request assertion must fail. Persist the mapped key in agent state. Its closed-file secret scan must fail. |
| H12 tests a fixture helper | It prevents the verified alias regression and an accidentally vacuous wrong-directory control. | Remove prelaunch realpath in copiedHost. The controlled alias must fail its strict physical-workspace assertion even on hosts whose ordinary tmpdir is canonical. Remove/relax the helper's cwd equality. H12's expected AssertionError must disappear and fail the negative control. |

H03 observes environment values through actual startup, rendered color, and saved state. It does not independently prove every environment-sensitive import remains delayed. In particular, a harmless identifier rename or some import hoists can preserve these outputs. Do not promote those changes to a claimed caught mutation. The approved load-before-import ordering and historical static/dynamic controls remain documented in `docs/plans/typescript-bun/02-architecture.md` and its verification report.

No owned test is a source-string grep. No source guard in another lane was marked useless by analogy. Public configuration keys, paths, and architecture boundaries need semantic evidence, not a blanket rule against static assertions.

## History that changes the judgment

Git has three relevant committed snapshots. `7b368d8` contains the original foreground command behavior. `1730885` migrated to Bun and added both H02 and the stronger actual runtime/bootstrap matrix. `dee1754` added catalog behavior, privacy controls, and the canonical-cwd regression. `git blame` and `git log -L` tie those regions to these snapshots.

Tracked verification explains the failures within the larger feature commit:

- `docs/plans/typescript-bun/verification.md`, “Original offline checkpoint” and “Failures, corrections and declaration policy”, records actual command routing, literal environment behavior, and the original bootstrap checks. Unsupported-runtime checks were one-time controls, not a second supported runtime.
- `docs/plans/conversations-models/verification.md`, “Diagnosis” through “Authorized results”, records eight failures caused by alias spelling. The controlled symlink regression ran red before canonicalization. A different physical cwd still failed the original strict equality after the correction. H12 is not a disposable source-restatement test.
- The same report's “S1 implementation and recovery” records a real Host failure at the required exact missing-model diagnostic. Generic CLI failure was insufficient. H05 protects the corrected public error message, not merely duplicate SQLite state.
- “Independent S1 privacy finding” through “Privacy correction commands and preservation” records uncaught loader causes in actual acceptance and real Reopen startup. All four sharper JSON/URL witnesses failed on private tokens before the handler fix. H07 cannot consolidate into production Host sanitization.
- “S2 integration blockers owned by Terminal” records a real observation child exiting 0 without required generation/HTTP/completion trace. H11's trace assertions caught the buffered-input/EOF race. A zero exit or generic HTTP mock is not an adequate keeper.

These are tracked verification records inspected in this review. Their historical commands were not rerun, and private historical transcripts or live artifacts were not opened.

## Layer plan

Retire no whole test file. The earlier Terminal declarations still own real Terminal behavior. Move retained Host declarations and their local bootstrap helpers into a canonical `test/host.test.ts` during a later serialized cutover. That is an ownership move, not eleven removals. Update the explicit default test selection only under the parent's shared-file ownership.

H09 and H10 are the clearest misplaced direct-loader unit tests. They never run Terminal despite living in `terminal.test.ts`. Move them intact to the Host suite. H08 mixes direct-loader and actual CLI checks. Keep it together under Host while repairing its existing import witness. H05/H11 remain catalog integration keepers, not duplicate Application unit tests.

Keep `copiedHost` and `copiedLaunch` local to their sole owning Host suite. Their optional directory/cwd/forgery arguments serve existing negative controls. No general fixture namespace, new shared facade, or launch-mode framework is needed. Coordinate any common-fixture change with the Harness lane rather than duplicating its runner or observation helpers.

There is no unlocked test-only production seam in this lane. `loadHostModels` has a real non-test caller in Host `main()` at `src/chat.ts:181`, plus acceptance/Reopen callers. `applicationDiagnostic` has a real Host caller at lines 187/226. `isManagementFailure` has a real Terminal caller. Keep these exports. `ConfigurationFailure`, validators, and `main()` are already private. Do not export them for the proposed F repairs or delete them because unit tests move.

The smallest cutover is H02 deletion with existing H03 proof intact. A larger ownership move is optional and has zero deletion credit. Do not merge H05 with H11 or fold unrelated table rows merely to reduce declaration counts.

## Proposed AGENTS gate

Do not edit AGENTS in this phase. Proposed text drawn from the observed patterns:

> Before adding a runtime assertion, identify the existing actual-launch keeper. Prefer its version plus executable-identity check over another process-version declaration. Keep Host configuration tests with the Host owner, not in Terminal tests. For a rejection row, keep every other prerequisite valid and assert the intended curated error. Check serialized input bytes when JavaScript values change during JSON serialization. For privacy, exercise every real caller that can print a preserved cause. Host, acceptance, and Reopen error handlers are separate trust boundaries. Zero unique parent-process coverage is not proof that a child CLI test lacks value.

## Read-only verification and limits

Initial HEAD and branch matched the pinned task. `git diff --exit-code HEAD -- src test package.json bun.lock bunfig.toml tsconfig.json` passed before the review. A path-bound SHA-256 digest covered all 15 tracked source/test/root-tooling files. The recipe sorts paths and hashes each UTF-8 path, a NUL byte, and its exact file bytes in sequence.

Initial and final digests match: `e89f676991a7e5f26548a01ab8bc55bedebfa9f521b1c25dc4cdf71b13f739a6`, covering the same 15 paths. Final `git diff --exit-code HEAD` and `git diff --cached --exit-code` both passed. HEAD and branch stayed pinned. No tracked payload edit occurred.

Only this ledger was written by this lane. Shared-worktree documentation from other lanes is outside that claim. No source/test/configuration/dependency/Git metadata edit, primary-checkout access, user env/auth/private-store read, server request, live acceptance, or recursive delegation occurred. Tests, runtime probes, mutations, and final coverage belong to the parent's later serialized phase. No new green result or preservation proof is claimed here.
