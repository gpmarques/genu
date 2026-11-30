# Slices: Explicit state machines

1. Use the existing CLI and scripted provider to exercise explicit Application and Client states through one complete saved-chat and question path. Keep Terminal and Host unchanged. Check the uncertain-write, handover, and reopen cases through the same interfaces.
2. Make Terminal, Writer, and Host states explicit in that same runnable path. Check prompt and screen decisions, stale events, pipe and signal handling, and normal or interrupted shutdown.

Use the existing scripted fixtures for the first end-to-end proof.
This refactor does not need a stub screen, alternate CLI, or new mock
interface. Each slice keeps the production path working.

After each slice, run the focused local check, strict type checking,
and the four-file local suite. Have a fresh reviewer use ponytail-review
on the changed code and connected callers. Resolve necessary findings
and rerun checks before marking the slice complete. Keep public
interfaces, data format, commands, and behavior unchanged.
