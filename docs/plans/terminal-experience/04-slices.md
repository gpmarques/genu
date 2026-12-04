# Slices: Genu terminal experience

Gate 4 review for the approved picker design. Do not start implementation until this plan is approved.

A slice is one small change that you can try in the terminal. Each slice keeps the earlier commands working. Commands from later slices are not ready yet. These slices are checkpoints for one release, not separate releases.

1. **Launcher.** Put a test copy of `genu` on the shell's command path in a disposable home. Run it outside the checkout and print a fixed `genu --help` response. Do not open a chat, load model settings, or create state. Prove exit status and that the real launcher uses the installed files.
2. **Workspace chat.** Wire bare `genu` to the existing chat. Load one user catalog. Select and lock each workspace's store before dispatch. Show the folder and local help. Use the guide's install and first-run steps in a disposable home. Prove that two live workspaces get replies, a second window for one workspace is refused, and Cedar keeps working when Atlas is interrupted and then reopened.
3. **List chats.** Wire `genu chats` and `genu chats --all` to the query-only reader. Show each workspace and its local IDs. Prove listing during two active chats and after they close. Do not load a model, take a chat ownership lock, create a missing store, or change saved chat records.
4. **Choose a saved chat.** Run `genu --resume` in a spare terminal. Use Tab and the arrow keys to choose Atlas while Cedar stays open. Prove it opens the right chat despite matching IDs, keeps `/new` in Atlas, and restores the terminal before opening or canceling. Do not ask for a folder or ID.
5. **Search saved text.** Use `genu chats --all "one sentence"` to find a reply and show an excerpt. Use `genu --resume "one sentence"` to choose directly from those matches. Prove old saved prompts and replies remain searchable after they leave the model's current context. Prove hidden records and deleted chats do not match. Finish the guide and run the full set of product journeys.

Use real CLI subprocesses, temporary files, the pinned Bun runtime, and the existing loopback model fixtures. Make the new proof fail before the change. Run the required checks and have a fresh reviewer check each slice before advancing. Keep the guide and help consistent with the commands that work at each step. The first slice is a preview, not a release.

Do not install Genu into the user's home or open their chat stores for a test. Run all five journeys in a real terminal with a supported model service before claiming product acceptance. If no test model is available, report that limit. Keep source compatibility, opt-in Codemode, and the existing checks. Do not add runtime subagents, scripted prompts, a database server, an index, migration, or publication.
