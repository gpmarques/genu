# Program design: Genu terminal experience

Gate 3 draft for the approved [product](01-product.md) and [architecture](02-architecture.md). One installed model catalog serves every workspace. Each workspace has its own chat store and at most one live Host. This draft does not authorize implementation or installation.

## Shell interface

```text
genu
genu --help
genu chats [--all] [text]
genu chats [--all] -- <text>
genu --resume [text]
genu --resume -- <text>
```

`genu` resumes the selected chat in the physical shell folder, or starts the first chat there. `genu --resume` opens a picker, a list that lets the user choose a saved chat. It starts in the current workspace. Tab toggles all installed workspaces. Use Up or Down to move, Enter to choose, and Escape or Ctrl+C to cancel. There is no installed `open` command, direct ID argument, or `--workspace` flag. In-chat `/open <id>` stays local to the active chat store.

`genu chats` lists the shell workspace without opening a chat. Add `--all` to include every installed workspace. For `chats` or `--resume`, pass one quoted argument to search. Use `--` before text that starts with `-`. Reject missing operands, extra arguments, blank search text, and search text with control or direction characters. Match the supplied text without trimming it. Command and flag names are case-sensitive. Use a small parser over `argv`. Do not add a separate search verb or a shell prompt mode.

| Condition | Status | Output or next step |
| --- | ---: | --- |
| Help | 0 | Show usage and one line per command. For `--resume`, show the picker keys and say that optional text searches saved messages. End with `For model setup, read “Connect a model” in <installed README path>.` and `Send messages inside a chat.` |
| List or search returns rows | 0 | Print `Workspace: <physical path>` for each group, then `ID` and `Title` for each chat. If a message matches, print one indented `Prompt:` or `Reply:` excerpt. Use `genu --resume` to choose a chat. Use an ID only for local in-chat `/open`. |
| Picker has no visible rows | Stays open | `No matching chats. Change the filter, press Tab to switch scope, or press Esc to cancel.` To change an initial saved search, cancel and rerun `genu --resume` with different text or no text. Enter does nothing. |
| Picker canceled | 0 | `No chat opened.` Do not load a catalog, claim a store, or start the Host. |
| Picker lacks terminal input or output | 1 | `genu --resume needs an interactive terminal. Run genu chats to list saved chats without one.` |
| No chats | 0 | `No saved chats in this workspace. Run genu to start one, or genu chats --all to list every workspace.` With `--all`: `No saved chats. Run genu in a workspace to start one.` |
| No search match | 0 | `No matching chats in this workspace. Try genu chats --all with the same text.` With `--all`: `No matching chats. Try different text or run genu chats --all.` |
| Bad grammar | 2 | `Invalid command. Run genu --help.` |
| Bun missing or wrong version | 1 | `Genu requires Bun 1.4.4 on PATH. Install that version, then try again.` |
| Installed files unavailable | 1 | `Genu could not find its installed files. Repeat the install steps in the Genu README.` |
| Model setup missing or invalid | 1 | `Genu did not open a chat. Model setup is missing or invalid. Run genu --help for model setup.` If the saved model is not declared: `The saved model is not configured. Keep its provider and model IDs. Run genu --help for model setup.` |
| Target already has a Host | 1 | `This workspace has a chat open in another terminal. Use that window, or type /quit there and try again.` |
| Chosen store or visible chat no longer exists | 1 | `That saved chat is no longer available. Run genu --resume to choose again.` Do not create a chat, switch to another ID, or distinguish hidden IDs. |
| Chosen workspace missing or different | 1 | `Genu cannot open the saved workspace folder. Restore it, or run genu --resume to choose another chat.` Do not follow a path that now points elsewhere. |
| Unexpected saved chat or work folder | 1 | `This store contains a chat or unfinished work with a different or unknown workspace folder. Genu did not run it. See Saved work in the Genu README.` |
| Unsafe managed store path | 1 | `Genu cannot use this workspace store path. Keep the files unchanged and see Saved work in the Genu README.` |
| Unsupported history layout or data | 1 | `Genu does not recognize a chat store layout or saved record. Use the Genu version that saved it. No chats were changed.` |
| History temporarily busy | 1 | `Genu could not read saved chats right now. Try again.` |
| Other history I/O failure | 1 | `Genu could not read saved chats. Make sure that the store is accessible, then try again.` |
| Other chat failure | 1 | `Genu could not finish the chat session. Run genu --help. No input was automatically resubmitted.` |
| Clean chat shutdown | 0 | Keep `/quit`, EOF, and the current signal behavior. |

Send errors to stderr and successful output to stdout. Do not print raw errors, stack traces, provider requests, or credentials. Preserve source diagnostics. Keep `/new`, `/list`, `/open`, `/rename`, `/delete`, and `/quit` local to the attached store. Add argument-free `/help` and an installed startup hint. In installed mode, show the saved folder and provider/model before the prompt on each attachment. Show the shell folder separately when it differs. Do not change streaming or slash-command confirmation behavior.

## Files and interfaces

| File | Change |
| --- | --- |
| `bin/genu` (new) | POSIX launcher. Keep cwd and `exec` Bun with `--config=/dev/null --no-env-file --no-install`, the installed `src/cli.ts`, and the arguments. Do not load the workspace's Bun startup configuration. |
| `src/cli.ts` (new) | Parse installed arguments, select or enumerate managed paths, and render list output. Route `--resume` through the reader and picker before importing the Host. |
| `src/picker.ts` (new) | Own terminal input, display, and cleanup for the picker. Choose from supplied rows and return the exact folder and ID, or cancel. |
| `src/chat.ts` | Reuse Host startup and cleanup. Add installed catalog and workspace inputs. Own the installed store claim. Preserve the source entry. |
| `src/conversations.ts` (new) | Share visibility, folder identity, saved reply text, and safe single-line fields. It opens no store. |
| `src/history.ts` (new) | Own the one query-only reader, pinned layout checks, and bounded matching. Return one workspace's group or a classified failure. |
| `src/application.ts` | Resolve an installed startup target while paused. Guard saved folders and include location on installed attachment views. Keep the existing selection commit and Client lifecycle. |
| `src/terminal.ts` | Add local help and show the installed attachment location. |
| `test/host.test.ts`, `test/application.test.ts`, `test/terminal.test.ts` | Extend existing subprocess, native storage, and Terminal tests. Use a real pseudo-terminal for picker keys and stream handoff. |
| `README.md` | Document install, one model setup, concurrent workspaces, picking chats, and recovery. Keep the source path and test evidence separate. |

Without the installed router, the source entry would need the installed path rules. Without the reader, browsing would open the live Harness. Without shared projection rules, browsing could disagree with the Terminal about visible chats or reply text. Keep raw input and cleanup in the picker rather than mixing them with startup routing. Keep path discovery beside routing and the ownership claim inside the Host. Do not add a terminal UI dependency, generic UI framework, scheduler, or unused tool interface.

```ts
type Command = { kind: 'help' } | { kind: 'chat' }
  | { kind: 'chats'; all: boolean; text?: string } | { kind: 'resume'; text?: string };
type StoreRef = { key: string; file: string };
type Workspace = { folder: string; store: StoreRef };
type ChatRow = { id: ConversationId; title: string;
  match?: { kind: 'prompt' | 'reply'; excerpt: string } };
type WorkspaceHistory = { folder: string; rows: readonly ChatRow[] };
type ResumeChoice = { folder: string; id: ConversationId };
type InstalledSelection = { folder: string; id?: ConversationId };
type ChatLocation = { cwd: string; model: { provider: string; modelId: string } };

function parseCommand(argv: readonly string[]): Command;
function workspaceKey(physicalFolder: string): string;
function readHistory(store: StoreRef, text?: string): WorkspaceHistory | undefined;
function pickChat(load: (scope: 'local' | 'all') => readonly WorkspaceHistory[],
  streams: Pick<typeof process, 'stdin' | 'stdout'>, seed?: string): Promise<ResumeChoice | undefined>;
function runHost(installed?: { workspace: Workspace; id?: ConversationId }): Promise<number>;
function claimStore(file: string): () => void;
```

Extend `ApplicationOptions` with optional `installed: InstalledSelection` and `View` with optional `location: ChatLocation`. Give the Terminal the installed shell folder for display. Keep `Application.attach` a viewer operation. Keep `loadHostModels` callable with its current two arguments and add an optional default catalog path. The reader returns no group for a missing store or a store with no results. A read or validation failure is not an empty result. If there is search text, an empty result uses the no-match message.

## Paths and selection

Install a local copy under `$HOME/.local/share/genu`. Put `bin/genu` at `$HOME/.local/bin/genu` and add that directory to `PATH`. Run `bun install --frozen-lockfile` in the local copy once with Bun 1.4.4. The README can use a supplied Genu source tree. It must not assume publication. Launch never downloads dependencies. Shell help points to the installed README without opening it.

Use `$HOME/.config/genu/models.json` as the installed catalog. Copy the example only if no catalog exists. Keep explicit `GENU_MODELS_FILE`, provider credentials, and `GENU_CODEMODE=1`. Resolve a relative catalog override from the shell folder, even if the target workspace differs. Installed mode never loads a project `.env` and ignores `CHAT_DATA_DIR`. The source command keeps its current `.env` rules, checkout state default, `CHAT_DATA_DIR` override, catalog lookup, and Codemode behavior. Do not discover, adopt, or move old source data. Do not point a legacy writer at a managed workspace store.

Use `$HOME/.local/state/genu/workspaces/<key>/state.sqlite`. The key is the full lowercase hex SHA-256 of the UTF-8 physical absolute folder path. Resolve symlinks and require a directory before deriving the key for chat or local browse. Compare paths exactly. Do not fold case, infer a Git root, or group by basename. A move to a new path gets a different key. Do not discover the moved folder or reassign its old chats.

The installed state root is separate from the shell workspace. Reject links for a managed key directory, database, and owner file. Reject a database or owner file with multiple hard links. Require the files to be ordinary local files and the key path to be a directory. Anchor on the physical user state root and never follow a child alias to a different key or an external store. A party that alters files behind a running Host is not a supported writer.

Each store keeps the same `genu.conversations` v1 document: `selectedId` and `items`. Bare launch uses that selection. A fresh store creates root ID 1 with the target workspace and configured default model. A picker choice must still name a visible chat in an existing store. Do not fall back, create an empty root, or substitute a saved model after a failed choice. Commit a changed `selectedId` before attaching the Terminal. Keep the existing `/new` and `/open` switch commit. `/new` uses the target workspace, not the shell folder. All in-chat opens validate the saved location before activation. There is no extra selection document or migration.

## Read call flow

Help returns before model, workspace, or state access. Local browse derives exactly one store. All-workspace browse enumerates immediate managed key directories under the installed root. Accept only names with 64 lowercase hex digits. A missing root, or a key directory with no database yet, contributes nothing. A valid key with an unsafe path type fails instead. Never scan source paths or resolve the shell folder for `chats --all`. A managed read failure ends the command. Emit no partial list or false no-match message. For an all-workspace failure, add `To search one workspace, run genu chats there.`

For each store, use Bun SQLite with `readwrite: true` and `create: false`. Keep normal locking, set `query_only=ON` immediately, and use one deferred read transaction with a short busy timeout. Close it before opening the next store or rendering results. The reader takes no ownership claim and opens no native Session, Harness, or catalog. SQLite can maintain `-wal` and `-shm` or copy already committed data into the main file. The guarantee concerns saved records, not file bytes. Do not request a checkpoint, change journal mode, use `immutable`, or skip locking.

Check `durable_schema(singleton, version)` for `(1, 1)` from pi-durable 1.2.0. Do not use `user_version`. Require the actual strict tables and columns the fixed queries use, not views. Read `conversations`, `documents`, and `document_revisions`. For text search only, also read `submissions` and `entries`. Bind parameters and reject an unsupported version, table shape, or required record. Never migrate from the reader.

Read current, unretired singleton documents. `documents.kind` is a JSON-encoded string, `family` is `0`, and `key_value` is a JSON-encoded empty string. `genu.conversations` is session-scoped with `owner_id=0`. `pi.agent` is conversation-scoped with the conversation ID as `owner_id`. Read the newest version-1 `base` and apply later version-1 `delta` revisions in sequence with existing Chord `apply`. An absent metadata document supplies the existing defaults. A present invalid document fails. Read only the location fields needed from the agent document.

Filter ownerless, nondeleted chats. Use their saved `cwd` as the group path, not a new filesystem lookup. Require the saved path to be normalized and absolute, and to hash to the store key. All visible rows in one store must agree. A missing folder on disk is still discoverable. A missing saved path or a wrong key is unsupported data. Sort groups by exact path in ascending order. Sort rows by descending native ID within each group. Do not compare local IDs across workspaces. For `chats`, show the complete workspace path and escape controls. The picker displays folder and title, and carries the exact folder and ID internally. Display text is never parsed back into a choice.

Search titles, folders, and saved eligible messages by literal Unicode case-insensitive substring. Escape regex syntax before using `iu` so match offsets refer to the original text. Do not normalize accents or support wildcards. A receipt records an admitted input or passive write. For input only, follow `entry` if present to that chat's `pi.user`. This includes placed and unanswered prompts with an entry, not queued input with none. For `done` input, follow `answer` to the same chat's `pi.assistant` with native task attribution. Join only assistant `text` parts, as in the existing final reply projection. Do not read active context in place of the receipt links. Handoff and compaction can hide messages from that context. Exclude hidden thinking, live partials, raw tool records, and passive writes. An ownerless fork exposes only its own receipts, not inherited receipts.

Take one excerpt from the newest matching receipt by ID. Try the reply first within a receipt and include the excerpt even if its title or folder also matched. Limit it to 160 code points around the match and mark cut edges. Collapse excerpt whitespace and escape controls, format characters, and line separators in all new output fields. A title defaults to `Untitled`. Bound titles and model labels to 240 code points. Do not truncate workspace paths in `chats` or print input as a command to run. A saved final reply does not prove the terminal printed it before exit.

## Picker call flow

`--resume` → terminal check → query-only reader → picker → terminal cleanup → Host only on selection. Require terminal input and output before reading state. The picker never loads a model catalog, claims ownership, or opens a Harness. Keep it separate from chat Terminal input.

Load the local rows first. On the first Tab to all workspaces, load the other managed stores through the same reader. Close each snapshot before showing rows. Cache the rows for that picker run, including empty results. Tab reuses the cached scope on later switches. The picker does not live-refresh saved chats.

Pass optional initial text to the reader for each scope. It uses the same literal title, folder, and receipt-linked message search as `chats`. Show the seed separately from the editable filter and show any matching excerpt with its row. As the user types or presses Backspace, match the loaded rows by title or folder only. Keep the same literal case rules. Typing does not open SQLite or search receipts again. Tab changes scope without changing the filter. Keep focus on the same chat if it remains visible, otherwise choose the first visible row. With no visible row, Enter does nothing.

Use built-in `node:readline` keypress decoding and raw terminal input on Bun. Render a bounded list with the highlighted title and folder, filter, scope, and key hints. Escape saved text and typed text before display. Do not use an alternate screen or add a generic terminal UI. Keep only picker-owned handlers, for example by isolating keypress decoding from the borrowed input stream. Save the prior terminal mode. Accept one outcome and stop handling keys. On selection, cancellation, EOF, signal, or failure, detach picker handlers and restore the prior mode in `finally`. Release the streams before routing a choice. Do not pass buffered picker keys to chat. Unreadable data follows the history error path after cleanup. Escape and Ctrl+C return no choice and do not fall through to bare launch.

## Chat call flow

```mermaid
sequenceDiagram
    participant Shell
    participant Host
    participant Lock
    participant Application
    participant Harness
    participant Terminal
    Shell->>Host: Launch
    Host->>Lock: Claim
    Host->>Application: Open
    Application->>Harness: Inspect
    Application->>Application: Validate
    Application->>Harness: Select
    Host->>Terminal: Attach
    Terminal->>Application: Activate
    Application->>Harness: Resume
    Terminal->>Host: Stop
    Host->>Application: Close
    Application->>Harness: Join
    Host->>Lock: Release
```

1. Resolve the bare launch folder or the chosen folder after picker cleanup. A picker path must still resolve to the exact saved physical path. Derive its managed store and validate model setup before creating state. Return unavailable if a picked store is absent. Only bare launch can create its key directory. Validate path types before SQLite opens either file.
2. Hold `BEGIN IMMEDIATE` on `<canonical-state-path>.owner.sqlite` with zero busy timeout. Map SQLite busy or locked to the workspace-owner message. Other errors fail closed. Do not store chat records in the lock file or unlink it. Different workspaces take different claims. The reader takes none. Leave the source ownership behavior unchanged.
3. Under the claim, revalidate the chosen physical folder and the managed key, path, and database presence. Use `openNodeSqliteStorage` and `openApplication` for that store only. While dispatch is paused, recheck the chosen ID's visibility and saved folder. Native open can update task bookkeeping while paused. Inspect live tasks and queued or placed submissions. Compare each work conversation's own saved folder, including owned children, with the target. Refuse a stale choice or unknown or foreign work before creation, selection changes, attachment, or progress. Do not redirect the work or substitute the shell folder. Keep saved model, extension, and tool validation.
4. Commit a changed picker selection before attaching the Terminal. Let first activation resume this store's scheduler. It can resume unfinished work in this workspace beyond the selected chat. Atlas work is absent from Cedar's store, so Cedar cannot dispatch it or wait for it. Never resubmit an interrupted input. Recovery is not a filesystem sandbox or an exactly-once tool guarantee.
5. On clean exit or failure, keep the existing cancel and join order. Close the Harness, storage, execution environments, and optional sandbox before releasing the claim. If the OS kills the Host, it releases the SQLite claim. A remaining lock file does not prove a live owner. Keep the existing Codemode exit fallback after cleanup.

## Test plan

Use disposable homes and workspaces, a loopback model, and the pinned runtime. Test the real README launcher and reuse native storage and process fixtures. Keep the current source and Codemode tests.

| Proposed test | Proof |
| --- | --- |
| `installed help, setup and source stay separate` | Run the README launcher in a disposable HOME. Check help and bad grammar, both search argument forms, and rejection of `open` or `--workspace`. Use one catalog from both folders. Prove installed launch ignores `.env` and `CHAT_DATA_DIR`, while source launch keeps its paths and settings. Missing model setup fails before state creation. |
| `picker selects the right workspace with colliding IDs` | Seed Atlas and Cedar with the same title and ID 1. From a Cedar pseudo-terminal, start local, Tab to all and back, and filter by title or folder. Use Up and Down to move between the equal IDs, then press Enter on Atlas. Show Atlas before chat input, and run `/new` there. Bare Atlas next resumes that selection with its saved model. Cedar's selection stays unchanged. |
| `picker seed searches saved messages without refreshing on typing` | Pass an initial string that matches only a saved reply. Assert its excerpt appears in the correct scope. Type and erase a title or folder filter. Commit another matching row after both scopes load. Prove it appears only after restarting the picker. |
| `picker cancellation and missing terminals start no chat` | Test Escape and Ctrl+C in separate pseudo-terminal runs with an unavailable model catalog. Assert status 0 with no model, new state, owner file, or selection change. Redirect input and output in separate runs. Assert the terminal-required error before reading a store or catalog. In a pseudo-terminal fixture, inspect mode and handlers immediately after the picker returns. In the launcher, send the first chat line after Enter and prove only the chat reads it. |
| `stale picker choice cannot open another chat` | Change the chosen chat or workspace after it appears but before Enter. Cover an absent or deleted ID, owned chats excluded from results, an absent store, and a saved folder that now resolves elsewhere. Assert no fallback, selection write, or dispatch. Preserve shell alias and case-distinct workspace tests. |
| `two live Hosts and a third reader with colliding IDs` | Get a reply from each Host while both are live. Search both from a third process and prove distinct ID-1 groups, correct excerpts and local scope, and no model requests or saved record changes from the reader. Choose busy Atlas in a pseudo-terminal. Get the owner message after picker cleanup, with no fallback. Also refuse bare launch from an Atlas folder alias. Keep Cedar active. Repeat search after clean close without coordination files. |
| `killed Atlas recovers while Cedar keeps working` | Send `SIGKILL` to Atlas after it admits work, then wait for the process to exit. Keep Cedar open and finish another Cedar turn. Assert no Atlas provider requests or tool effects occur until Atlas itself reopens. The third process can read Atlas's committed reply left in the WAL without changing saved records. Reopen Atlas, recover the same receipt without resubmission, and prove that the stale lock file did not block it. Verify release after normal exit and failed open as well. |
| `bad workspace data never dispatches` | Seed a managed store with a wrong saved folder and with unfinished work in an owned child in another folder. Assert no model or tool execution, new chat, or selection change. Reject symlinked or hard-linked managed state. Prove startup selection settles before any attachment. |
| `history reads only supported visible receipt text` | Check title and folder matches, literal punctuation, case, bounded excerpts, old handoff-cut replies, and unanswered prompts with entries. Check exclusions for hidden/deleted/owned content, reasoning, tools, and queued input without an entry. Inject an unknown schema or unreadable store among good stores and assert nonzero status without partial output or a false no-match message. |
| `terminal help stays local` | `/help` and invalid slash commands never reach the model. Existing rendering, management, shutdown, recovery, and optional Codemode tests stay green. |

Later, run `bun run typecheck` and `bun run test`. Complete the five Gate 1 journeys with the README and a real interactive terminal before claiming acceptance.

## Evidence limits

The pinned runtime code establishes store-wide scheduling and per-store selection. Prior macOS arm64 probes cover no-create live and cold SQLite reads, checkpoint behavior, and ownership release after exit or kill. Installed Pi 1.7.0 documents the reference picker in `docs/cli.md:88–95` and `docs/keybindings.md:133–146`.

A disposable Bun 1.4.4 probe used `Bun.spawn({ terminal })` to send Tab, Down, Enter, and Escape to a `node:readline` keypress handler. It restored raw mode to `false`. This proves the terminal primitive only. It does not prove picker filtering, cleanup on every exit, stream handoff, concurrent workspace Hosts, or recovery through the real launcher. No implementation, install, migration, publication, new setting, background service, index, or private data access is part of this gate.
