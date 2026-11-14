# Accepted bounded test audit

The parent accepts the bounded campaign after both fresh independent preservation reviews approve it. The audit removes 2 of 21 targeted declarations. The gap remains 19, so the removal target is not met. The complete ledger and second review retain the other 99 named contracts. This acceptance does not close full Product acceptance.

Pinned HEAD remains `dee1754ef9dff5f13bcd7f013dc2051b8f53a2ba` on `chore/test-audit`. The four original ledgers keep their rows and history, with applied notes at the top. Independent layer review approved only A23 consolidation and Host H02 deletion. No whole file, shared fixture, or production seam became dead.

```mermaid
flowchart LR
  Application -->|owns| Admission
  Terminal -->|owns| Presentation
  Host -->|owns| Bootstrap
  Runner -->|owns| Evidence
  Review -->|approves| Audit
```

## Counts and changes

| Measure | Original | Repaired/moved pre-cut | After A23 | Final |
| --- | ---: | ---: | ---: | ---: |
| Declarations | 101 | 101 | 100 | 99 |
| Registered passing cases | 142 | 142 | 141 | 140 |
| Failed/skipped cases | 0/0 | 0/0 | 0/0 | 0/0 |
| Default test files | 3 | 4 | 4 | 4 |

The pre-cut identity set exactly matches all 142 original registered names. Final identities remove only the two approved names. No row is dropped, renamed, grouped, or added. The final 99 declarations are the original 96 R and 3 repaired F entries. The 21-declaration target is not met. The ledgers name the remaining storage, protocol, lifecycle, TTY, history, configuration, and evidence contracts.

| Final owner | Declarations | Cases | Physical lines |
| --- | ---: | ---: | ---: |
| `test/application.test.ts` | 40 | 55 | 1326 |
| `test/terminal.test.ts` | 31 | 45 | 1011 |
| `test/host.test.ts` | 11 | 20 | 570 |
| `test/runner.test.ts` | 17 | 20 | 258 |

Seven pure stage predicates and `stageTrace` move from Application to Runner. The pure streaming predicate T32 moves from Terminal to Runner. Twelve Host declarations and their existing local bootstrap helpers first move into new Host, before the one Host cut. Moves earn zero deletion credit. Default routing explicitly retains Application, Terminal, Host, and Runner, in that order.

A23, `s2: raw native admission retains the lane after caller cancellation`, consolidates into A38, `s3: raw admission cannot be overtaken by delete after the private input waiter cancels`. The keeper now queues list and delete during the same held native commit. It tracks both completions separately, requires both pending, then checks the listed root's `work_pending` refusal. It requires the unchanged-ID retry receipt to be `done` and retains successful deletion after completion. A09's separate receipt-identity and one-request proof remains byte-identical.

Host H02, `runtime-baseline-bun-1.4.4`, is redundant with `host-env-package-and-direct: direct literal` and `package literal`. Both real launch keepers still require successful startup, trace version `1.4.4`, and `execPath === process.execPath`. The production runtime gate remains unchanged.

A25 captures the authentic cancellation error's created ID. After releasing acquisition, it sequentially awaits public `source.list(ctx)` calls until that row reports exactly `deleteRefusal === null`. The loop uses the existing 5000 ms fixture observation budget and event-turn primitive. It never passes an async predicate to synchronous `until`. Final checks require zero candidate views, root startup selection, and the retained ID/title with `current: false` and no attachment refusal. The source's successful submission and original outcome checks remain.

Host H08 imports the complete copied Host in a fresh child inside the same workspace with an invalid `.env` directory. It requires exit 0, `IMPORT_COMPLETED`, no stderr/prompt/state, and unchanged child SIGINT/SIGTERM listener counts. Existing relative/default lookup and invalid-path controls remain.

Host H09 retains all 38 bad rows and both positive controls. The unsafe identifier now belongs to the nondefault model and requires exactly `ModelsFileInvalid at models[1].id.`. The overflow row writes raw JSON `1e999`, not JSON.stringify's null, and requires exactly `ModelsFileInvalid at models[0].cost.input.`. Those messages also label assertion failures. Existing privacy and native-boundary checks remain.

The parser/body comparison records 95 retained declarations byte-identical, four repaired/carried bodies, and exactly two removals. `stageTrace`, `copiedHost`, and `copiedLaunch` are byte-identical moves. The four shared support files and excluded acceptance file remain unchanged.

## Coverage

The unchanged locked ignored tool is `.test-output/test-audit-instrumentation-20261113T1256Z` (`TOOL`). It uses instrumenter 6.0.3 and coverage library 3.2.2. Evidence is `.test-output/test-audit-cutover` (`CUT`). Both paths are relative to `worktrees/genu/test-audit`, not the primary checkout. The preload filters exact audit-worktree source paths. The tool and dependency cache are not copied to primary. Original raw coverage and summary are preserved as `original-coverage-78022.json` and `original-summary-78022.json` under `CUT`.

| Production file | Original and final lines | Exact line percent | Original and final branches | Exact branch percent |
| --- | ---: | ---: | ---: | ---: |
| `src/application.ts` | 449/468 | 95.940171 | 373/429 | 86.946387 |
| `src/chat.ts` | 94/144 | 65.277778 | 102/135 | 75.555556 |
| `src/terminal.ts` | 267/271 | 98.523985 | 219/241 | 90.871369 |
| Total | 810/883 | 91.732729 | 694/805 | 86.211180 |

Every metric has zero loss in the pre-cut, A23-cut, H02-cut, and final runs. Comparisons against both original and repaired pre-cut baselines pass the fixed 2-percentage-point total/per-file budget. Covered line and branch-slot keys have zero lost or gained entries. Repairs do not reset the allowance. Native Bun line-only denominators are not used. This official coverage observes only the three parent-process production paths. Copied Hosts and child execution are not merged.

The same final four-file coverage command runs at every cutover stage. `$BUN` means the verified Bun 1.4.4 binary:

```sh
TOOL=.test-output/test-audit-instrumentation-20261113T1256Z
"$BUN" test --no-env-file --no-install --preload "./$TOOL/preload.mjs" \
  ./test/application.test.ts ./test/terminal.test.ts ./test/host.test.ts ./test/runner.test.ts
```

## Fresh preservation receipts

The parent received both reports automatically and supplied the following receipts. These are report receipts, not links to review files.

| Reviewer | Decision | Reviewed evidence |
| --- | --- | --- |
| `genu-test-preserve-host-terminal` | APPROVE, no findings | Actual old/new bodies, Host mutation failures, source restoration, and coverage at every phase. |
| `genu-test-preserve-application` | APPROVE, no findings | Actual A23/A38 assertion transfer, A25 exact-null barrier and mutations, all Harness guards, 95 unchanged bodies, and four changed bodies. |

The parent also supplied independent verification results: strict checking exits 0 for 12 files, the default suite passes all 140 cases in 31.003 seconds, and official coverage passes all 140 cases in 31.454 seconds. The line and branch totals, per-file metrics, and covered keys remain identical to every cutover baseline. The 90-second outer bound and 15-second cleanup allowance are unused. Reviewers change no source. The worker runs no new tests or coverage during documentation and local delivery.

The parent accepts this bounded result under user delegation. The 19-declaration shortfall remains explicit. Coverage budgets, CI gates, runtime pins, and deadlines are not relaxed. Guidance below remains a proposal. Local delivery is authorized only as an uncommitted working-tree patch, with the user's dirty primary lock preserved.

## Commands and results

`CUT/commands.json` records every command argument, exit, duration, bound, and process-group outcome. Logs and receipts keep the names below. The initial three checks also retain their original receipts under `TOOL`. All commands unset NODE_PATH and put the verified binary directory first on PATH. The actual runtime is `1.4.4+38afee6c8`, despite the binary's directory name. Its SHA-256 is `0a2237cdcfa0d16ef501d9acca9f0026309ef348bea7393a64e8d1e3609565cc`.

| Evidence label | Command after `$BUN` | Exit | Seconds | Result |
| --- | --- | ---: | ---: | --- |
| `pre-cut-typecheck` | `--no-env-file run typecheck` | 2 | 1.637 | Two edit-induced type errors: environment index and optional cost. Fixed before any cut. |
| `pre-cut-typecheck-fixed` | `--no-env-file run typecheck` | 0 | 1.526 | Strict green. |
| `pre-cut-default` | `--no-env-file run test` | 0 | 31.284 | 142 pass. |
| `pre-cut-coverage` | Four-file coverage command above | 0 | 31.478 | 142 pass. |
| `cut-a23-owners` | `test --no-env-file --no-install ./test/application.test.ts ./test/runner.test.ts` | 0 | 19.984 | 75 pass. |
| `cut-a23-coverage` | Four-file coverage command above | 0 | 31.396 | 141 pass. |
| `cut-h02-owners` | `test --no-env-file --no-install ./test/terminal.test.ts ./test/host.test.ts` | 0 | 11.263 | 65 pass. |
| `cut-h02-coverage` | Four-file coverage command above | 0 | 31.287 | 140 pass. |
| `final-typecheck` | `--no-env-file run typecheck` | 0 | 1.540 | Strict green after the last meaningful edit. |
| `final-default` | `--no-env-file run test` | 0 | 31.103 | 140 pass, zero failures/skips. |
| `final-files` | `--no-env-file --no-install ./node_modules/typescript/bin/tsc --noEmit --project tsconfig.json --listFilesOnly` | 0 | 0.348 | Exactly 12 project files, including Host. No tsconfig change. |
| `final-coverage` | Four-file coverage command above | 0 | 31.336 | 140 pass on the exact final test/source snapshot. |

Final coverage is a new measurement, not reuse of the earlier H02 snapshot. H09 gained only an assertion-message argument after that snapshot. README then updates only the current 12-file/140-case reference and preserves historical acceptance counts. No speed improvement is claimed.

Each runner command has a 90-second outer bound and separate 15-second owned cleanup allowance. No timeout, escalation, or remaining outer process group occurs. Existing child cleanup hooks join their children. Inner body/cleanup deadlines stay unchanged. Filtered mutation cases are intentional selection, not suite skips.

## Temporary production controls

Each command below uses `test --no-env-file --no-install FILE --test-name-pattern REGEX`. Regexes anchor the exact keeper names stated above. `CUT/commands.json` contains their complete literal arguments. Each mutation touches the actual production owner, one at a time. Each restore checks all three source hashes and an empty `git diff HEAD -- src`.

| Evidence label | Actual mutation and selected file | Exit | Intended observation |
| --- | --- | ---: | --- |
| `mutation-a38-list` | `src/application.ts` list returns `[]` early when `admissions.size > 0`. Application, exact A38. | 1 | Added pending-list assertion fails: `listing cannot pass the held raw native admission`, true versus false. Delete guard is unchanged. Failed-test teardown also rejects the still-pending delete assertion after Application cancellation. That secondary error is not the detection evidence. |
| `mutation-a25-delivery` | Delivery guard changes OR to AND. Application, exact A25. | 0 | Proposal survives. The cancelled staging candidate has both `active` and `visible` false, so AND still suppresses delivery. No caught-mutation claim. |
| `mutation-a25-unguarded-delivery` | Remove that actual delivery guard. Application, exact A25. | 1 | After the exact-null settlement barrier, final `views.length === 0` fails with 1. This catches real late projector delivery, not changed selection or an unrelated error. |
| `mutation-h08-import` | Bypass actual `import.meta.main`. Host, exact H08. | 1 | Child exit-0 assertion fails with `genu failed`, exit 1. |
| `mutation-h08-import-cause` | Same bypass, with a temporary diagnostic around the child's real `process.loadEnvFile`. Host, exact H08. | 1 | Same assertion reports `ENV_DIRECTORY_REJECTED EISDIR`. The invalid `.env` directory causes failure before later dependencies/catalog. Diagnostic test bytes are restored too. |
| `mutation-h09-identifier` | Remove identifier control-character guard. Host, exact H09. | 1 | Initial run reports missing rejection. A label is then added to identify the exact row. |
| `mutation-h09-identifier-labeled` | Repeat identifier bypass. Host, exact H09. | 1 | `Missing expected rejection: ModelsFileInvalid at models[1].id.` No unrelated default failure masks the row. |
| `mutation-h09-overflow` | Remove cost's `Number.isFinite` guard. Host, exact H09. | 1 | `Missing expected rejection: ModelsFileInvalid at models[0].cost.input.` Raw exponent reaches that guard. |
| `mutation-h03-runtime` | Invert actual supported-runtime gate. Host, direct/package literal keepers only. | 1 | Both startup-success assertions fail with `genu requires Bun 1.4.4.`, child exit 1. |

All controls finish without outer timeout or remaining outer process group. The early-list mutation is a semantic bad read, not proof that bypassing Application's private queue alone fails. Native Session also serializes reads. No fake Native boolean, new production export, or production test seam is introduced. No product defect is inferred from a deliberate mutation.

## Preservation and size

All production bytes are restored to HEAD:

| Path | SHA-256 |
| --- | --- |
| `src/application.ts` | `0f66c8fc02f60af56710fa004b0375471ee18ecc22d2ed0288d34e574c77f5d6` |
| `src/chat.ts` | `ac38f97e47247fb3a5ab989adb12dc90311672d41062b801964fc5fe1004f33c` |
| `src/terminal.ts` | `86f68c15c79d3f7d20f26b4ef927864204533ad100085a313828c9db80c849ce` |

`CUT/mutation-*-restored.json` records each restoration. `initial-hashes.json`, `final-coverage-hashes.json`, and `body-check.json` preserve the payload evidence. The final path-bound digest is `52c38d6d6323f45f5ded0aadac2909179e50feff14b37c1c3e96771dd2b5e5ef`. Recipe: sort tracked `src`, `test`, manifest, root lock, bunfig, and tsconfig paths, add new `test/host.test.ts`, then hash each UTF-8 path, a NUL byte, and its exact bytes in sequence with SHA-256.

The task lock remains `137f8119191d327bca7e02ad9830dc4aad77142b109025fe8d293b74ef2f134a`. Root dependencies, runtime pins, compiler policy, acceptance routing, four support files, and tool preload/manifest/lock remain unchanged. Only the default test script changes. Before local delivery, primary checkout HEAD stays pinned on `main` and its sole dirty path is `bun.lock`, SHA-256 `36be2894ce360af240927eff4218ebc77f3088a5992f244e15102455f599f902`. That user lock is excluded from the patch. Its bytes, the index bytes, HEAD, and empty staged paths must remain unchanged. Accepted test and coverage results come from the isolated audit worktree with its committed lock, not the primary checkout's user-modified lock.

| Category/path | Added lines | Removed lines |
| --- | ---: | ---: |
| Production | 0 | 0 |
| Shared test support | 0 | 0 |
| `test/application.test.ts` | 28 | 106 |
| `test/terminal.test.ts` | 5 | 553 |
| `test/host.test.ts` (new, includes moves) | 570 | 0 |
| `test/runner.test.ts` (includes moves) | 86 | 0 |
| `package.json` default routing only | 1 | 1 |
| `README.md` current inventory only | 1 | 1 |

Default tests grow from 3135 to 3165 physical lines, net +30, because witness repairs and owner imports exceed the 30 removed scenario lines. Support stays 535 lines. Combined tests/support grow from 3670 to 3700. Production stays 1427 lines. The audit finds no authorized test-only production seam to remove, so the net-negative production aim is not achieved. Moves are not reported as hundreds of test deletions. Untracked campaign documentation and ignored local measurement/control scripts are counted separately in `CUT/diff-numstat.txt` and `CUT/size-report.json`, not as production simplification.

## Proposed guidance, not applied

Before adding a raw-admission scenario, name the strongest existing native-event keeper. Extend it only for observations of that same event. Keep different cancellation phases, native states, output lifetimes, and evidence boundaries independent. Keep Host configuration tests under Host and acceptance predicates under Harness. A rejection row must leave unrelated prerequisites valid, check the intended curated error, and verify serialized bytes. Prefer real-launch version plus executable checks over another isolated version declaration. For deletions, require assertion preservation and a meaningful owner mutation when coverage alone cannot prove it.

The worker used test-audit and both campaign/coverage references, ponytail, karpathy-guidelines, simple-english, and show-me. It read all four ledgers and the accepted baseline. It did not start a new audit cycle, spawn agents, change production, install dependencies, stage, commit, push, publish, merge, or remove worktrees. No real model, supplied server, private environment/auth, or user store is accessed. Existing test-owned loopback HTTP and temporary stores remain the only model transport/storage witnesses. Historical P6, manual TTY, and full Product acceptance gaps remain open. Both fresh independent preservation reviews approve the bounded audit, and the parent accepts it. No commit, push, or full Product acceptance is authorized.
