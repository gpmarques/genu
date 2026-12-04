# Status: Genu terminal experience

- Gate 1 — Product: APPROVED 2026-12-02 (one live chat per workspace)
- Gate 2 — Architecture: APPROVED 2026-12-02 (SQLite store per workspace)
- Gate 3 — Program Design: APPROVED 2026-12-02 (Pi-style picker)
- Gate 4 — Slice plan: APPROVED 2026-12-02

## Slices

- [x] Slice 1 — Launcher preview and shell help.
- [x] Slice 2 — Installed chat in concurrent workspaces.
- [x] Slice 3 — List saved chats in one or all workspaces.
- [x] Slice 4 — Choose a saved chat in the picker.
- [x] Slice 5 — Search saved text and verify the guide.

## Notes for a fresh session

- Work in `worktrees/genu/terminal-experience` on `feat/terminal-experience`, based on local `main` at `8fea47d`. Leave the local edits in `projects/genu` alone.
- The user chose an installed `genu` command that works from any workspace. Use one model setup across workspaces. Keep the source checkout as a separate contributor path.
- The shell lists, searches, and selects chats. Search covers titles, folders, saved prompts, and replies. Show a matching excerpt. Exclude deleted chats, hidden reasoning, and raw tool records. Send prompts inside a chat, not from scripts.
- In Gate 3 review the user confirmed that Atlas and Cedar must be able to have a live chat at the same time. Keep at most one live chat window per workspace. Listing and search still work when chats are open. If work is unfinished in Atlas, opening Cedar must not run that work or wait for Atlas to recover.
- Gate 2 uses one SQLite store per physical working folder, with existing selection and recovery. It supersedes the one-store design. The user approved SQLite after reviewing the database comparison.
- `genu --resume` opens a Pi-style picker for the current workspace or all workspaces. Keep the folder and local ID internal. Pi 1.7.0 confirms Tab for scope, Enter to choose, and Escape to cancel. A disposable Bun 1.4.4 probe verified those keys, an arrow key, and restoration of normal input. It did not test a working picker.
- The source launch keeps access to existing data. Do not move existing chats or add a selection migration. The user authorized Slices 2 through 5 without further slice approvals. Run and independently review each slice, resolve findings, and record the result before starting the next one.
- The user chose to defer subagents inside Genu. One live Host per workspace limits chat windows, not possible future work inside that Host. Do not add a subagent tool or prepare unused code for it.
- Slice 1 added `bin/genu`, `src/cli.ts`, and an installed-style subprocess test in `test/host.test.ts`. In a disposable home and another workspace, `genu --help` exits 0 and creates no chat state. The first review found caller `bunfig.toml` preloads could run. `--config=/dev/null` blocks them without changing the folder or arguments. The regression failed with the caller marker before the fix and passed after it. The follow-up review approved. The parent independently verified 151 passing tests, type checking, shell syntax, and the disposable launcher proof. Chat, picker, and history commands are not available yet. No real home installation, commit, or push.
- Slice 2 proved real installed-style chats with a disposable home and loopback model. Atlas and Cedar received replies while both were open. A second Atlas owner failed through its real path and an alias. Cedar kept working after Atlas was killed, and Atlas reopened the same saved input without resubmission. Before dispatch, the app refused saved work from another or unknown folder. `/help` stayed local. The README install path passed a disposable terminal check. The review found and the worker fixed partial-install diagnostics, missing guide handling, and default model instructions. Follow-up review approved. Parent checks passed: 154 tests, type checking, diff check, and shell syntax. No real install, live provider, commit, or push. Slice 3 adds read-only lists only.
- Slice 3 is complete. Before the change, the installed launcher rejected `genu chats`. Afterward it listed Atlas and Cedar with separate ID-1 rows while both Hosts were live and after close. No saved records changed. The query-only reader does not start a Host or create missing state. The review required the saved document's identity, address, and current status to match the index before revision replay. Retired or wrong-scope records now fail without partial output or record changes. Follow-up review approved. Parent checks passed: 155 tests, type checking, diff check, and shell syntax. The README lists the new commands. Next is the picker, without saved-message search until Slice 5.
- Slice 4 is complete. Real pseudo-terminal tests proved `genu --resume` chooses the right workspace with matching IDs, keeps `/new` there, rejects stale or busy picks, hands the first chat input to the Host, and restores the keyboard on cancel. Review found wrapping in a 24×8 pane. The fix reduced the frame from ten rows to eight and kept the chosen chat, key hints, and cursor visible. Follow-up review approved. Parent checks passed: 157 tests, type checking, diff check, and shell syntax. Slice 5 adds saved-text search to lists and the picker and verifies the complete guide.
- Slice 5 is complete. The real launcher rejects impossible reply attribution without partial output and finds valid shared replies and saved text after a context cut. The seeded picker shows the late match in a 24×8 pane and restores the terminal on cancel. Both regressions failed before the fixes and passed after. The final re-review approved. Parent verification passed all 158 tests, strict type checking, diff check, and shell syntax.
- All five README journeys passed with the original documented copy and install commands, disposable homes, pseudo-terminals, and a local model fixture. This does not establish manual real-terminal or live-provider acceptance.
- README and installer follow-up: used the local Pi checkout as a docs reference, shortened the README to 87 lines, and added the `pi-durable` diagram and `install.sh`. A disposable home with spaces passed install from another folder, help and list commands, and rerun preservation of model catalog and saved state. The installer did not run caller startup settings. All 158 tests, strict type checking, shell syntax, and independent review passed. No real-home installation or publication was part of verification.
- Apply Craft within each slice. Keep changes to the approved slice and get a fresh review before moving on.
