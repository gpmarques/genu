# Architecture: Genu terminal experience

## Fit

Use a small `genu` launcher that runs the existing app with Bun 1.4.4 and frozen dependencies. Install it in a user-owned location, separate from model settings and chats. Keep the shell folder. Do not install dependencies or read a project environment file at launch.

A chat store is the local file where Genu saves chats and unfinished work. Choose the target workspace's store before opening the Host. Keep the existing Application and Terminal. One Host can own each workspace. Atlas and Cedar can run at the same time because they do not share a scheduler or a store.

The pinned runtime resumes work across the store it opens, not just a selected chat. Two Hosts in one store can therefore run each other's work. A shared Host with a transport adds another component without solving recovery isolation. Use one store per workspace instead. Do not add a background service or another scheduler.

Keep SQLite for these local stores. The pinned runtime has no PostgreSQL adapter. PostgreSQL needs a running server and a new adapter, and each workspace still needs isolated recovery. The shipped JSONL storage can persist locally, but its normal open can repair data and it keeps history in memory. Using it for live search needs a new reader. See the [database comparison](../../research/terminal-database-options.md). Revisit this choice if several machines must write to a shared live store.

## Endpoints

No new network endpoints. The shell shows help, lists and searches chats, or opens a picker for one interactive chat. Keep the existing slash commands and add local help. In installed mode, chat commands manage the current workspace. Choose exact shell arguments in Gate 3.

## Data

Put installed workspace stores under one user state root, apart from the model catalog. Identify the workspace by its physical working folder. Resolve symbolic links before deriving a fixed path key from the folder. Store the workspace database in `workspaces/<key>/state.sqlite`. Do not infer a Git root, use a folder basename as a key, or silently move chats if a folder moves.

Keep the existing database layout and Genu's selected-chat record in each store. That record now selects the last chat for this workspace. There is no extra selection document, migration, or central index. Keep the earlier source data separate and accessible through the source command.

Chat IDs are local to each store. The picker keeps the workspace and local chat ID behind each result, so Atlas chat 17 and Cedar chat 17 cannot be confused. Show the folder to the user. Confirm the choice still matches that saved folder before opening it. If the folder is missing, keep its history discoverable and report that the chat cannot open. Never substitute the shell folder.

The reader opens only existing stores and keeps normal SQLite locking. It sets `query_only` before using fixed queries for the supported storage layout. SQLite can maintain its coordination files or copy committed data into the main file. The reader does not change saved chat records. Search accepted prompts and completed replies linked from saved receipts, even if the text left the model's current context. Apply the existing visibility rules. Do not expose hidden reasoning, tool records, or deleted chats.

## Flow

1. Help returns before loading model settings or opening a store. If model setup is missing, give the command that leads to the setup guide.
2. A list or search selects the current workspace, or enumerates existing stores when the user asks for all workspaces. Read one store at a time and close it before the next. Do not create missing stores, acquire ownership locks, start a Host, or load a model. Do not pretend an unreadable store has no results.
3. A chat launch resolves the target workspace and claims only that store's canonical ownership lock. Use the separate SQLite write reservation verified in the earlier probe. If the owner is active, tell the user to use that window or quit it. Refuse database aliases that could put two workspace keys on one live store.
4. With the claim held, open the native runtime without starting dispatch. Validate the selected chat and its saved folder. Refuse unexpected work from a different or unknown folder before activation. Start or resume only this workspace. Keep its folder for new chats, even if the user opened it from another shell folder.
5. Show the active folder and saved model before accepting input. Keep the claim through native cleanup. If Genu is killed, the operating system releases the claim. Other workspaces can keep running.

```mermaid
flowchart LR
    Reader -->|reads| A
    Reader -->|reads| C
    subgraph Atlas
        H[Host] -->|writes| A[Store]
    end
    subgraph Cedar
        T[Host] -->|writes| C[Store]
    end
```

## External

Use one model catalog across installed workspaces. Keep the existing model services, explicit `GENU_MODELS_FILE`, and optional `GENU_CODEMODE`. Keep the source path's environment lookup, `CHAT_DATA_DIR` override, and checkout state defaults. Installed discovery is for the installed state root. Do not scan, adopt, or move source stores. Do not point a legacy writer at a managed workspace store.

## Evidence and limits

- pi-durable 1.2.0 opens and resumes a scheduler over the supplied store. Genu already persists one selected chat per store. Separate stores isolate the work each Host can find. This is verified from the code, not from a two-workspace CLI test.
- A disposable probe with the native store and Bun 1.4.4 verified live and clean-close reads using `query_only`. It refused SQL writes and did not create a missing database. The separate lock probe refused a second owner and released the claim after exit and a kill. The probes ran on macOS arm64.
- Verify the actual CLI with two project folders and a disposable user setup. Prove simultaneous chats, same-workspace refusal, cross-workspace search with colliding IDs, and recovery of Atlas without triggering work there from Cedar. Also prove that a chat opened from Cedar creates new chats in Atlas, and that the contributor path keeps its existing data.
