# Product: Durable feedback

## Problem

“When I reopen an unfinished chat, I want to know if a tool stopped before it finished. When I wait for a reply, I want to know why. I want Genu to be able to use scripts without extra setup.”

## Success metric

In review, users see the right notice at the promised point in 100% of eligible recoveries and observed summary waits. Count each eligible turn or wait once, including failed openings, failed replies, and chats that recover before the user opens them. This is a target, not a measured result.

## Announcement: the blog post before the feature

When you reopen an unfinished chat, Genu warns you if it finds a saved interruption from a tool called outside a script. The tool can leave changes behind. If the chat fails to open after Genu confirms an interruption, the warning appears with the existing startup error. If Genu waits for a summary of older messages before it can reply, it tells you why. Codemode lets Genu use scripts to call tools and is now on by default. You can turn Codemode off, and Genu can still call tools directly.

## Properties

- P1. Interruption: If Genu confirms a saved direct tool interruption in an unfinished turn it recovers, it eventually shows one warning for that turn. A direct tool call runs outside a Codemode script. The warning does not depend on seeing a live update. It reads: “A tool call was interrupted. Genu cannot confirm what changed.”

  While opening the chat, Genu shows the warning before any new recovered reply text or chat error that follows confirmation. Genu leaves text already on screen in place and does not hold back reply text while it looks for an interruption. If the chat opens, Genu shows the warning by the next prompt. If the chat fails to open and Genu exits after confirming the interruption, the warning appears with the existing startup error. If the warning already appeared, Genu does not repeat it with that error. A failure without a confirmed interruption adds no warning. The warning adds text only. Recovery and tool replay stay unchanged. The same rules decide when the prompt is ready and when Genu exits with a failure. The exit status stays the same. Genu does not wait for confirmation from the user.

  If recovery happens out of view, Genu shows the warning when the user opens that chat in the same window. More qualifying results, repeated updates, or switching away and back do not repeat it for that turn. A nested interruption alone never qualifies. The outer Codemode call can qualify if its own saved result shows an interruption. Earlier, inherited, or already settled turns do not count. Genu does not print chat history to place the warning.

- P2. Codemode: On successful source and installed launches, Codemode is always on by default when `GENU_CODEMODE` is unset. Only an explicit `1` also turns it on. Use `GENU_CODEMODE=0` to turn it off. In a source launch, shell values still take priority over the optional local environment settings. The installed launch still ignores the caller’s local environment and runtime settings files. Direct tools remain available under the same restrictions. A saved choice that excludes Codemode still applies. A saved exclusion from callable tools blocks both direct and script calls. A saved choice that only hides a tool from direct offers does not block an otherwise allowed script call. If Codemode is off and a saved choice names an unavailable tool, Genu keeps its existing validation and recovery behavior. Genu gains no permissions. Turning Codemode on does not require the model to use scripts.
- P3. Compaction: Compaction is a request to a model to summarize older messages. For each observed compaction wait that blocks a reply in interactive chat, Genu eventually adds one ordinary line before the reply or existing error. It reads: “Summarizing older messages before replying.” Repeated updates and retries during the same wait do not repeat the notice. The line stays in the terminal output only, not in the saved chat or the model’s input. Genu never moves the cursor or erases output for the notice. Background summaries, waits that Genu does not observe, and piped output get no notice. A failed summary keeps the existing error behavior.
- P4. Scope: Even if several chats run at once, each notice always belongs to its own chat and workspace. Neither notice changes what runs, when a reply is ready, or how failures are handled.

## Assumptions

- A1 (P1): The unfinished chat’s saved history is readable. If the result was not saved or cannot be read, Genu cannot confirm that the interruption occurred.
- A2 (P2): The user’s launch environment and saved choices are available through the paths they already use. The default does not repair a failed launch or an unreadable saved choice.
- A3 (P1, P3): The terminal and, if opening fails, the destination for the startup error can accept ordinary text. A closed destination or failed output can prevent a notice from appearing. Unvalidated: display under resize, line wrapping, and limited scrollback. A notice can move out of view even though Genu does not erase it.

## Screens

[Terminal chat](mockups/chat.html): Recovery with a reply, recovery with a startup error, and a wait in the existing chat display. Codemode adds no banner or control.

## Domains and exclusions

This change covers terminal messages and chat behavior. Keep the two messages short. Add no new terminal control and change no existing launch, tool permission, or recovery rule except the Codemode default described above.

Keep Stop for later. Do not change quit, recovery, retries, or undo. Do not add a compaction command or change when compaction starts. Add no configuration options, services, or runtime tools. Keep saved chats and models, workspace ownership, source and installed paths, and shell discovery unchanged. Do not migrate data, update dependencies, or change local configuration or home files. This gate covers the product draft and its existing mockup only. No code, tests, install, commit, merge, or push.
