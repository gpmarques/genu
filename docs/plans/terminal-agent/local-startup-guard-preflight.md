# Local startup guard: bounded source preflight

**DEFERRED by user request.** Automatic duplicate-start protection is not current work. This candidate is not adopted; do not resume guard or platform research unless requested. One running instance per store remains an operating precondition.

Research only. Nothing here adopts a mechanism, dependency, filesystem restriction, or platform restriction.
Design A, the Application/Client Interface, and native SQLite stay unchanged. This does not explain or fix the 150-second recovery stall.

## Conclusion and exact candidate

A conditional standard-library option exists on macOS: one host-owned descriptor for a permanent ordinary guard file.
Use public `node:fs.openSync(path, numericFlags, mode)` and `closeSync(fd)`, not a native binding or private JavaScript operation. [N]
The proposed flags are `O_RDWR | O_CREAT | O_NONBLOCK | O_EXLOCK`, without truncation or exclusive creation.
Apple declares `O_EXLOCK = 0x00000020` and `O_NONBLOCK = 0x00000004`. These are Darwin values, not portable Node constants. [H]
Node 24.0.0 accepts numeric flags and forwards them through libuv to `open(2)` with `O_CLOEXEC` added. [N,J,U]
The host keeps the descriptor private. No guard Module, manager, Client method, service, child keeper, or dependency is needed.

This is supportable only with explicit path/platform decisions below. It is not an unrestricted all-alias or cross-platform solution.
No dependency candidate was inspected because this bounded standard-library direction has source support.

```text
host: canonical store identity -> permanent guard open/lock -> native SQLite/Harness
      -> stop/join Harness -> environment cleanup -> host closes guard descriptor
Client detach: no guard operation
```

## Evidence and limits

| Requirement | Source-supported result and proposed obligation |
| --- | --- |
| Exclusive, nonblocking acquisition | Apple `open` supplies `flock` semantics. XNU requests `F_FLOCK` on the opened fileglob and omits `F_WAIT` for `O_NONBLOCK`. Its conflict path returns `EAGAIN`. Denial must stop startup before native storage opens. “Nonblocking” means no wait for a conflicting lock, not a deadline for filesystem I/O. [O,V,K] |
| Public Node reaches the operation | Node 24.0.0 documents numeric flags. `node_file.cc` passes the integer to `uv_fs_open`. Bundled Unix libuv calls `open(path, flags | O_CLOEXEC, mode)`. No unknown-flag whitelist strips `O_EXLOCK` on that path. [N,J,U] |
| Normal reader open/read/close | The lock belongs to the guard's fileglob, not the process. XNU removes POSIX locks on unrelated descriptor close but explicitly preserves BSD locks. Final fileglob close performs BSD unlock. A separate ordinary native reader cannot cancel this guard lock. No prohibition on reading the guard is needed. [D,C,F] |
| Normal close, failure, abrupt death | Last reference close releases this lock. Process-exit descriptor closure is inherited [Apple close evidence](https://developer.apple.com/library/archive/documentation/System/Conceptual/ManPages_iPhoneOS/man2/close.2.html) from the earlier preflight, not a new crash test. There is no PID/age reclaim or stale-file deletion. Open denial yields no owned descriptor. Every successful open must remain host-owned through any later failure and cleanup. [F,D,C; earlier preflight] |
| Descriptor inheritance | `dup`/`fork` share the lock. An inherited reference can prolong it, and explicit unlock through that reference can remove it. Libuv adds close-on-exec. The host must never expose, duplicate, or pass its descriptor as child `stdio`. Ordinary native spawn declarations use pipes/ignore, not this private descriptor. Raw fork/native-addon inheritance is not certified. [F,U,D; L] |
| Database-file lock: rejected | Do not put this whole-file lock on `state.sqlite`. SQLite documents Unix POSIX locks. XNU places both lock families on the vnode list. `O_EXLOCK` uses fileglob identity, while POSIX locks use process identity. `lf_getblock` checks overlapping foreign owners without a family exemption. Thus SQLite's own byte-range requests can conflict with the guard, even in the same process. Independence is not a valid assumption. [S,V,D,K] |
| Separate ordinary guard file | The candidate locks a different file, never a second SQLite database. SQLite's database/WAL byte-range locks therefore address different files. The native adapter remains unchanged and opens its usual `DatabaseSync` path, configures WAL, and checkpoints/closes on shutdown. [L,S] |
| Persistent artifact | Proposed artifact: `<canonical database parent>/.genu-owner.lock`, an ordinary regular file. Reject a symlink/nonregular guard and validate the opened identity with public file statistics. Always reuse it, including after crashes. Never unlink, rename, or replace it on release/recovery. Lock ownership follows the opened file, not the pathname. Unlink/recreate would let two owners lock different files. Its contents and age carry no authority. [N,O,F,D,C; deduction] |
| Same store and ordinary aliases | Resolve an existing database with public `realpath` before deriving the guard and before passing that same canonical database path to native storage. For a missing database, resolve its existing parent and append the fixed `state.sqlite` name. Relative paths, `..`, and stable symlink aliases then converge. Dangling links are errors, not “missing file” permission. [N; proposed identity rule] |
| Hard links | Canonical paths alone do not unify hard links. The smallest bounded candidate must reject an existing database with `stat.nlink !== 1` before storage opens. Otherwise two directories can select different guards for one database. This is a new restriction requiring approval, not a solved alias case. SQLite also warns that file aliases can separate databases from their journals. [N,S; deduction] |
| Identity changes | Recheck database/guard identity after acquisition and before native open. No pathname scheme here fences live rename/replacement, new hard links, or directory replacement. The guarantee requires stable state identities during ownership. Deliberate destruction/replacement of state is outside the stated threat, not prevented by the lock. Ordinary reads remain allowed. [N,F; deduction] |
| Node/OS/filesystem scope | Minimum inspected Node is 24.0.0, not a later-only operation. This Darwin flag is not a Linux/Windows solution. Apple reports `EOPNOTSUPP` where filesystem locking is absent. Require a local filesystem with working BSD advisory locks, fail closed on errors, and do not silently generalize to network/shared filesystems. No exact minimum macOS release or filesystem support matrix was established. [N,O,U,S] |
| Partial open and cleanup failure | Acquire before `openNodeSqliteStorage`, including its constructor, PRAGMAs, and schema work. Retain protection through confirmed native stop/join and environment cleanup. On uncertain cleanup, do not release and continue. Keep the descriptor while terminating the host and preserve both errors. Exact termination policy and orphan-tool behavior remain failure-test obligations, not verified guarantees. [L; Program Design contract] |

## Decisions and verification boundary

Approval is needed for macOS-specific hosting and a supported local filesystem, the permanent guard artifact, canonical-path rules, and rejecting hard-linked databases.
These restrictions are proposals, not inferred user choices. If hard-linked database aliases must work, this candidate is incomplete under that requirement.
No exact supported macOS/filesystem floor is established. Read-only metadata identified a macOS/Darwin host. Exact OS/kernel versions and CPU architecture are omitted for publication.
Node 25.8.1 remains prior evidence. Node 24 source inspection does not prove the installed binary's behavior or every future Node release.
Apple sources below use `main`, not a source revision matched to this host's kernel or filesystem implementation.
The directory-level artifact also excludes distinct databases in that directory. That is conservative exclusion, not a claim of per-database lock identity.
The guard excludes cooperative genu starts only. It does not fence arbitrary SQLite users, deliberate same-user tampering, or external tool effects.
Ordinary reads of the actual SQLite file can still affect SQLite's own POSIX locks. This guard does not claim to fix that separate SQLite hazard. [S; earlier rejected-guard evidence]

Later tests must cover these cases:
- Duplicate acquisition fails before native storage opens, including simultaneous fresh starts.
- Same-process native read/close of the guard leaves exclusion intact, and native SQLite operates while the guard is held.
- Normal host release/reopen works. Client detach never releases protection.
- Abrupt exit permits reopen without deleting the guard. Ordinary spawned children do not retain its descriptor.
- Relative/symlink aliases converge. Hard-linked and dangling-link stores fail closed. Unsupported filesystems fail closed.
- Partial-open, native-close, environment-cleanup, and descriptor-close failures preserve exclusion/error evidence without stale-file recovery.

No test ran. No database/user state was opened, package imported, lock acquired, fixture created, executable downloaded, or model/server called.
Only this note was written. The pass used official HTTP GETs and installed declarations/source, without subagents or package inspection surveys.

## Sources

- [N] [Node 24.0.0 filesystem reference](https://nodejs.org/docs/v24.0.0/api/fs.json): `openSync`, numeric filesystem flags, `realpath`, `stat`/`nlink`, close operations.
- [J] [Node v24.0.0 `node_file.cc`](https://github.com/nodejs/node/blob/v24.0.0/src/node_file.cc#L2156-L2192): numeric flags and `uv_fs_open` forwarding.
- [U] [Node v24.0.0 bundled libuv `fs.c`](https://github.com/nodejs/node/blob/v24.0.0/deps/uv/src/unix/fs.c#L370-L396): Unix open and close-on-exec.
- [O] [Apple `open(2)`](https://developer.apple.com/library/archive/documentation/System/Conceptual/ManPages_iPhoneOS/man2/open.2.html): atomic locks, flags, filesystem errors.
- [F] [Apple `flock(2)`](https://developer.apple.com/library/archive/documentation/System/Conceptual/ManPages_iPhoneOS/man2/flock.2.html): exclusion, advisory scope, duplication/inheritance.
- [H] [Apple XNU `fcntl.h`](https://github.com/apple-oss-distributions/xnu/blob/main/bsd/sys/fcntl.h#L115-L127): exact Darwin flag values.
- [V] [Apple XNU `vfs_syscalls.c`](https://github.com/apple-oss-distributions/xnu/blob/main/bsd/vfs/vfs_syscalls.c#L4953-L4978): open-time BSD lock, fileglob owner, nonblocking selection.
- [K] [Apple XNU `kern_lockf.c`](https://github.com/apple-oss-distributions/xnu/blob/main/bsd/kern/kern_lockf.c): `lf_setlock:552–559`, `lf_getblock:1204–1231`, `lf_findoverlap:1294–1314`.
- [D] [Apple XNU `kern_descrip.c`](https://github.com/apple-oss-distributions/xnu/blob/main/bsd/kern/kern_descrip.c): `265–291` separate POSIX-close/final-close paths, `3142–3166` POSIX process owner, `5826–5852` BSD fileglob owner.
- [C] [Apple XNU `vfs_vnops.c`](https://github.com/apple-oss-distributions/xnu/blob/main/bsd/vfs/vfs_vnops.c#L1858-L1897): final fileglob close releases BSD lock.
- [S] [SQLite Locking v3 §6](https://www.sqlite.org/lockingv3.html): Unix POSIX locks, network-filesystem limits, journal/file alias risks.
- [L] Installed read-only `@earendil-works/pi-durable` 1.2.0 under the reference worktree: `dist/storage/sqlite/node.js:133–177`, `dist/env/node.js:115–116,734–738`. Existing [native storage audit](distributed-ownership-preflight.md) covers migrations and no runtime arbitration.

Scope/exit evidence reused: [status](00-status.md), [Program Design](03-program-design.md), [earlier preflight](program-design-preflight.md), and [approved Architecture amendment](02-architecture.md#approved-amendment--small-application-interface-native-composition-inside).
