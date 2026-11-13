# Status: Conversations and models

## Gates

- Gate 1 — Product: APPROVED by parent review under delegated authority, including the narrow startup amendment. This is not a separate user approval.
- Gate 2 — Architecture: APPROVED by parent review under delegated authority. Independent fixture/revised-Architecture review also passed, with no remaining MustFix.
- Gate 3 — Program Design: PARENT REVIEW PASS under delegated authority. The two required clarifications are recorded in Program Design and gate reviews. This is not user approval.
- Gate 4 — Slice plan: PARENT REVIEW PASS under delegated authority, not separate user approval.
- Feature implementation: S1, S2, and S3 ACCEPTED by the parent under delegated authority after fresh independent reviews. Fresh S3 reviewer `genu-s3-fresh-review` returned APPROVE with no findings for frozen payload `0125303409e446b147a5020c4e53ad5f3b86b380327e23514e2f87feae6291f1`. Independent strict exits 0 and default passes 142/142 once. This completes the feature/offline milestone, not full original Product acceptance.
- Local delivery: AUTHORIZED for one local feature commit and a primary `main` fast-forward. The actual outcome belongs in the ignored delivery receipt. No push or publication is authorized.

The user delegated gate decisions to autonomous review with verifiable evidence. Do not request another user permission or label a self-review as user approval. The parent approved Product, its narrow startup amendment, and the revised Architecture in separate reviews. See [gate reviews](gate-reviews.md). The parent passed Gate 3 with the two clarifications now recorded. Gate 4 first authorized S1 only. Later fresh reviews and parent acceptance complete all three slices. Discovery, mockups, and design approval alone are not feature runtime proof.

## Required workflow skills

These rules apply from the user's latest explicit process instruction. They are not retroactive claims about earlier workers.

1. Gate 3 always uses both `codebase-design` and `ponytail`.
2. Every implementing worker always uses both `ponytail` and `karpathy-guidelines`.
3. Every slice implementation review uses a FRESH reviewer with `ponytail-review`. The parent dispatches that reviewer after handoff. Do not reuse a resumed cross-slice reviewer.

The parent loaded both Gate 3 skills and reviewed the actual Program Design comparison, Module Interface, and deletion test. This records parent review, not unverified past worker skill invocations. The current privacy-fix continuation uses `ponytail` and `karpathy-guidelines`. Earlier reviews/findings remain valid historical evidence, not fresh-policy compliance. No installed, global, or workspace guidance change is requested.

## Goal

- Target outcome: manage saved Conversations in one genu store through the existing terminal, without a fixed model identity.
- User-visible proof: create, list, open, rename, and logically delete Conversations. New Conversations use the configured default. Existing Conversations keep their saved model and execution configuration.
- Quantitative checks: all five operations work across restart in one database. At least two declared model IDs coexist. A changed default affects only new Conversations. A missing saved model produces a clear error without fallback, overwritten execution configuration, history erasure, or new model/tool dispatch before validation. Production has zero literal Qwen assumptions or compatibility branches.

Logical deletion means removal from normal use, not physical erasure. The command, confirmation, result, and documentation must state that history remains on disk. Rename changes title metadata only.

## Starting point

- Base commit: `1730885cbf0efd655ea4b53ff0e9af8b4d02f117`.
- Base tree: `ad21831a5d48c20e4847a6d18aa8190cfbf2e418`.
- Corrected task payload manifest: `425e966934a1804560f16ee63345316a3ec33660dbd281f82354fb982c37ed46`. This uncommitted fixture-only baseline is separate from the published commit. See [verification](verification.md).
- Task branch: `feat/conversations-models`.
- Workspace: `worktrees/genu/conversations-models`, relative to the workspace root.
- Existing implementation: three TypeScript Modules, one native Harness, and one native SQLite store. The terminal always attaches to root ID 1.
- Required runtime: Bun 1.4.4. Native Chord, Pi AI, and pi-durable pins remain 1.2.0. Inquirer remains 5.1.7.
- Historical evidence: strict checking of 11 files and 64/64 offline tests passed. The one live selection recorded seven passes and one P6 failure. Manual real-TTY acceptance remains unverified.
- Gate 1 used documentation and a static mockup only. Gate 2 received separate authorization for one frozen install and one strict/default baseline selection. At that earlier checkpoint no feature implementation or live model request was authorized. Gate 4 later authorized S1 offline implementation only.

The primary checkout stays on its existing branch and commit. Its pre-existing dirty `bun.lock` is not copied or changed. Ignored task evidence records its byte hash and the primary index hash before and after workspace creation.

## Search space

- Reuse: native Conversations, history, saved agent configuration, documents, task inspection, and the existing attach/detach contract.
- Core path: idle command, saved Conversation change, visible result, restart, and continued use.
- Allowed Product scope: `/new`, `/list`, `/open`, `/rename`, `/delete`, and existing `/quit` at idle prompts.
- Held fixed: one store and execution owner, saved configuration, cancellation isolation, joined detach, output protection, native dependency pins, and existing acceptance limits.
- Excluded: physical deletion, direct SQL, vendor changes, another store, coding-agent sessions, history browser, fork UI, picker, mid-run commands, system-prompt work, and P6 fixes.
- Riskiest unknown: selection and recovery across several Conversations. Native progress covers the whole store, while current genu validation and recovery reporting center on root.

The parent selected an explicit application-owned model catalog and configured default provider/model pair. The optional `GENU_MODELS_FILE` chooses its file. Multiple declared local model IDs coexist so saved references remain available. A new Conversation uses the configured default without history. Existing Conversations retain their saved model, cwd, and configuration. Missing descriptors fail clearly without substitution or data loss.

No model picker or model-changing command is required. Credentials stay runtime-only and provider-scoped, outside the catalog and saved agent. Do not add PiModelRuntime, global Pi configuration, ambient cloud credential scans, OAuth, executable credential commands, or automatic endpoint/model discovery. Approved Architecture resolves the file location, illustrative example, and explicit `LLAMA_BASE_URL` / `LLAMA_API_KEY` mappings. [Program Design](03-program-design.md) specifies the bounded schema and exact Interfaces. S1 now implements the catalog and adds the example as recorded below. Conversation management remains later work.

## First test

Hypothesis for later verification: the five terminal operations can use one native store without losing history, changing saved execution configuration, or admitting input to a deleted Conversation.

Use only newly created test-owned data. Exercise create, list, open, rename, logical deletion with confirmation, restart selection, and continued context. Cancelled or rejected metadata actions must make no metadata change. This does not promise that independent native work stops. Declare at least two local model IDs and change the configured default. Make sure that only new Conversations use that default. A missing older descriptor must report an error without substitution or data loss. Preserve all 64 baseline cases and the existing strict check. Record a real outcome rather than counting this mockup as evidence.

This was the initial verification direction, not feature proof. S1 checkpoint evidence follows below. Conversation commands were not implemented at that checkpoint.

## Product packet

- [Product draft](01-product.md): Conversation behavior, five-operation proof, and explicit multi-model/default behavior.
- [Terminal mockup](mockups/terminal.html): static examples, not an executable terminal.
- [Native reuse evidence](native-reuse.md): installed 1.2.0 capabilities, limitations, and proposed logical deletion.
- [Approved Architecture](02-architecture.md): native metadata, scoped configuration, paused startup checks, staged switching, and fixed-composition deletion reasoning.
- [Program Design](03-program-design.md): exact Interfaces, separated lifetimes, authentic errors, truthful handover outcomes, schema, and proposed integration cases. Parent review PASS.
- [Slice plan](04-slices.md): three end-to-end slices with strict/default checks, feature proof, and review at each boundary. Parent review PASS. All three slice reviews now pass.
- [Verification](verification.md): retained red baseline, corrected 65-case task baseline, and independent saved-evidence review PASS.

## Slices

- [x] S1 implementation/offline checks and privacy correction: 75/75 plus strict PASS. Fresh independent review APPROVE and parent acceptance received.
- [x] S2: Parent ACCEPTED after fresh independent APPROVE, strict exit 0 and 111/111 default cases once. Earlier rejected output-drain candidates remain historical evidence.
- [x] S3: Fresh independent APPROVE with no findings and parent ACCEPTED under delegation. Independent strict exits 0 and default passes 142/142 once.

See [slice plan](04-slices.md). The parent passed Gate 4 and subsequently accepted S1 after fresh review. All three slices are accepted under delegation. Live requests, installs, and global/user configuration changes remain unauthorized.

## Review and evidence

Workspace creation completed at the requested baseline. The task uses the committed lock, not the dirty primary lock. The parent reviewed the complete Product packet and accepted Gate 1 without blocking findings. The reviewed manifest hash is `72ddc8f995aa26d4885b6c087f0b068db95f63f7a24982faaca295a6d0b125e7`. That reviewed draft is preserved by its original evidence. The parent later explicitly approved a narrow startup amendment and directed the switch commit-phase correction. Current Product/mockup text records those changes rather than silently treating them as the original snapshot. See [gate reviews](gate-reviews.md) for criteria and limits.

Ignored evidence is under `.test-output/conversations-models-product-2zjJ0Zto/`. `baseline.json` records workspace creation and initial preservation hashes. `audit-final.json` records the final static audit, document hashes, local links, and primary lock/index preservation. The audit checks that only these four planning files exist as additions and that no later-gate files or dependency installation exist.

The Product static audit is not browser rendering, an application test, or native safety proof. At that checkpoint no install, baseline rerun, runtime probe, model call, database open, staging, commit, or push ran. Its four-file audit describes that historical checkpoint, not the later Architecture additions.

## Gate 2 checkpoint

The Architecture draft keeps three Modules, one native Harness/SQLite owner, and one additive native metadata document. Following independent review, startup uses one paused Harness, native inspection, public Conversation agent resolution, and supplemental public AgentDoc availability checks. It validates selected and all recovering Conversations before dispatch, not before all native bookkeeping. Logical deletion still uses all-store inspection and actual native admission serialization, restricted to fixed built-ins/CodingTools. It is not universal native quiescence.

The chosen catalog defaults to cwd `.genu/models.json`, with optional `GENU_MODELS_FILE`. `CHAT_DATA_DIR` affects only saved state. Custom Completions descriptors coexist with an explicitly enabled, bounded native API-key provider subset. Exact historical model IDs remain operator-declared. LLAMA variables require explicit provider-scoped mapping. Credentials remain runtime-only. See the Architecture for the complete example and decisions.

One normal Bun 1.4.4 frozen install passed without changing manifest or lock. All 106 locked package versions match the task's own installation. Two untrusted postinstall scripts stayed blocked. No trust override or optional dependency was added.

The authorized strict check passed once, exit 0, supervised 1.968 seconds. The authorized default selection FAILED once, exit 1, supervised 24.603 seconds: 56 passed and 8 failed. All eight stop at the unchanged copied-bootstrap cwd assertion in `test/terminal.test.ts:558`, with `/var` versus `/private/var` aliases. Later assertions in those cases were not reached. No retry, assertion change, temporary-directory override, deadline extension, or forced cleanup occurred.

That red result remains retained. The parent separately authorized bounded diagnosis and a minimal fixture fix. Realpath and stat device/inode checks confirmed a temporary-path alias, not a wrong Host directory. Fixture creation now produces a canonical expected cwd without weakening equality or deadlines. The final strict check passes and the final suite passes 65/65: all 64 originals plus one real-bootstrap regression. The distinct-directory negative control still fails at the original equality. See [verification](verification.md).

Only `test/terminal.test.ts` changes in the task payload. Production, configuration, manifest, lock, README, and native behavior remain unchanged. There was no install during diagnosis, no live model/server call, no user-store access, and no staging, commit, push, or global environment change.

Ignored Gate 2 evidence is `.test-output/conversations-models-architecture-6IMsMzER/`. It contains command start/results, raw baseline output, the dependency graph audit, and the final static/preservation audit. The parent-owned primary branch, dirty lock bytes, and raw index bytes remain preservation requirements. Gate 2 was review pending at that checkpoint. The later approval below authorizes Gate 3 documentation only.

## Review correction and Product amendment

The independent Gate 2 review requested changes because the old Client was detached too early. The revised draft keeps it usable during isolated candidate acquisition/staging. Only a settled selection commit starts old detach/join. Pre-commit rejection preserves the source and selection. Post-commit cancellation cannot roll back selection, and critical cleanup failure requires truthful fatal Host teardown.

The parent also approved the narrow Gate 1 amendment: missing configuration must not overwrite model/cwd/agent, erase history, resubmit input, or start new model/tool work. Paused native open can still reconcile task state, finalize held outcomes, and retain an aborted partial. The missing-model message now states `Saved model unchanged; no replacement selected. Saved history retained.` No second raw AgentDoc resolver is selected.

Model/auth scope otherwise stays unchanged. The revised packet and fixture correction subsequently passed the parent and independent reviews recorded below. No feature runtime behavior is verified. Historical P6 failed `Missing successful native read.` Its cause remains unknown. The file-content and final-answer assertions were not reached. Do not claim that this feature resolves P6, the historical recovery stall, or manual terminal acceptance.

## Gate 2 approval and Gate 3 boundary

The parent approved revised Gate 2 as design under delegated authority. The reviewed combined fixture/document manifest is `48a6d792afeba342152a36c595b387c5fc0f54423a6bc1b44471309c6b997e8e`. Its Architecture hash is `153d925617ad5dd4bcd682df16057ddbf1a3ac2c7a12f43f5498a73c8c83cacd`. Approval-notice changes follow that snapshot.

The independent fixture/revised-Gate-2 review also returned PASS with no remaining MustFix. It reconstructed the original terminal test byte-for-byte after reversing only the fixture/import/regression changes. It checked the saved symlink red, prelaunch correction, and wrong-physical-directory red evidence. It reconfirmed task payload `425e966934a1804560f16ee63345316a3ec33660dbd281f82354fb982c37ed46` and the reviewed combined manifest. The reviewer ran no tests or installation and changed no files. The switch finding is closed at design level only.

Gate 3 compares two feasible Interfaces and selects the Client-bound surface. Global durable startup selection and each Client's current Conversation remain distinct. The parent reviewed Program Design and passed it under delegation after requiring two clarifications. Both are now recorded in Program Design and gate reviews:

1. The replacement retains the original borrowed Client-lifetime Context, separate from the command-wait Context and source private attachment scope. Application owns raw commit settlement and mandatory post-commit handover.
2. Only authentic internally created errors supply curated messages. Terminal keeps the source only after confirmed pre-commit rejection. Committed/uncertain handover requires truthful Host-owned stop, not source reuse or fake rollback.

Keep independent Clients, cancellation/error identity, borrowed streams, ordered cleanup, and the non-joining native observation drain. Join owned projector callbacks, not a native watch invocation that must finish those callbacks.

At the Gate 4 documentation checkpoint, the three-slice plan had self-review PASS and pending parent review. Its original handoff is `.test-output/conversations-models-slices-handoff/handoff.json`. That checkpoint changed no implementation or runtime files. The parent subsequently approved Gate 4 and authorized S1 only.

## S1 implementation and review boundary

S1 implements the external strict catalog through the actual Host and native Models. It supports multiple declared local Completions models, an explicit default, scoped credentials/URL mappings, and the three explicitly enabled native API-key factories. Configuration fails before state on invalid input. The loader is import-safe. The example and README explain required setup and exact legacy provider/model declarations without a compatibility alias.

Real Host/native Models/Application/SQLite tests prove default changes do not replace an existing saved agent. A fresh store uses the new default. Test-owned Completions requests retain old context and selected model identity. Missing saved-model startup dispatches no replacement and retains the idle saved data. A small Application compatibility change supplies an authentic, sanitized saved-model diagnostic. No Client, observation, admission, or recovery lifecycle is refactored in S1.

The interrupted worker already left a completed strict/70-case run. Recovery reused its implementation and evidence. A new focused red caught the remaining generic CLI diagnostic. The narrow correction and forged-native CLI control then passed. Final strict exit is 0. Final default exit is 0, 71/71: all 65 baseline cases and six catalog cases. Original assertions/deadlines and acceptance case bodies remain preserved. See [verification](verification.md).

Final payload is `924973fcc4dc7ecb150582670b5310982852f27a9965ac070916e74ee2dd010f`, using the prior payload recipe with `models.example.json` appended. Evidence and the review packet are `.test-output/conversations-models-s1-recovery-R0cvdgPH/`. No install, live model/server request, user configuration/store read, staging, commit, push, or recursive delegation occurred. Primary HEAD, dirty lock, and raw index remain unchanged.

That first S1 self-review missed two unprotected loader callers. Independent review requested a privacy correction, accepted by the parent. The 71-case result and `924973fc…` payload remain historical, not rewritten as a pass for privacy.

## S1 privacy correction and fresh-review boundary

The acceptance entrypoint now catches bootstrap failures before artifacts, requests, or test registration and reports only generic text with exit code 1. The real reopen fixture loads configuration inside its existing protected handler and reaches normal cleanup. Loader causes remain internal and unchanged. Production source, README/example, dependencies, pins, compiler policy, and runner helpers stay byte-identical to the reviewed S1 payload.

Four durable actual-entrypoint regressions cover malformed private JSON and invalid private URLs in acceptance and real reopen. They fail before the correction and pass afterward. They require child exit 1, no fetch/prerequisite/model request, no Store/evidence directory, and no private token/full URL in stdout/stderr. Existing 71 cases, acceptance prompts/assertions/budgets, and helper bodies remain preserved. Final strict exits 0 and default exits 0 with 75/75.

Corrected payload is `cd9513ec643198a686a39b82ee1c7b0b1c835f62a6f97bd105be624cbcf5d37f`, with the same 18-file recipe. Evidence is `.test-output/conversations-models-s1-privacy-hmbASp71/`. See [verification](verification.md) and [gate reviews](gate-reviews.md). Source is frozen for bounded re-review. The parent will dispatch a FRESH S1 reviewer using `ponytail-review`. No such review or S1 parent approval is claimed yet.

At that historical checkpoint S2/S3 were unauthorized. Fresh S1 review and parent acceptance now authorize S2 only. Root-only validation/reconciliation, Conversation CRUD, whole-store startup proof, P6, manual real-TTY, and full original Product acceptance remain incomplete until their own evidence. No live selection, install, Git mutation, user configuration/store access, global repair, or delegation occurred. Primary HEAD, dirty lock, and raw index remain unchanged.

## S2 Application/Host portion and integration boundary

`src/application.ts` now owns native session metadata, ownerless paginated listing, empty configured-default creation, durable startup selection, staged Client replacement, one raw-admission lane, and all-store startup validation/reconciliation. Client lifetimes remain separate from command waits. Close starts native shutdown before joins. `src/chat.ts` changes only Host shutdown composition. The S1 catalog prefix stays byte-identical.

The Application worker read and used `ponytail`, `karpathy-guidelines`, `simple-english`, and `show-me`. It spawned no agents. It wrote only its assigned Application/Host/test/fixture paths, these three status/review/verification documents, and ignored evidence. A temporary evidence-path pointer outside the evidence directory was removed.

Focused S2 Application proof passes 24/24. All Application cases pass 51/51, including the 27 originals. A later stronger pagination check passes with 520 owned rows and a fully filtered-empty middle page. Two original test helpers adapt to raw admission ownership and bound native transaction methods. Every original Application assertion and deadline stays identical.

The other worker's Terminal files remain frozen and unchanged by this worker. All six new Terminal cases pass in the single full run. However, two existing Terminal cases fail, and strict reports five Terminal typing errors. Full default result is 103 passed and two failed, exit 1. This is not S2 acceptance. See [verification](verification.md) for exact failures, source hashes, commands, and handoff. No full-suite retry followed. At that checkpoint, the parent needed to repair/integrate Terminal and obtain a fresh S2 review before S3. The accepted drain correction and fresh review below close that boundary.

## Accepted S2 and S3 final candidate

Fresh reviewer `genu-s2-drain-fresh-review` returned APPROVE with no findings, and the parent accepted S2 payload `54a7b5a4c491e0f29ec7fdf4ffccbaa77915720b570e8802ea923b97a9b92a51`. Fresh strict/default checks passed once, with 111/111 cases. The automatic report is the receipt. Native finished-based normal drain and six regression controls replace the rejected output-loss candidate. Historical failures remain retained. See [gate reviews](gate-reviews.md).

S3 now implements title-only rename and logical delete through the existing native session metadata and admission lane. All native records and history remain on disk. Final deletion checks current/startup/attached/opening state and both whole-store unfinished task and submission sets. The safety argument is limited to the fixed native built-ins/CodingTools composition and one healthy owner. It is not universal native quiescence.

The Application worker added 15 native cases and operator documentation. Its 66 Application cases pass. The Terminal worker added 16 cases and completed its owned commands. One obsolete negative fixture input changed from valid `/rename 1 Other` to malformed `/rename 1`. All its assertions, counts, and deadlines remain unchanged. Do not claim complete byte identity for that fixture.

After both writers froze code, one supervised combined strict check passed and one supervised default run passed 142/142. Source hashes matched before and after. Both commands used verified Bun 1.4.4 and existing flags. The 90-second outer limits and 15-second owned cleanup were unused. The later README edit records these actual counts only. Evidence is `.test-output/conversations-models-s3-application-9ZLw3YD0/`.

At that handoff, fresh final review and parent acceptance remained pending. Fresh reviewer `genu-s3-fresh-review` subsequently returned APPROVE with no findings, and the parent accepted all three slices and the feature/offline milestone under delegation. Its independent strict check passed once in 1.606 seconds and default passed 142/142 once in 31.134 seconds: 111 prior cases plus 15 Application and 16 Terminal cases. Frozen payload `0125303409e446b147a5020c4e53ad5f3b86b380327e23514e2f87feae6291f1` matched before and after. The 90-second outer and 15-second cleanup allowances were unused. The automatic review report is the receipt. No reviewer project changes occurred.

Final documentation updates do not change source, tests, configuration, examples, or lock bytes. One local commit and primary `main` fast-forward are AUTHORIZED, not yet claimed complete here. The ignored delivery receipt records the actual outcome. No publication is authorized. P6 causality, manual real-TTY, historical recovery-stall cause, and full original Product acceptance remain open.
