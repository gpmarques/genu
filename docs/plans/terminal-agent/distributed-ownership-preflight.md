# Distributed ownership — bounded native-capability preflight

**Historical findings, not an Architecture amendment or implementation approval.** User direction: design for cross-machine ownership, deploy locally first; OS-only ownership is excluded. See [current gate state](00-status.md); the targeted ownership/storage amendment requires explicit approval before Program Design resumes. No new service, dependency, platform deployment, or core change is selected here.

## Evidence scope

`D` = read-only installed `<reference-worktree>/node_modules/@earendil-works/pi-durable`, using the neutral checkout alias defined in [source evidence](source-evidence.md#scope-and-provenance-of-this-audit). Its manifest and adjacent Pi AI/Chord manifests were rechecked as **1.2.0**. Installed declarations/source are authority; tagged README/spec supplied by the parent were leads, not proof of runtime ownership.

Read only public storage/export contracts, built-in backend seams, one Session→Storage commit path, and execution-environment imports. No demo code was copied/adapted. No database, app, model, server, import, test, install, or runtime experiment ran. Existing documents were not changed.

## Existing native backends: Cloudflare first

| Facility | Verified capability | Ownership implication |
| --- | --- | --- |
| Cloudflare Durable Object SQLite | Public export `@earendil-works/pi-durable/storage/sqlite/cloudflare`; accepts the object's structural `ctx.storage`, delegates SQL to `storage.sql.exec`, transactions to `storage.transaction`; close only drains the adapter queue because the object owns storage. [1] | A storage adapter **inside a platform-owned runtime**, not a remote shared-storage connection for arbitrary local Node Harnesses. No lease/fencing/acquisition mechanism is added by this adapter. |
| Node SQLite | Public Node adapter opens local SQLite; commits use database transactions. [2] | Local persistence, not cross-machine runtime arbitration. Native README explicitly requires one process per storage and supplies no cross-process locking. |
| Memory / Node JSONL | Public MemoryStorage and directory-backed JSONL exports. [2] | Memory is nonpersistent; JSONL is local file persistence, not a supplied shared owner. Neither fills the distributed requirement. |

**Smallest existing native platform route:** one appropriately owned Harness in the Durable Object runtime, using its native SQLite adapter. Cloudflare documents globally addressable single-threaded/cooperatively multitasked objects with object-private durable storage. Those platform semantics—not SQLite atomicity or the adapter's per-instance queue—are the relevant ownership basis. They do not imply that opening several Harnesses inside one object is safe. [1,7]

**Not a drop-in local-first solution:** choosing that route changes the application's owning runtime/hosting. The terminal would need a newly designed interaction with it; the current foreground-client/close-stops-work lifecycle is not supplied by the adapter. Existing NodeExecutionEnv imports local filesystem/process APIs; Workers' documented filesystem is a memory-based VFS, not the user's host cwd. Local coding-tool parity and access to the user-managed local llama.cpp server would need an execution/environment arrangement not designed or authorized here. A local platform emulator is not proof of current NodeExecutionEnv compatibility or a supplied bridge. [7,8]

**Native future execution lead, not a verified fit:** the parent's tagged Pi **v1.2.0** `pi-env` README describes `RemoteExecutionEnv` implementing Durable's ExecutionEnv through a Connection to a Rust daemon on the execution machine, using framed stdin/stdout. It documents NodeExecutionEnv-equivalent remote results except possible error-message differences. This could avoid inventing an execution environment, but adds an extra package/native daemon and execution-machine lifecycle/hosting obligations. Installed availability, Connection transport from Cloudflare, host-tool parity, and foreground-client coupling were **not verified**; no bridge is designed or approved. This is distinct from pi-codemode sandboxes and does not resolve local-v1 ownership. [9]

## Public seam: feasible atomic write enforcement, not a ready backend

- Package root exports `Storage`/`StorageWrite`; `Harness.open` accepts a public `Storage`. The contract requires atomic batches, global ordered ID allocation, immutable creation, document consistency, detached values, and read-after-commit visibility. It trusts the owning Session for semantic transitions. Session serialization is local to that Session, **not** cross-machine arbitration. [3]
- **Source-feasibility answer: yes, for storage writes.** A newly implemented transactional Storage could bind owner authority to its instance and reject an unauthorized batch inside the same authoritative transaction that persists it, without changing native core or the method's caller-facing parameters. The existing contract does not provide that authority, a shared backend, an acquisition/renewal protocol, or proof of safe takeover. Checking a separate lock and then delegating `commit` would not establish atomic enforcement. [3,4]
- The lower public seam is `SqliteStorage.open(SqliteDatabase)`: the facade has SQL execution plus transaction/close operations; adapters must exclude unrelated database operations while a transaction runs. This is not another caller-facing Session commit mutex, and its local queue is not a distributed owner. A transaction-aware composed facade can colocate checks with SQL writes, but is **not sufficient evidence** that the unchanged SQLite core becomes a shared multi-runtime backend. [4,5]

### Obvious mutation coverage from this pass

1. **`Storage.commit`:** conversation, entry, task, submission, document create/copy/change/retire batches. Session settles staged writes, persists the batch, then adopts/publishes it; ownership rejection must precede persistence, not follow publication. Empty write batches skip Storage.commit. [3,4]
2. **`Storage.mintId`:** separate mutation/allocation entrypoint, without a Context argument; transaction staging calls it before final commit. It must not be forgotten by a fenced backend. Existing SqliteStorage increments an instance-local cached `nextId`, with metadata advanced during commit; merely guarding its SQL transactions is not a shared allocator or concurrent-owner solution. [3–5]
3. **Backend open/setup and shutdown:** SQLite opening runs schema migrations before Harness use; Node opening also configures PRAGMAs, and Node close checkpoints WAL. Ownership coverage must include these operations where applicable, not only application batches. Backend-specific ownership metadata/lifecycle writes would also require coverage; none are specified by native Storage. [5,6]

Fatal `commit`/`mintId` errors fail the Session under the public contract. This provides a rejection path, not proof of instantaneous cancellation of old work. [3]

## Exact Architecture choice still needed — at most two directions

| Direction | Required decision and implications |
| --- | --- |
| **Use the existing Durable Object native route** | Least new backend implementation, but requires explicit hosting/runtime, execution-environment, terminal interaction, and foreground-lifecycle decisions. Adds a platform/service and deployment/tooling assumptions not approved today; native Pi adapter itself already exists at **1.2.0**, so no Pi upgrade is established as necessary. Not compatible with silently retaining the unchanged local Node hosting arrangement. |
| **Keep the local Node owner; investigate a shared transactional Storage implementation** | Public seam is source-feasible for atomic storage enforcement without core changes, but **no built-in ready shared backend was found**. Requires approval to select a shared authority/backend, any new adapter/dependency/service, and ownership semantics; amendment of approved local SQLite/no-extra-persistence constraints as applicable. Do not assume that a distributed lock over unrelated local SQLite copies suffices. No PostgreSQL/Redis choice or lease framework is proposed. |

**Conclusion:** no verified existing native route meets *all* current local-foreground/execution constraints plus cross-machine ownership. Prefer the existing Durable Object route only if its hosting/execution consequences are acceptable; otherwise a separately approved shared-storage investigation is necessary. The parent must resolve this Architecture tradeoff before treating ownership as a settled Gate 3 detail. “Deploy later” does not itself approve either direction.

## Unverified limits and next boundary

- Storage fencing can reject durable mutations; it does not fence a stale runtime's already-running model request, filesystem write, or external process effect. Authority loss, paused owner resumption, takeover, ID/read coherence, open/close races, and external-effect fencing remain unverified. No exactly-once effects promise is made.
- No whole-engine mutation audit, custom backend/protocol design, Cloudflare deployment/bridge, platform compatibility certification, partition/crash test, or runtime proof was attempted. No new primitive is evidence that the earlier **150-second recovery stall** is fixed; its cause remains unknown and v1-blocking. All six approved Product checks remain mandatory.
- Next boundary is an explicit Architecture decision, then bounded Gate 3 ownership/cancellation/recovery evidence and verification design; implementation still waits for Gate 4 approval.

## Source references

- **[1]** `D/package.json:87–92`; `D/dist/storage/sqlite/cloudflare.d.ts:5–15,32–44`; `cloudflare.js:35–55,71–105`: structural binding, queue, transaction delegation and platform-owned close.
- **[2]** `D/package.json:63–98`; `D/dist/index.d.ts:20`; `D/README.md:656–667`: built-in backend inventory and explicit single-process limitation.
- **[3]** `D/dist/index.d.ts:22`; `D/dist/harness/harness.d.ts:11–15`; `D/dist/types.d.ts:647–680,848–911`: public Storage/StorageWrite, invariants, mutations, error and read contracts.
- **[4]** `D/dist/session/session.js:503–559`; `D/dist/session/transaction.js:110–113`; `D/dist/storage/sqlite/storage.js:103–128`: staged allocation, commit→adopt→publish, transactional writes and cached minting.
- **[5]** `D/dist/storage/sqlite/index.d.ts:1–3`; `database.d.ts:16–36`; `storage.js:80–128`: public database composition seam, initialization and allocation limitations.
- **[6]** `D/dist/storage/sqlite/migrations.js:83–110`; `D/dist/storage/sqlite/node.js:111–176`: schema/setup, transaction boundaries, PRAGMAs and shutdown checkpoint.
- **[7]** [Cloudflare object model](https://developers.cloudflare.com/durable-objects/concepts/what-are-durable-objects/), retrieved via official `index.md`; platform documentation, not a pinned Pi guarantee or genu runtime test.
- **[8]** `D/dist/env/node.js:1–7`; [Workers filesystem](https://developers.cloudflare.com/workers/runtime-apis/nodejs/fs/) and [Node compatibility](https://developers.cloudflare.com/workers/runtime-apis/nodejs/), official `index.md` retrievals: VFS versus host filesystem; no unverified assertion that all Node imports are unsupported. A targeted child-process documentation URL returned 404; shell/process compatibility was not established.
- **[9]** Parent Context7 lead: [tagged Pi v1.2.0 env README](https://github.com/earendil-works/pi/blob/v1.2.0/packages/env/README.md). Documentation description only; `@earendil-works/pi-env` installation, runtime transport, and Cloudflare compatibility were not audited in this bounded pass.
