# Architecture: Codemode in Genu

## Fit

The Host in `src/chat.ts` already installs Genu's tools. Keep
`CodingTools` installed. If `GENU_CODEMODE=1` after the optional
`.env` load, also install Pi Durable's Codemode extension. Any other
value leaves Genu's tool registration unchanged.

Use the supplied QuickJS sandbox with a 256 MiB memory limit. Turn off
its extra model helpers with `models: false`. The model can still use
the existing tools directly. Its scripts can call those tools through
the same Durable agent that owns the conversation. QuickJS isolates the
script. The tools it calls still have their usual access to local files
and commands. Do not add tools or a new permission system.

Host owns one sandbox for the run. Start and join Application close
before closing the sandbox, even when opening Application fails. This
lets Durable cancel and join scripts that have unfinished tool calls.
The ordinary path that does not enable Codemode creates no sandbox.

Use the existing watch to show Codemode activity. Application projects
the committed program, child tool steps and their parent, and the final
script result into the Client view. Terminal prints that information
and owns the rules for avoiding repeated lines. Match child steps by
parent task and final results by the parent call, not by printed text.
Keep the normal reply and direct tools on their existing path.

Durable can combine several live changes into one update. Show the
progress the watch sees and use the completed call list for fast steps
that ended between updates. Do not simulate missing progress or claim
that script output streams before the runtime returns it. Keep old
programs out of an idle chat reopen. Do not show raw arguments or hidden
result data. Escape terminal control characters in all new output.
Do not add a renderer framework or a second runtime subscription.

## Endpoints

None. The existing Genu command and the Application and Client
interfaces stay the same. Genu does not add a command for user-written
scripts.

## Data

No Genu data format changes. Durable saves and replays Codemode's own
tool records. Restart unfinished work with the same flag and runtime
versions. This does not make tools safe to repeat if Durable does not
already permit replay for those tools.

Installation can add Codemode to a saved chat whose settings inherit
the installed extensions. It does not rewrite saved tool settings.
Application already prevents logical deletion while any task or
submission in the store is unfinished. The parent task stays active
while its nested tool calls settle. This change does not alter that
check or claim that a detached shell command has exited.

## Flow

Start Genu. Host loads configuration, installs the existing tools and
optionally Codemode, then opens Application. Terminal sends the
question through Client as before. The model can call Codemode, which
runs a script and asks Durable to execute a nested tool call. Durable
returns the script output to the model. Terminal can print the reply
using the current view. On stop, Host joins Application close and then
closes the sandbox.

## External

Use Pi Durable 1.2.0 and the existing locked Pi Codemode 1.5.0. Declare
Pi Codemode directly because Host imports it. Use Bun to update the
lockfile. Do not update any resolved version. No extra service or
credentials are required by Codemode. The same model must already work
in Genu.

The relevant pinned documentation is
[Pi Durable's Code Mode guide](https://github.com/earendil-works/pi/blob/v1.2.0/packages/durable/README.md#code-mode).
The installed Codemode declarations provide `models: false`; the
installed sandbox provides `close()`. Bun worker exit must be checked
on the real CLI path, not assumed from cancellation alone.

## Alternatives and proof

Always installing Codemode would change the usual model tool list.
A new scripting interface or sandbox would duplicate Durable's tool
and replay rules. An opt-in registry install uses the existing interface
and leaves any new complexity in the Host that owns it.

The baseline passed strict type checking and all 140 local tests on
Bun 1.4.4. Add one decisive test through the real Host with a scripted
model on a private loopback port. It must prove that setting the flag
changes the tools offered to the model, that the script reads a file,
that the model uses the result, and that the child exits. No live model
is needed for this proof.
