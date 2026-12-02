# Status: Codemode in Genu

- Gate 1 — Product: APPROVED 2026-11-29
- Gate 2 — Architecture: APPROVED 2026-11-29 (delegated)
- Gate 3 — Program Design: APPROVED 2026-11-29 (delegated)
- Gate 4 — Slice plan: APPROVED 2026-11-29 (delegated)

## Slices

- [x] Slice 1 — Optional model Codemode and visible script activity in the existing CLI.

## Notes for a fresh session

Work in `worktrees/genu/codemode` on `feat/codemode`. This branch starts
at `e73d85a`, the verified tip of `origin/main`. It is separate from the
explicit state machines branch.

The user chose Codemode first. Leave `/help`, clearer instructions for
a missing model settings file, and other usability work for later.
The user approved model-written scripts with an explicit choice to turn
Codemode on (`01-product.md`). The user waived further approvals and
required exactly one slice. Finish the remaining gates and the review
without pausing for input.

`02-architecture.md` records the decision to use the pinned Codemode
extension and sandbox. The baseline passed strict type checking and
all 140 local tests on Bun 1.4.4. The program design and single slice
are in `03-program-design.md` and `04-slices.md`. Use codebase-design
and ponytail for implementation and a fresh ponytail-review after it.

The user clarified that the terminal must show the program and its
tool activity. The four plans include that requirement under the
existing approval delegation. The same slice includes that change.

## Verified activation

`GENU_CODEMODE=1` enables the model tool. The Host adds the pinned
extension without extra model helpers, keeps the direct tools, and
closes its sandbox after Application and Storage cleanup. The
direct dependency uses the version that was already in the lock.

The first CLI witness failed with the flag on because the model did
not get the Codemode tool. With the feature in place, the loopback
test model reads a real file directly with the flag off and through
a script with the flag on. It uses the file contents in the reply.
Both runs exit after `/quit` with stdin still open.

The first review found a Bun worker that can outlive script
cancellation. The active-cancel CLI test reproduced this before
the fix and passed after it. A fallback after owned cleanup gives
Bun 500 ms to exit naturally. It does not delay a clean quit.
A local slow-pipe probe received all of its pending output when
the reader resumed within the grace period. A pipe that remains
blocked can still lose pending output after that period.

Final checks: frozen install, strict type checking, 143 local
tests with no failures, and `git diff --check` passed. Independent
ponytail-review and follow-up reviews found no remaining blocker.

## Verified terminal visibility

Terminal prints the committed program once, the tool steps the watch
sees, and the script result. If a fast step finishes between updates,
Terminal can show its saved outcome. Genu does not replay scripts on
an idle reopen or print raw tool arguments and hidden result data.

The review reproduced a reply and buffered `/quit` overtaking script
updates. Genu now reads the saved entries for that request before
printing the reply. It also recovers a saved gap when context cuts
entries out of the live view and remembers which scripts it printed
until the watch catches up. A rejected call stays on the ordinary tool
path. If an offered tool starts a task and then fails, Terminal shows
the program and error.

The final Bun 1.4.4 run passed all 150 local tests, strict type
checking, and `git diff --check`. The focused cases proved live
progress, delayed watch delivery, buffered quit, context cuts, repeat
suppression, and rejected versus failed execution. Independent review
and follow-up reviews found no remaining blocker.

No live model, crash inside an active script, or other operating
system was tested. General usability changes are still deferred.
