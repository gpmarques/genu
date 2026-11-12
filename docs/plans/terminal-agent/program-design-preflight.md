# Program Design preflight — recovered findings

**Historical recovered preflight findings; no ownership solution selected or Architecture amendment approved at this checkpoint.** See [current gate state](00-status.md): the targeted Architecture amendment must be approved before Program Design resumes. No implementation or new runtime experiment is authorized.

## Provenance and limits

The initial preflight worker terminated without writing this artifact. Its subsequent handoff recovered the findings below without further tools or edits. The parent saved that handoff here rather than restarting broad research.

- Installed Pi Durable, Pi AI, and Chord manifests were rechecked as **1.2.0**; host Node reported **v25.8.1**. Node 24 runtime behavior was not tested.
- Parent Context7 retrieval of official Node v24 documentation succeeded. The worker also inspected version-specific Node/SQLite/OS documentation. The earlier Pi documentation lookup failure remains historical, not evidence that all documentation access is unavailable.
- No locking, database, model, or recovery experiments were run. These findings are documentation/log evidence, not implementation verification.

## Local store ownership: candidates, not decisions

Approved Architecture requires fail-fast single-runtime ownership before opening Pi's store, without reclaiming a live owner's store. Pi's SQLite adapter supplies no cross-process locking. Do not copy or rely on the demo's PID guard.

### A. Separate SQLite guard database — rejected as currently sufficient

Node v24.0.0 documents `DatabaseSync`, SQL execution, and a busy timeout defaulting to zero. SQLite documents that `BEGIN IMMEDIATE` starts a write transaction immediately and fails with `SQLITE_BUSY` against another writer. Holding that transaction on a **separate guard database**, never Pi's database, could avoid a new dependency.

The initial conditional recommendation is withdrawn following focused review by `review-genu-gate2` (**P1; reject candidate A as currently sufficient**). Under SQLite's default Unix/POSIX locking, a separate open → read → close of the same file in the same process cancels its POSIX advisory locks without closing the SQLite connection. Ordinary native coding-tool reads provide that path; a second runtime could then enter while the first remains alive. A guard-only database and zero busy timeout do not prevent this.

Evidence: [SQLite How To Corrupt §2.2](https://www.sqlite.org/howtocorrupt.html#_posix_advisory_locks_canceled_by_a_separate_thread_doing_close_) and [Locking v3 §6](https://www.sqlite.org/lockingv3.html). Installed Pi Durable 1.2.0 calls the tool/environment directly (`dist/harness/tool.js:289–292`); native read opens and finally closes a binary reader (`dist/tools/read.js:54–56,77–78`) backed by `node:fs/promises` in the same process (`dist/env/node.js:4,889–909,476–480`). Reading unrelated files, or reading from a separate child process, is not this counterexample.

SQLite documents later defenses that are not a cure-all; Node >=24 alone does not establish immunity. This is a source/documentation finding, not a runtime reproduction or evidence about the earlier recovery stall. Do not revive this candidate through an informal prohibition on reading the guard or add tool restrictions/guard processes. Direct SQL and a guard database also remain outside the approved Architecture.

Sources: [Node v24.0.0 SQLite reference](https://nodejs.org/docs/v24.0.0/api/sqlite.json), [SQLite transactions](https://www.sqlite.org/lang_transaction.html).

### B. In-process OS-lock binding

Apple documents nonblocking exclusive `flock`; the last close releases the lock, and process exit closes descriptors. Descriptor inheritance matters: a child retaining the descriptor can retain ownership.

This requires a vetted binding/version and an explicit supported-platform decision. **No binding was vetted or dependency approved.** No documented portable `flock`/`fcntl` API was found in the Node v24.0.0 filesystem reference; this is not proof that every platform-specific raw-flag approach is impossible.

Sources: [Apple flock](https://developer.apple.com/library/archive/documentation/System/Conceptual/ManPages_iPhoneOS/man2/flock.2.html), [Apple close](https://developer.apple.com/library/archive/documentation/System/Conceptual/ManPages_iPhoneOS/man2/close.2.html), [Node v24.0.0 filesystem reference](https://nodejs.org/docs/v24.0.0/api/fs.json).

### C. OS command wrapper

The worker inspected the installed macOS `/usr/bin/lockf` manual: timeout zero provides immediate failure, and the guard file can be retained. Wrapper/child crash coupling was **not** established. This is not a verified replacement; platform and lifecycle implications require a decision.

### Excluded shortcuts

- Checking a PID and then unlinking/recreating a stale pathname is not a proven race-safe ownership mechanism.
- Heartbeat age alone does not establish that an owner is dead.
- Node's `worker_threads.locks` and `navigator.locks` coordinate threads **within one process**, not independent runtimes. They were added in v24.5.0 and do not solve this problem. [Node worker-thread documentation](https://nodejs.org/docs/latest-v24.x/api/worker_threads.html)
- Exclusive file creation (`O_EXCL` / `wx`) is not itself a process-lifetime lock. [Node filesystem documentation](https://nodejs.org/docs/latest-v24.x/api/fs.html)

## Existing recovery evidence

The specified logs/drivers were available. These are prior agent-created smoke artifacts, not new genu runs:

- Run 05: direct SIGINT, exit **0**, submission **19 `placed`**, guard absent.
- Run 06: restart notice at **0.424 s**, then no further output. Exit **−15 at 150.034 s** follows driver timeout and SIGTERM cleanup; it is not proof of spontaneous application failure.
- Run 04 comparison completed successfully.

**Last independently logged boundary:** reopen/setup and restart notice, with sampled pending-receipt metadata. These logs do not establish scheduler dispatch, provider invocation, settlement, rendering failure, or a root cause. Task 20/request phase and the later healthy/idle server remain supplied prior observations, not independently corroborated by this preflight.

Evidence locations: `/tmp/pi-durable-streaming-20261025-235209/` summaries and runs 04–06; `/tmp/pi-durable-token-streaming-smoke.py`; `/tmp/pi-durable-recovery-smoke.py`. These remain behavior/evidence references, not source to copy. No database was opened or read for this preflight.

## Required next decisions and proof

1. The user selected **“Design for it, deploy later”**: first deployment local; ownership must support later cross-machine operation, not an OS-only solution. OS-binding vetting must not continue. The [pinned native storage audit](distributed-ownership-preflight.md) is complete. Await the user's choice: investigate one shared backend retaining Node (the parent's recommendation to preserve current local behavior, attempting native SQLite reuse before any full custom Storage), or explore native Durable Object hosting consequences. No answer/backend/platform is selected; neither direction is silently adopted. Shared state and ownership must be considered together; a distributed lock alone does not make local SQLite safe for multi-host operation. No new service, dependency, native-core, or hosting change is approved. Review and explicitly approve the specific targeted Architecture amendment before adoption; the existing local baseline remains constraining until then.
2. Gate 3 is paused pending that amendment. Once resumed, it must specify exact files/interfaces, safe cancellation during opening and recovery, resource/descriptor lifetimes, same-store identity, and closure after partial failure.
3. Define correlated recovery evidence across restore → dispatch → provider → settlement → render, with concrete interruption fixtures, a time budget, and cleanup. Execution waits for Gate 4 approval.
4. The unknown-cause recovery stall still blocks v1 acceptance. All six Product checks remain mandatory and unverified in genu. Fresh integration, root selection, and a new ownership guard do not establish a fix.
