# Source evidence — genu terminal agent

Factual handoff, 2026-10-27. Gate 1 is approved; Gate 2 planning only. This is not an Architecture approval, implementation, or proof that genu works.

## Scope and provenance of this audit

- Reference `R`: `<reference-worktree>`, a neutral alias for the read-only behavior-reference checkout. The identifying local path is omitted.
- Installed dependency `D`: `R/node_modules/@earendil-works/pi-durable`; all dependency findings concern installed **1.2.0**, not latest upstream.
- Source baseline recorded in `00-status.md`: branch `feat/token-streaming`, commit `2c7e0f7f85b3fdd7e6ec1436bfef7dc9b6f5df2d` **plus uncommitted changes** to `README.md`, `chat-resume.mjs`, `chat-support.mjs`, and `chat.mjs` (+78/-25 at audit). The commit alone omits working streaming/thinking behavior.
- This handoff reuses the completed read-only audit and reads genu's approved Product/status/preview. Only this evidence file is written; no source/data copying, credential reads, installs, tests, apps, model calls, or database calls were performed for the audit/handoff.

Publication note: recorded approval and review hashes identify their historical snapshots before publication redactions, not the redacted documentation bytes. See [current status](00-status.md) for current approvals and validation limits.

## Approved Product constraints (not design proposals)

- Repository `genu`; one local user; no accounts/authentication, extra clients, conversation-management commands, or independently running background application. Work resumes when reopened.
- Preserve `npm run chat:resume:llama`, current terminal/default-conversation flow, live readable thinking and answer streaming, and ordinary terminal/coding-tool behavior.
- Start with fresh independent genu state; leave demo state untouched; no migration. Normal reopen displays only the last completed answer once, retaining prior context without whole-history/reasoning replay.
- **All six Product scenarios must pass (6/6):** default conversation; true thinking/answer streaming; absent-thinking behavior; normal last-answer-only reopen/follow-up; interrupted-work recovery; ordinary terminal/tool parity. None is verified in genu. See `01-product.md` for authoritative criteria.

## Actual module map and reuse evidence

All source references in this section are relative to `R`.

| Module / reference | Actual responsibility | Carryover versus tutorial scaffolding |
| --- | --- | --- |
| `chat-resume.mjs:13–47` | Selects llama/OpenAI/faux provider; builds registry; installs CodingTools; opens SQLite and Harness with env/report callbacks. | Existing provider/tool/storage composition; currently duplicated in fresh example. Not terminal input/rendering. |
| `chat-resume.mjs:49–70` | Inspects pending inputs, otherwise scans latest stored submission; falls back to newest conversation; creates ownerless conversation when absent; reconnects saved submission, resumes scheduler, waits/displays result. | Reusable startup/recovery policy. This is application selection logic, not a native “resume last chat” operation. No picker is present or required. |
| `chat-resume.mjs:73–86` | Trims input, handles `/quit`, starts watch before submit, generates request UUID, waits for settlement, closes resources. | Input/quit interpretation is terminal-facing; submit/watch/wait/cleanup ordering is reusable behavior. Close preserves unfinished work; it is not durable abort. |
| `chat-support.mjs:15–24,78–88,118–155` | Resolves data paths, creates directory/PID guard, caches NodeExecutionEnv by saved cwd, attaches terminal, checks saved provider compatibility, reports errors and cleans up. | Lifecycle/resource behavior is mixed with terminal setup/rendering; not a clean application module today. |
| `chat-support.mjs:34–73,90–114,130–142` | Prefix rendering, thinking/text extraction, tool-call display, committed-state watch, restart handling, final persisted-answer reconciliation. | Observation/reconciliation behavior is reusable; console/ANSI/prefix rendering is client-specific. Preserve privacy/replay/deduplication semantics. |
| `terminal-input.mjs:5–57` | Inquirer TTY prompts, readline piped input, SIGINT/SIGTERM handling and interrupt callback. | Existing terminal client plumbing; no reason to generalize into a transport framework. |
| `cli-colors.mjs:2–11` | Optional ANSI styles, TTY/NO_COLOR/FORCE_COLOR handling. | Terminal-only presentation. |
| `llama-provider.mjs:5–27` | Normalizes endpoint, configures Pi AI OpenAI-compatible provider and fixed local model settings. | Reusable concrete provider configuration, not application-user authentication. Alias `qwen3.5-0.8b-bf16`, context 16384, max tokens 2048, text-only/reasoning false are current example settings. |
| `lock.mjs:1–25` | Exclusive PID-file creation, stale PID probing/removal, release. | Local single-owner teaching guard; PID reuse/races prevent treating it as production/distributed locking. |
| `chat.mjs:13–67`; `chat-support.mjs:27–33,117` | Separate fresh-conversation tutorial and keyless scripted faux replies. | Duplicate teaching entry point and echo scripting are not necessary product concepts. Faux behavior can still inform offline verification; do not confuse it with real model evidence. |
| `test/chat.test.mjs`, `test/chat-tools.test.mjs`, `test/llama.test.mjs`, `test/cli-colors.test.mjs` | Existing restart/replay, terminal cleanup, four-tool behavior, mock HTTP/provider setup, and colors checks. | Useful reference tests, not automatically disposable scaffolding. Existing mock SSE test does not prove incremental readable-thinking display or resolve the real recovery stall. |

Tutorial narration, the README secret-phrase exercise, six-step teaching layout, duplicate fresh-chat commands, and publication placeholder are scaffolding (`README.md:3–12,69–77,120–131,170`), not requirements for genu.

## Installed Pi Durable 1.2.0: native capabilities and limits

References below are relative to `D`.

- **Session/Harness:** `dist/harness/harness.d.ts:11–15` exposes `Harness.open(storage, options, context)` over one Session; `dist/harness/types.d.ts:640` declares Harness extends Session. Existing demo uses inherited `commit` and `close` directly (`R/chat-resume.mjs:55`; `R/chat-support.mjs:145–155`). Do not invent a separate application persistence/session system to duplicate these facilities.
- **Identity:** `dist/types.d.ts:12–29` defines branded numeric `ConversationId` and reserved root ID. These are not provider UUID/session identities (`README.md:115`) or the demo's per-input UUID request IDs. Conversation records contain identity, fork ancestry, and task-owner edges (`dist/types.d.ts:264–276`).
- **Create/get/root:** `dist/harness/types.d.ts:416–422,647–653` exposes `createConversation(options, context)`, `conversation(id, context)` (possibly undefined), and `root(context, options?)` (returns reserved root, creating with agent/init if absent). Creation requires ownership; agent/init are optional. Create persists atomically (`dist/harness/harness.js:201–237`). The current demo selects/creates a conversation explicitly; it does not use `root`.
- **List/get records:** native storage exposes `conversation(id, context)` and cursor-paginated `scanConversations(query, limit, cursor, context)` (`dist/types.d.ts:872–874`); Tx also exposes lookup/scan/create (`:711–728`). Demo already calls `harness.commit(tx => tx.scanConversations(...), ctx)`. There is **no Harness.listConversations convenience method**. Filters are ownerConversationId, ownerTaskId, and order; scans are ID-ordered (`:573–580`). SQLite implements allocation/get/list (`dist/storage/sqlite/storage.js:123–150`). No duplicate ID/list/store layer is required.
- **Conversation/submission:** `dist/harness/types.d.ts:588–658` exposes agent configuration, submit, context/history, fork, abort, idle wait, watch, inspection, and submission reacquisition. `inspect` reports live tasks/unsettled submissions without running work; `submission(id, context)` reconnects to a receipt after reopening. Demo uses `submit` then `submission.wait`, and explicitly loads the final AssistantEntry (`R/chat-support.mjs:130–140`).
- **Watch:** `dist/harness/types.d.ts:634–638`; `dist/types.d.ts:784–793` expose `watch(context)` and handle `value`, `start(listener)`, `stop()`, `closed`. Watch attaches to current committed state, not replayed history; pending frames are bounded (100, then collapse to newest view), so persisted final reconciliation matters (`README.md:393–404`). Current renderer consumes entries and `docs["pi.live"].generation.message`, not a newly invented token-event protocol.
- **Recovery:** reopening recovers live tasks and changes surviving running tasks to pending with checkpoints (`dist/harness/scheduler.js:129–162`). `resume()` enables scheduling; submit/wait/other progress-seeking calls also enable it; read-only viewers do not (`dist/harness/types.d.ts:641–646`). Scheduling is session-wide, not limited to the terminal's selected conversation. Native recovery does not restart/supervise the host or automatically reconnect/display the chosen answer (`R/README.md:92,105,131`).
- **No application accounts:** `dist/types.d.ts:257–276` defines conversation ownership only as ownerless or task-owned. Inspected public declarations expose no application-user IDs, accounts, principals, tenants, authentication, or authorization. Provider credential configuration is unrelated. The approved single-local-user Product needs no user-management scaffolding.

## Runtime, dependency and safety facts

- `R/package.json:5–18`: JavaScript ESM, Node **>=24.0.0**, npm scripts; `.nvmrc` pins major 24. Direct dependencies: `@earendil-works/chord`, `@earendil-works/pi-ai`, `@earendil-works/pi-durable` **1.2.0**; `@inquirer/input` **5.1.7**. `package-lock.json` records dependency resolution. No toolchain migration is implied.
- `R/chat-resume.mjs:31–47` installs native read/write/edit/bash CodingTools and Node SQLite; `R/chat-support.mjs:78–80` supplies NodeExecutionEnv for saved cwd. Tools run with host-user permissions, without sandbox/approval UI; tool arguments/transcripts/state can contain private content (`R/README.md:146–150`).
- Data paths, provider availability, saved cwd/model, lock ownership, Harness lifetime, watch disposal, terminal signals, and execution-env cleanup are coupled today. Keep those constraints visible when evaluating extraction; merely moving files does not resolve them.

## Licensing / attribution evidence (not inferred permission)

- **Demo source:** `R/README.md:3,23` and `R/package.json:3` attribute Alejandro AO's tutorial and `https://github.com/alejandro-ao/pi-durable-demo`. Audit found no tracked LICENSE/NOTICE/COPYING file and no demo manifest license field. `private: true` prevents npm publication; it is not reuse permission. Demo-source permission remains unverified; dependency licenses do not establish it.
- **Dependencies:** direct dependencies are MIT-marked (`R/package-lock.json:389–441,531–535`; installed Chord/Pi AI manifests). `D/package.json:3,135–136` confirms installed 1.2.0, Earendil Works, MIT; no packaged LICENSE/NOTICE file was found in D. Metadata is evidence of declaration, not a newly supplied license text.
- `R/node_modules/@inquirer/input/LICENSE` contains the MIT text, copyright 2025 Simon Boudrias, explicitly requiring retention of its copyright/permission notice in copies or substantial portions. Preserve provenance and clarify demo-source reuse rights before extraction; no legal conclusion or permission grant is inferred here.

## Candidate seam, unresolved blocker, and evidence limits

- **Proposal for Gate 2 evaluation, not approved design:** keep terminal input/rendering client-specific; put default-conversation selection, submit/watch/wait/reconciliation and resource/recovery lifecycle behind the smallest shared application seam over native Pi handles. Its leverage would be hiding ordering/resource complexity, not renaming Harness methods. Future clients motivate reuse, not HTTP/services/plugins, a second store, or speculative interfaces.
- **Reported baseline success:** real llama.cpp runs demonstrated live thinking/answer streaming and last-answer-only completed-work reopen. Current source filters redacted/opaque thinking and suppresses reasoning during saved-answer replay (`R/chat-support.mjs:54–58,90–114,130–142`). Those runs were supplied baseline evidence, not rerun here and not proof of genu's six checks.
- **MUST-resolve v1 acceptance blocker:** a reference interruption-recovery attempt stalled at **150 seconds**; cause remains unknown. Do not attribute it to rendering, Pi, or the model server without diagnosis. Moving/extracting code is not evidence of a fix. Genu must recover interrupted work without resubmission and finish within the agreed bounded verification; timeout fails. Concrete fixtures/budget await Program Design.
- Interrupted model requests may regenerate, not continue the old token stream; graceful close is not durable abort, and external tool effects need replay-policy/idempotency care (`R/README.md:90–92,148`). No new experiments or implementation are authorized by this evidence artifact.
