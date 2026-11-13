# Native reuse: Conversations and models

## Evidence boundary

This note records source discovery, not runtime proof. The task starts from commit `1730885cbf0efd655ea4b53ff0e9af8b4d02f117`. The installed Chord, Pi AI, and pi-durable packages inspected in the primary checkout each report version 1.2.0. At the Gate 1 discovery checkpoint, the new worktree had no dependency installation or copied dependency directory. The later authorized Gate 2 frozen install uses its own local dependencies. Its outcomes are recorded in [Architecture](02-architecture.md).

Paths beginning with `D/` mean `node_modules/@earendil-works/pi-durable/dist/`. Paths beginning with `A/` mean `node_modules/@earendil-works/pi-ai/dist/`. These are repository-relative dependency paths, not tracked source. Installed declarations and implementations agree on the capabilities below. Public exports are in `D/index.js:1–19` and `D/index.d.ts:1–23`.

## Implemented native capabilities

| Capability | Implemented behavior | Evidence |
| --- | --- | --- |
| Create | `Harness.createConversation()` takes explicit ownership, optional agent changes, and an initializer. Creation is atomic. | `D/harness/harness.js:210–236`; `D/harness/types.d.ts:413–422` |
| List | `Tx.scanConversations()` and Storage scans provide paginated ID order and ownership filters. Harness has no dedicated list method. | `D/types.d.ts:575–580,711–732,872–874`; `D/storage/sqlite/storage.js:134–152` |
| Open | `Harness.conversation(id)` returns an existing handle or `undefined`. It does not choose the terminal's current Conversation. | `D/harness/harness.js:204–209` |
| Read | `entries()` reads fork-aware history. `context({at})` reads active model context at a visible entry. Watches expose committed structural state. | `D/harness/harness.js:51–65`; `D/harness/types.d.ts:588–638` |
| Configure | Saved agent changes use the native agent document. Unspecified fields remain unchanged. | `D/harness/agent.js:53–56,91–125` |
| Fork | A fork inherits parent history through one visible entry and copies documents under their declared fork policy. | `D/session/forks.js:3–48`; `D/session/transaction.js:107–147` |

The reserved root ID is 1. Ordinary IDs come from a namespace shared with documents, entries, tasks, and submissions. New Conversation IDs are not list positions or consecutive conversation counters. Existing-root retrieval returns before applying creation `agent` or `init`. See `D/types.js:2`, `D/harness/harness.js:220–236`, and `D/storage/sqlite/migrations.js:1–18`.

## Missing native management operations

Conversation records contain ID, optional history ancestry, and optional task ownership. They have no title, archive flag, deletion flag, or selected marker. See `D/types.d.ts:264–276`.

There is no native Conversation rename, archive, or delete operation. The complete `StorageWrite` union has record creation/update and document operations, but no Conversation removal. SQLite only inserts Conversation records and rejects an already claimed immutable ID. See `D/types.d.ts:646–676` and `D/storage/sqlite/storage.js:457–481,573–606`.

`retireDoc()` retires one document incarnation. It does not delete its Conversation, entries, tasks, or receipts. `Conversation.reset()` appends a context-reset entry without removing saved history. See `D/types.d.ts:767–781` and `D/harness/harness.js:42–48`.

Root does not have a special native deletion rule. No Conversation has a native deletion operation. Direct SQL removal bypasses these contracts and can break parent history, task ownership, and saved receipt references. This feature excludes it.

## Saved configuration and dependencies

An ordinary ownerless Conversation starts with an empty saved agent. A task-owned Conversation copies the saved agent from its owner task's Conversation. A fork retains the agent as of its fork entry. Its provider identity starts fresh. See `D/harness/agent.js:22–31,129–142`, `D/harness/harness.js:238–250`, and `D/harness/provider.js:3–11`.

The parent selected the configured default provider/model for new ownerless Conversations, without history. Native creation does not supply that configuration automatically. Existing saved model, cwd, and other configuration must not be overwritten during selection.

History ancestry and task ownership are separate edges. Fork history still depends on parent entries. Task-owned Conversations participate in ownership traversal. Parent tasks hold their outcome until ordinary owned work drains. Background tasks are excluded from ordinary abort and idle scopes. See `D/session/forks.js:3–12`, `D/storage/sqlite/storage.js:210–241`, and `D/harness/scheduler.js:22–42,225–265`.

Waiting tasks retain dependencies by task ID. `allSettled` waits can cross ownership boundaries. `failFast` requires owned tasks, and waits cannot form a cycle. New owned work requires a live owner that is not completing or abort-marked. See `D/harness/scheduler.js:1369–1400` and `D/session/transaction.js:610–637`.

## Proposed application behavior, not native functionality

The parent accepts logical deletion for this CRUD-like request. It means a saved application marker that removes a Conversation from normal use. Its application title and native history remain saved. No erasure is promised. The command, confirmation, result, and documentation must use that meaning explicitly.

Native documents can hold application metadata inside the existing store. `defineDoc()`, `tx.doc()`, and session-scoped documents are public capabilities. A session-scoped document for titles, logical-deletion markers, and startup selection is a small candidate, not an approved Architecture. No extra transcript store or framework is needed. See `D/index.js:1` and `D/types.d.ts:41–49,759–765`.

The proposed first version refuses deletion of current or attached Conversations. It also refuses deletion while any task or submission in the store remains unfinished. Architecture must establish coverage and coordinate the check with new admissions. A display's `pending` flag alone cannot establish store-wide safety.

`Harness.inspect()` returns live tasks and queued/placed submissions. `Tx` exposes task scans, but not a general submission scan. A separate inspection followed by a marker write is not, by itself, proof against an intervening admission. Do not invent an atomic guarantee. See `D/harness/harness.js:159–166`, `D/harness/types.d.ts:541–570`, and `D/types.d.ts:711–783`.

Logical deletion must block new opens, renames, and submissions through genu. It does not make native records inaccessible to direct database inspection. No restore UI, archive browser, physical cleanup, or cancellation cascade is included.

## Current genu integration risks

`src/application.ts:29–33` exposes default ID, attach, and close. `attach(id)` already accepts an explicit native ID, but the application creates and validates only root at `:72–95`. The terminal always attaches to that default at `src/terminal.ts:174`.

The first attachment enables native progress once. Native scheduler opening loads unfinished tasks across the store, and resume is not scoped to the selected Conversation. Genu currently reconciles startup submissions only for its default Conversation and filters recovery reports to that ID. See `src/application.ts:129–150,205–207,337–351` and `D/harness/scheduler.js:129–162`.

Architecture must account for configuration and recovery of every Conversation whose work can resume. Selecting one Conversation does not prevent another from running. A hidden root also cannot remain the forced user-facing startup choice. No per-Conversation pause capability is established by this discovery.

Terminal completion IDs, segments, readiness, and close callbacks currently belong to one attachment. A switch must preserve joined detach and prevent stale output or close callbacks from affecting the new attachment. See `src/terminal.ts:62–70,118–180` and `src/application.ts:185–203`.

The existing tests exercise several Clients on the same root, busy policies, joined detach, persistence, and recovery. They do not establish Conversation CRUD. See `test/application.test.ts:98–154,277–315` and `test/terminal.test.ts:55–74`. Preserve all 64 baseline cases, not only these examples.

## Pi coding-agent sessions are not durable Conversations

The inspected global coding-agent is version 1.5.2. Its behavior is not evidence of a 1.2.0 durable capability. Its `SessionManager` stores JSONL entry trees and active leaves. Pi's picker deletes session files. Its SDK creates a separate Agent execution owner. An in-memory manager still adds a different history model.

Evidence is the installed coding-agent's `docs/sdk.md:26–60`, `docs/session-format.md:3–20`, `dist/core/session-manager.js:633–717`, and `dist/core/sdk.js:252–276`. These are read-only package sources, not user session data. No user session or authentication file was opened.

Durable's own JSONL backend stores durable commit markers and sidecars. It is not the coding-agent session format. Switching storage backends does not supply a native Conversation deletion API. See `D/storage/jsonl/storage.js:4–25,38–95`.

Reuse the simple command ideas only. Do not add the coding-agent dependency, AgentSession, another execution owner, or a session-file store.

## Models: source facts and selected Product

The current host names provider `llama`, model `qwen3.5-0.8b-bf16`, and Completions in `src/chat.ts:32–43,53–55`. A model ID is not a provider ID. The current string does not establish the server's actual model identity.

Pi AI exposes public catalog and provider capabilities, including `Models.getProviders()`, `getModels()`, `getAvailable()`, `setProvider()`, and `createProvider()`. Catalog access is not proof that an endpoint supports a model or API. The built-in OpenAI provider uses Responses, not the current custom Completions API. See `A/models.d.ts:130–163,201,211–252` and `A/providers/openai.js:1–27`.

`getModel()` reads synchronous provider catalogs. `createProvider()` accepts declared model descriptors. `getAvailable()` checks authentication availability, not endpoint compatibility. Refresh is provider-specific, not a universal `/models` reader. Evidence: `A/models.d.ts:135–252` and the reviewer's pinned-source citation `A/models.js:67–117`. No catalog or authentication API ran here.

The parent chose an application-owned descriptor catalog and an explicit default provider/model pair, backed by existing Pi AI Models. Multiple declared local model IDs coexist so old saved references remain available. A new Conversation uses the configured default without history. An existing Conversation retains its model, cwd, and configuration. A missing descriptor produces a clear error without fallback or data loss.

The optional `GENU_MODELS_FILE` selects the application-owned JSON file. Its default path, example, minimum complete configuration, and existing `LLAMA_BASE_URL` / `LLAMA_API_KEY` behavior belong to Gate 2. The exact native-descriptor/default-pair schema belongs to Gate 2 and Gate 3. Do not invent it at Product.

Runtime authentication stays provider-scoped and outside both the file and saved agent. Built-in provider factories are candidates only when explicitly enabled and compatible with that rule. Registration is not permission to scan ambient cloud credentials. No PiModelRuntime, global Pi configuration, OAuth, executable credential commands, import commands, model inference, automatic first-model selection, or Qwen compatibility branch is included.

The parent compared three bounded routes. One `LLAMA_MODEL` value cannot keep several historical model references available. An explicit descriptor catalog meets that need and is selected. Lazy service discovery does not reconstruct the required model metadata without guessing. No broad provider framework or coding-session manager is selected.

## Review result and limits

Source discovery establishes native reuse and the physical-deletion limitation. It does not establish a working marker, safety check, switch, startup selector, or model configuration surface. Those are proposed behaviors for later gates.

No dependency install, test, database open, model request, server probe, or application start occurred during the discovery checkpoint. The later Gate 2 baseline is separate: frozen install and strict checking passed, while the one default selection recorded 56 passes and eight cwd-alias failures. No feature implementation or live model request ran. Historical 64/64 offline results and the seven-pass/one-P6-failure live result remain historical. Manual real-TTY and full original Product acceptance remain incomplete.

## Gate 2 factual review inputs

The parent independently checked the fixed-composition deletion predicate. Public Harness inspection covers every committed live task and all queued/placed submissions on the native mutation line. Both sets must be empty. Actual native admission promises must remain serialized even after a Client-facing cancellation or uncertain result.

This is not universal native quiescence. Arbitrary custom task handlers can remain awaiting after a terminal commit and later use a retained bound Conversation. The proposed predicate is restricted to the fixed production built-ins/CodingTools composition, one healthy owner, and no escaped native handles or registry mutation. See the Architecture's source citations and composition restriction. No new pause or scheduler is selected.

The parent also checked public `createModels({credentials, authContext})`, native `InMemoryCredentialStore`, and the no-option OpenAI, Anthropic, and OpenRouter factories. A bounded explicitly enabled API-key subset can use those factories without global Pi configuration. The scoped context exposes only their permitted API-key variables and returns false for file checks. Custom credential mappings stay provider-specific, outside that shared allowlist. No OAuth or ambient credential route is selected.

These source facts support Gate 2 feasibility, not feature runtime correctness. The separately authorized fixture diagnosis corrects the baseline to 65/65 without changing production. See [verification](verification.md).

The parent approved a narrow Product amendment and chose one paused Harness instead of a second raw AgentDoc resolver. Paused opening can update task bookkeeping and retain an aborted partial without dispatching new model/tool work. Use public `Conversation.agent()` and `Harness.snapshot(AgentDoc)` for availability checks. Agent resolution alone can omit missing explicit extension/tool selections, so supplemental saved-reference checks remain required. Sources: `D/harness/scheduler.js:129–156`, `D/harness/live.js:123–158`, `D/harness/generation.js:265–274`, and `D/harness/agent.js:159–200`.

The independent switch review also requires a usable old Client during candidate staging, rollback of only the uncommitted candidate, and honest committed/uncertain selection outcomes. See [Architecture](02-architecture.md) and [gate reviews](gate-reviews.md). The parent subsequently approved revised Gate 2 as design, and independent fixture/revised-Gate-2 review passed. See [gate reviews](gate-reviews.md) for scope, hashes, and limits. Only Gate 3 documentation is authorized next. Feature implementation remains unauthorized.
