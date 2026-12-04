# Terminal database options

Gate 2 research only. Keep one SQLite file per workspace if Genu stays local. Reopen the PostgreSQL choice if multiple machines must write to one centrally managed live store. That requirement changes deployment, not the need for workspace-scoped recovery. See the [status](../plans/terminal-experience/00-status.md), [product journeys](../plans/terminal-experience/01-product.md#success-metric), and [candidate architecture](../plans/terminal-experience/02-architecture.md).

## What exists in 1.2.0

`package.json:20` and `bun.lock:69` pin `@earendil-works/pi-durable`. Below, `D` is `~/.bun/install/cache/@earendil-works/pi-durable@1.2.0@@@1`.

- `D/package.json:63–105` exports `storage/memory`, `storage/jsonl`, `storage/jsonl/node`, `storage/sqlite`, `storage/sqlite/cloudflare`, `storage/sqlite/node`, and `testing`. No PostgreSQL adapter ships. Node JSONL persists to local files, keeps all history in memory, and still needs one owner per store. Its normal open can repair file tails, so it is not a drop-in reader. Memory does not persist. Cloudflare is still SQLite (`D/README.md:656–665`, `D/dist/storage/jsonl/node.js:1–7`, `D/dist/storage/jsonl/storage.js:149–200,582–584,638–640`).
- The public `Storage` and `StorageWrite` types require atomic batches, reads that see finished commits, and increasing IDs across reopen. Storage retries transient errors itself. Commit or ID allocation errors that reach the runtime fail the session. The separate SQLite interface takes SQLite SQL, gives callbacks a short-lived transaction handle, queues unrelated operations, and rolls back callback failures. It is not a PostgreSQL driver interface (`D/dist/index.d.ts:20–22`, `D/dist/types.d.ts:647–680,848–911`, `D/dist/storage/sqlite/database.d.ts:1–36`).
- Today the host opens `<CHAT_DATA_DIR or checkout/.genu>/state.sqlite` via `openNodeSqliteStorage`, with no process guard (`src/chat.ts:186,200–206`). The Application passes that store to `Harness.open`, reads a store-wide chat selection, then calls `resume()` on activation (`src/application.ts:82–103,269–299,375–387,673–680`). Opening scans live tasks in the supplied store and resets surviving running tasks before dispatch. Resume enables scheduling for that store, not just the selected chat (`D/dist/harness/harness.js:145–166,309–329`, `D/dist/harness/scheduler.js:129–162`).

## What the choices cost

The engine stores records. The scope of each store decides which work its scheduler can recover.

```mermaid
flowchart LR
    Atlas -->|owns| A[Store]
    Cedar -->|owns| C[Store]
    Search -->|reads| A
    Search -->|reads| C
```

**SQLite.** No separate server or credentials ([SQLite architecture](https://www.sqlite.org/serverless.html)). The shipped adapter uses write-ahead logging, which lets reads overlap writes but permits one writer per file ([SQLite WAL](https://www.sqlite.org/wal.html#concurrency), `D/dist/storage/sqlite/node.js:151–177`). Separate files give Atlas and Cedar separate writer and recovery scopes. Genu still needs workspace routing, a per-workspace ownership lock, and a reader that never starts a scheduler. Keep the old source store accessible through the source command without moving it.

**PostgreSQL.** Provision a server, configure connections and credentials, and operate backups ([installation](https://www.postgresql.org/docs/current/tutorial-install.html), [connections](https://www.postgresql.org/docs/current/runtime-config-connection.html), [backup](https://www.postgresql.org/docs/current/backup.html)). Reads use snapshots and competing writes can lock rows ([concurrency](https://www.postgresql.org/docs/current/mvcc-intro.html), [row locks](https://www.postgresql.org/docs/current/explicit-locking.html#LOCKING-ROWS)). Genu would need a new `Storage` implementation, schema, and conformance tests (`D/dist/testing/index.d.ts:3–5`). Each host still needs a logical store, which contains only its workspace's records. It also needs exclusive ownership. A shared server can host separate databases or strictly scoped records. Giving each host unrestricted access to the same records defeats recovery isolation. Keep legacy SQLite readable. If import is later approved, preserve IDs and ordering, task checkpoints, receipt and answer links, document revisions, selection, deletions, model, and folder.

**Search.** Read across workspace stores and return `(workspace, chat)` with excerpts. Search titles, folders, accepted prompts, and saved replies. Exclude deleted chats, hidden reasoning, and raw tool records. Both [SQLite FTS5](https://www.sqlite.org/fts5.html) and [PostgreSQL text search](https://www.postgresql.org/docs/current/textsearch.html) offer indexing. Matching and ranking are product choices, not reasons to require a server.

## Proof before rollout

Start from a clean install. Get replies in Atlas and Cedar at the same time. Refuse a second Atlas window. From a third terminal, search both during writes without starting a scheduler. Reopen the correct chat despite matching IDs. Confirm its saved model and folder. Interrupt Atlas. Keep Cedar running without changing Atlas work, then reopen Atlas to recover the input. Reopen old chats through the unchanged source path. If the engine changes, also run adapter conformance and test interrupted commits and restart.

This is source evidence, not a working CLI comparison. The [earlier probes](../plans/terminal-experience/02-architecture.md#evidence-and-limits) covered only SQLite reads and lock behavior on macOS. The research pass did not fetch the official links. Independent review checked the SQLite WAL and isolation documentation and the PostgreSQL client/server and concurrency documentation through Context7. No installs, runtime tests, or benchmarks ran.
