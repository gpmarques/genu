# Status: Explicit state machines

- Gate 1 — Product: APPROVED 2026-11-29
- Gate 2 — Architecture: APPROVED 2026-11-29 (delegated)
- Gate 3 — Program Design: APPROVED 2026-11-29 (delegated)
- Gate 4 — Slice plan: APPROVED 2026-11-29 (delegated)

## Slices

- [x] Slice 1 — Application and Client, proved through the existing CLI.
- [x] Slice 2 — Terminal, Writer, and Host, proved through the same CLI.

## Notes for a fresh session

The worktree is `worktrees/genu/explicit-state-machines` on branch
`refactor/explicit-state-machines`. It starts at `e73d85a`, the revision
audited in chat. The existing local changes in `projects/genu` are not
part of this branch.

The user asked to make Genu's audited implicit state machines explicit
and to use the codebase-design, ponytail, and ponytail-review skills.
The audit covered `src/chat.ts`, `src/application.ts`, and
`src/terminal.ts`. The approved scope is in `01-product.md`: make the audited rules explicit
without changing behavior. The user waived further approval stops and
set a limit of two slices. Complete the remaining gates and reviews
without waiting for another reply.

`02-architecture.md` records the delegated architecture decision. The
baseline passed strict type checking and all 140 local tests on Bun
1.4.4. No manual or live-provider checks ran.

`03-program-design.md` and `04-slices.md` record the design and the
approved build order. Start with the first unchecked slice. Use
codebase-design for the module interfaces, ponytail to keep each slice
small, and a fresh ponytail-review after each slice.

Slice 1 passed strict type checking, `git diff --check`, and all 141 local
checks. A fresh ponytail-review and a follow-up review verified the
Application and Client changes. The review found two existing ways to
start cleanup twice. The Application now shares its close result before
canceling work; the Client removes its stage abort listener before
canceling. The new shutdown-during-projection test failed before these
fixes and passed after both.

Slice 2 made Terminal, Writer, and Host state explicit. The fresh
ponytail-review found no new runtime regression. It identified one
unreachable transition during chat switching. That transition was
removed, and a follow-up review found no blocker.

## Final checks

- `bun --no-env-file run typecheck`: passed.
- `bun --no-env-file run test`: 141 passed, 0 failed across four files.
- `git diff --check`: passed. The manifest and lockfile are unchanged.

Both slices are complete. Compare `refactor/explicit-state-machines`
with `e73d85a` to inspect the refactor and its regression test.

## Unchanged behavior and unrun checks

The review found two older Terminal behaviors outside this refactor.
A prompt already on screen can still accept a command if work starts
after the prompt appears. Empty piped input can leave Genu waiting for
unfinished work at startup. Neither was changed.

The exact interval between the first replacement update and the
command returning was checked in the source review. There is no new
test that holds this interval open. There is no new direct test of a
write failing after shutdown begins. A live model and a manual
terminal check were not run.
