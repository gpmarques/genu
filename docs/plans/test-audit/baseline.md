# Test audit baseline

The parent accepts the bounded audit after fresh Application/Harness and Host/Terminal preservation approvals. The removal target remains unmet: 2 of 21 declarations removed, with a gap of 19. The final suite retains 99 declarations and passes 140 cases. Official line/branch coverage stays exactly at this baseline for every production file and the total. Tests/support grow by 30 lines. Production and shared support changes are zero. No production seam retires and no speedup is claimed. See [results](results.md) for the automatic review receipts, independent checks, and local-delivery boundary. The original measurement record below stays unchanged.

Measurement accepted. Read-only owner lanes are underway. The campaign keeps the existing locked ignored Istanbul tool project and its exact command. No root promotion or reinstall is needed. No source, test, fixture, root dependency, configuration, or threshold changes occurred.

## Scope and target

Pinned HEAD: `dee1754ef9dff5f13bcd7f013dc2051b8f53a2ba`.
Workspace worktree: `worktrees/genu/test-audit`.
Branch: `chore/test-audit`.

The fixed target removes the least valuable 20% of default-suite source declarations: at least **21 of 101**, leaving at most 80. The retention bar takes priority over that number. Registered cases are a separate measure, not a substitute for declarations. Deleting rows, grouping cases, or renaming tests must not count as deleting declarations.

Both line and branch coverage must lose no more than 2 percentage points, for the production total and each of the three production files. Existing gates must not weaken. No coverage thresholds or CI configuration exist in this checkout. The missing branch baseline does not create a zero or 100% branch baseline.

Every future declaration needs an R/F/C/D evidence entry: retain, fix, consolidate, or delete. Consolidation and deletion need a named keeper or evidence that no contract exists. The owner review must read the test, production owner, callers, sibling proof, and relevant history before judgment. No such review is claimed here.

## Inventory and outcomes

Counts use the installed TypeScript parser for source declarations and actual Bun output for registered cases. The ignored `inventory.json` maps each declaration to its loop values and registered names. Loops inside a test body do not create declarations or registered cases.

| Default file | Declarations | Registered cases | Physical lines | Baseline | Coverage run |
| --- | ---: | ---: | ---: | --- | --- |
| `test/application.test.ts` | 48 | 66 | 1404 | 66 pass | 66 pass |
| `test/terminal.test.ts` | 44 | 67 | 1559 | 67 pass | 67 pass |
| `test/runner.test.ts` | 9 | 9 | 172 | 9 pass | 9 pass |
| Total | 101 | 142 | 3135 | 142 pass | 142 pass |

Support files: `provider.ts` 228 lines, `reopen.ts` 146, `runner.ts` 77, `acceptance-case.ts` 84, all under `test/fixtures/`. Support totals 535 lines. Default tests plus support total 3670 lines. Inline helpers already count in their test files. Production totals 1427 physical lines, separately: Application 800, Host 234, Terminal 393.

`test/fixtures/runner.ts:45` contains one synthetic child registration used by runner controls. It is support, not another default-suite declaration. Its intentional failing child scenarios pass only when the parent asserts the expected failures. Those failures are not baseline product failures.

Baseline failures: none. Unconditional skips: none. Conditional or unexplained skips: none. No todo or only sites occur in the inventoried suite or support registration. There is nothing to unskip. No tests were edited to obtain this result.

Generated registrations, with source lines pinned to HEAD:

| File | Declaration line | Loop values | Registered cases |
| --- | ---: | --- | ---: |
| Application | 55 | request, http, fresh, persisted | 4 |
| Application | 798 | selected, unselected-queued, unselected-placed, owned-background, cwd, extension, tool, model-tool, deleted-owner | 9 |
| Application | 1293 | rename, delete | 2 |
| Application | 1321 | blocked, background, waiting, completing, queued-input, placed-input, queued-write | 7 |
| Terminal | 70 | lateFailure false/true | 2 |
| Terminal | 110 | output/client | 2 |
| Terminal | 439 | buffered EOF, live EOF, caller, SIGINT | 4 |
| Terminal | 571 | exact, wrong, EOF, caller, SIGINT | 5 |
| Terminal | 746 | [SIGINT,true], [caller,true], [caller,false] | 3 |
| Terminal | 912 | caller/SIGINT | 2 |
| Terminal | 919 | error true/false | 2 |
| Terminal | 983 | buffered false/true | 2 |
| Terminal | 1135 | direct/package × literal/shell-empty/absent | 6 |
| Terminal | 1166 | direct/acceptance | 2 |
| Terminal | 1222 | acceptance/reopen × json/url | 4 |

All other default declarations register once. Application adds 18 cases through expansion. Terminal adds 23. Thus 101 declarations register 142 cases.

## Commands and runtime

Raw evidence directory, ignored and outside the ordinary `coverage/` directory:
`.test-output/test-audit-baseline-20261113T124427Z/`.

`BUN` names the verified local binary, whose installed directory has an older version label. Its actual revision is `1.4.4+38afee6c8`. SHA-256: `0a2237cdcfa0d16ef501d9acca9f0026309ef348bea7393a64e8d1e3609565cc`. The ignored state and handoff files record its actual path.

Each command used that binary, with its directory first on PATH for children and NODE_PATH unset. Every outer command had a 90-second bound and a separate 15-second owned cleanup allowance. No timeout or cleanup escalation occurred. All three check process groups were absent after exit. Test body limits stayed unchanged.

| Command, abbreviated binary as `bun` | Exit | Wall seconds |
| --- | ---: | ---: |
| `bun --no-env-file install --frozen-lockfile` | 0 | 0.398 |
| `bun --no-env-file run typecheck` | 0 | 1.740 |
| `bun --no-env-file run test` | 0 | 31.186 |
| Native coverage command below | 0 | 31.181 |

The normal test script is:
`bun test --no-env-file --no-install ./test/application.test.ts ./test/terminal.test.ts ./test/runner.test.ts`.
Tests import `node:test` and run through Bun's compatibility runner. The strict script runs the local TypeScript compiler with `--noEmit --project tsconfig.json`.

The frozen install created this worktree's own `node_modules`. All six direct package resolutions point inside it. It installed 105 packages and blocked two postinstall scripts by default. For this initial native baseline, no trust override, optional MCP package, runtime change, or tooling dependency was added. Native 1.2.0, Inquirer 5.1.7, TypeScript 6.0.3, Node types 26.6.6, and the existing strict/skipLibCheck policy remain unchanged.

## Coverage validity

The installed binary's saved `bun-test-help.txt` confirms text/LCOV reporters and the coverage output directory flag. No Context7 tool was available in this worker session. The actual CLI and generated LCOV are the evidence, not assumed documentation flags.

```sh
bun test --no-env-file --no-install ./test/application.test.ts ./test/terminal.test.ts ./test/runner.test.ts \
  --coverage --coverage-reporter=text --coverage-reporter=lcov \
  --coverage-dir=.test-output/test-audit-baseline-20261113T124427Z/native-coverage
```

This is a separate coverage measurement, not a retry. It selects the same three files as the normal script. The raw LCOV remains in that directory. `production-summary.json` sums only records whose paths are the three production files. Raw native text totals include support and are not the campaign total.

| Production file | Covered / measured lines | Line coverage | Branch coverage |
| --- | ---: | ---: | --- |
| `src/application.ts` | 593 / 620 | 95.645161% | Unmeasured |
| `src/chat.ts` | 121 / 183 | 66.120219% | Unmeasured |
| `src/terminal.ts` | 320 / 324 | 98.765432% | Unmeasured |
| Production total | 1034 / 1127 | 91.748004% | Unmeasured |

LCOV has **no BRDA, BRF, or BRH records**, including for files with conditionals. Text reports functions and lines only. Function coverage is not branch coverage. There is no branch denominator or valid branch budget. Native parent-process coverage also does not merge child-process execution. In particular, Host subprocess paths are not fully represented. Future line comparisons must keep the same measurement selection and filtering.

The native measurement cannot supply branch coverage. The authorized isolated prototype below resolves that measurement limit without changing the root project. No c8/V8-on-Bun assumption, alternate runtime, weaker budget, or custom branch detector is used.

## Istanbul feasibility

Evidence and the isolated tool project live at `.test-output/test-audit-instrumentation-20261113T1256Z/`, abbreviated as `TOOL` below. The tool project's own package manifest and Bun lockfile pin `istanbul-lib-instrument` 6.0.3 and `istanbul-lib-coverage` 3.2.2. A normal `bun --no-env-file add --dev --exact istanbul-lib-instrument istanbul-lib-coverage` resolved those versions. Installation passed in 3.087 seconds. Root dependencies and the root lockfile did not change.

The installed instrumenter's public API accepts `esModules: true` and `parserPlugins: ['typescript']`. Its generated counters retain source locations. Bun's public runtime `onLoad` hook returns instrumented contents with loader `ts`. The hook checks exact paths for the three worktree production files. It never transforms tests, support, dependencies, the primary checkout, or copied Host files. Source inspection and fixture copying still read unchanged disk bytes.

A seven-line TypeScript fixture proves the counter semantics: true-only records `[1,0]` and 50% branch coverage. Calling false then records `[1,1]` and 100%. Instrumenting each real source file produces a nonzero branch denominator before loading. The fixture check passed in 0.238 seconds.

The full unchanged default selection ran once:

```sh
TOOL=.test-output/test-audit-instrumentation-20261113T1256Z
"$BUN" test --no-env-file --no-install --preload "./$TOOL/preload.mjs" \
  ./test/application.test.ts ./test/terminal.test.ts ./test/runner.test.ts
```

It exited 0 in 31.379 seconds: Application 66 pass, Terminal 67 pass, Runner 9 pass, no failures or skips. All three exact production paths loaded through the hook and recorded branch hits. The run retained the original test names, declaration count, runtime, deadlines, and child launch behavior. Its raw coverage is `coverage-78022.json`, and the official summary is `summary-78022.json`, both under `TOOL`.

| Production file | Covered / measured lines | Line coverage | Covered / measured branch slots | Branch coverage |
| --- | ---: | ---: | ---: | ---: |
| `src/application.ts` | 449 / 468 | 95.94% | 373 / 429 | 86.94% |
| `src/chat.ts` | 94 / 144 | 65.27% | 102 / 135 | 75.55% |
| `src/terminal.ts` | 267 / 271 | 98.52% | 219 / 241 | 90.87% |
| Production total | 810 / 883 | 91.73% | 694 / 805 | 86.21% |

These percentages are the official Istanbul summary values. Compare exact covered/total ratios for the 2-point budget, not rounded display values. They form a separate baseline. Do not compare their denominators or percentages with native coverage. `branchesTrue` is not measured because logical truth reporting is disabled. The campaign uses Istanbul's `branches` metric, not condition-combination coverage.

The collector uses official coverage-map APIs and includes initial zero-hit data for every unloaded target. A separate exit control passed: a process that immediately exits 23 keeps exit 23, emits zero hits, and retains all three nonzero branch denominators. Its summary is `summary-78227.json`. Collector code does not change the process exit status.

All commands used 90-second outer bounds plus 15 seconds for owned cleanup. No timeout, escalation, or remaining owned process group occurred. No inner test limits changed. This is parent-process-only coverage. Copied Hosts and child processes do not inherit the CLI preload, so Host child execution remains unmeasured. No supplied server or real model ran. Raw production counters, before/after hashes, commands, exits, limits, and source preservation are in `TOOL/handoff.json`.

Accepted campaign measurement: keep `TOOL` and its locked dependencies unchanged. Use the exact command above after future cuts, with the same preload, production paths, and default selection. The main budget uses the exact Istanbul covered/total ratios, within 2 points for lines and branches, both total and per file. The native line-only baseline stays separate. No new baseline, reinstall, or root tooling promotion is required.

## Read-only owner lanes

The parent assigned these ranges for read-only classification. Shared fixture edits must later have one serialized owner. The [Harness ledger](ledger-harness.md) classifies all 16 declarations in that lane.

| Lane | Declaration locations | Production or support owner | Declarations / cases |
| --- | --- | --- | ---: |
| Application | `application.test.ts:99-1404` | `src/application.ts`, deterministic/reopen support | 41 / 56 |
| Terminal | `terminal.test.ts:35-1030` | `src/terminal.ts`, streaming and TTY support | 32 / 46 |
| Host | `terminal.test.ts:1031-1559` | `src/chat.ts`, package/environment/catalog boundaries | 12 / 21 |
| Harness | `application.test.ts:43-98`, all `runner.test.ts` | shared fixture assertions, runner deadlines and cleanup | 16 / 19 |

The Harness lane is the shared-support steward. All four fixture files also serve live acceptance directly or indirectly. No entire fixture is live-only, but live-only functions and branches remain excluded from deletion until scope is justified. Do not treat low production coverage contribution as proof that support tests lack a contract.

`test/acceptance.test.ts` is excluded from the target and executions. It contains seven source declarations, statically expanding to eight cases, plus an after hook, and 292 physical lines. It was read for overlap only. Default tests do spawn acceptance bootstrap negative controls in fresh test-owned directories. Those fail before test registration or server queries, as their passing parent assertions require. No real-model acceptance or supplied-server query ran. Historical P6 tool proof still has an unknown cause. Local passes do not close that independent regression or full Product acceptance.

## Preservation and handoff

Primary HEAD stayed pinned. Before and after, primary status names showed only modified `bun.lock`, and the staged diff was empty. Its SHA-256 stayed `36be2894ce360af240927eff4218ebc77f3088a5992f244e15102455f599f902`. No private environment, auth, user configuration, or unrelated untracked content was read or copied. The conversations-models worktree was untouched.

The task lockfile stayed at committed SHA-256 `137f8119191d327bca7e02ad9830dc4aad77142b109025fe8d293b74ef2f134a`. The initial byte hash of the primary index was not taken. `state.json` records the final index hash without claiming a before/after byte comparison. Staged paths were empty at both observations.

Only this documentation and ignored evidence/tooling were written. The feasibility follow-up also compared SHA-256 hashes of every tracked source, test, fixture, root manifest, root lockfile, and compiler/runner configuration before and after. All matched. It recorded new index hashes for that follow-up only, without filling the missing initial baseline hash.

No staging, commit, merge, push, branch deletion, worktree removal, source fix, threshold change, test deletion, or deadline extension occurred. No child agents were spawned. No owned check process groups remained. The handoff is a green local suite with complete declaration counts, separate native line metrics, and a valid isolated Istanbul line/branch baseline. It is not a completed pruning campaign. The parent accepted the existing ignored measurement tool and assigned read-only lanes. Deletion and cutover remain later phases.
