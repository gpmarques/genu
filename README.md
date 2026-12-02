# genu

genu keeps saved Conversations in one database and opens one in a foreground terminal process. It starts with fresh genu state, not demo data. The implementation uses native Pi AI, pi-durable, and Chord. Full Product acceptance is not complete. See [current verification results](docs/plans/conversations-models/verification.md).

## Run

Use Bun 1.4.4 for installation, checking, tests and the application. Make sure that `bun` on PATH selects that version, including child commands. Other versions are not verified. Install the locked dependencies locally. Before starting, prepare a model catalog (a file with explicit model descriptions):

```sh
bun install --frozen-lockfile
mkdir -p .genu
cp -n models.example.json .genu/models.json
# Edit .genu/models.json with verified model IDs and capabilities before starting.
bun run chat:resume:llama
```

The copy command does not replace an existing catalog. If it exists, edit it and keep all saved provider/model pairs declared. The Host loads the catalog once at startup. Restart genu after changing the catalog or its mapped environment values. Existing Conversations keep their saved model and working directory.

The former Node 24 target was never verified. The active prerequisite is now Bun 1.4.4, not a claim that the old check passed. No runtime manager, automatic download or Node fallback is included. Bun uses the existing native SQLite adapter and saved format without conversion.

The example uses an existing localhost Completions service. Its IDs and capabilities are illustrative, not detected server facts. The command uses your declared default. It does not start a server, query its model list, or download a model. Enter a message at `you>`. Use `/quit`, EOF, Ctrl+C, or SIGTERM to close the foreground host. Readable model thinking appears under `thinking>`. Answers appear under `agent>`, and native tool activity appears under `tool>`.

Root `bunfig.toml` disables Bun's automatic environment-file loading, including the outer script runner. The Host loads only optional `.env` from the working directory before importing environment-sensitive Modules. Existing shell variables win, including empty values. Dollar text stays literal. `.env.local` and mode-specific files are ignored. Missing `.env` is allowed; other loading errors fail startup without exposing its contents. When starting directly, also disable automatic loading:

```sh
bun --no-env-file --no-install src/chat.ts
```

From another working directory, keep that flag before the source path. The Host retains that directory as its cwd and settings location. Do not replace this command with `--env-file` or the old Node env-file flag. These environment variables control the existing behavior:

- `GENU_MODELS_FILE`: The catalog path. The default is `.genu/models.json` relative to the launch working directory. Relative overrides use that same directory. `CHAT_DATA_DIR` does not change this lookup.
- `LLAMA_BASE_URL`: Used only by a provider that declares `baseUrlEnv: "LLAMA_BASE_URL"`. An absent variable uses each descriptor URL. An empty or invalid override fails startup.
- `LLAMA_API_KEY`: Used only by a provider that declares `apiKeyEnv: "LLAMA_API_KEY"`. A declared key must be nonempty. `apiKeyEnv: null` explicitly uses a keyless placeholder and ignores ambient keys.
- `GENU_CODEMODE`: Set to `1` in the shell or in the launch directory's `.env` to enable Codemode. Any other value leaves it off.
- `CHAT_DATA_DIR`: The state directory. The default is `.genu` in this project, with database `state.sqlite`.
- `NO_COLOR`, `FORCE_COLOR`, `TERM`: Terminal color behavior. `NO_COLOR` takes precedence, and `FORCE_COLOR=0` disables color.

Keep exact provider/model pairs for every saved Conversation in the catalog. For older genu data, declare the exact legacy provider ID `llama` and the saved model ID yourself. Do not rename that pair to the example's `local` identity. Genu never inserts a compatibility alias, rewrites an older agent, or substitutes the default for a missing saved model. A changed default applies only to new Conversations, including fresh state. Existing Conversations keep their saved model, working directory, and other agent configuration.

Custom descriptors support exactly `openai-completions`. Declare ID, name, provider, API, URL, input capabilities, reasoning, context/output limits, and all four cost fields. The example shows the complete shape. Unknown fields, headers, compatibility overrides, duplicate pairs, invalid URLs, and invalid limits fail before the store opens. Descriptors are operator-supplied metadata, not compatibility proof.

Optional `builtinProviders` accepts only `openai`, `anthropic`, and `openrouter`. Enable each explicitly and supply its corresponding `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, or `OPENROUTER_API_KEY`. Native OpenAI uses Responses, not local Completions. No built-in is enabled by default. Native model catalogs stay offline. No global credential files, OAuth, executable credentials, ambient federation, or discovery are used. Credentials stay runtime-only, outside the JSON file and saved agent. Errors do not print raw native causes or secrets.

## Codemode

Codemode lets the model write JavaScript that calls Genu's existing tools. To enable it for a run, start Genu with `GENU_CODEMODE=1 bun run chat:resume:llama`. The model can still call the tools directly. The script runs in QuickJS with a 256 MiB heap limit and no extra model helpers.

The script can call `read`, `write`, `edit`, and `bash` with your usual local user permissions. The sandbox limits the script itself. It does not restrict the files or commands that these tools can access.

The terminal shows the program under `codemode>`, with indented tool steps and live progress. It shows the script result before the model reply. Fast tools can show only their final status. The terminal limits long text, escapes control characters, and does not open saved output files.

If work is unfinished, restart with the same Codemode setting and runtime versions. Genu uses native recovery and does not resubmit the input.

## Saved Conversations

Use these commands at an idle `you>` prompt:

| Command | Result |
| --- | --- |
| `/new [title]` | Create and open an empty Conversation with the configured default model and launch working directory. Omitted or blank title means `Untitled`. |
| `/list` | Show available IDs, titles, the current Conversation, and current problems. |
| `/open <id>` | Open a saved Conversation and replay only its latest successful answer once. Keep its saved context for follow-up. |
| `/rename <id> <title>` | Change only the title. Keep history, model, working directory, and startup selection. |
| `/delete <id>` | Request logical deletion after the checks and exact confirmation below. |
| `/quit` | Close the foreground Host. |

IDs are stable native identities, not list positions or consecutive numbers. Titles can repeat. Rename requires a nonempty single-line title and trims outer whitespace. Control and direction characters are not allowed. Unknown slash commands and management text stay local. They never become model input. Commands are not accepted during generation or unfinished startup recovery.

Successful create or open saves the next startup selection. A viewer attachment alone does not change it. Each Client keeps its own current Conversation, so another Client can change startup selection without switching it. Fresh state starts at root ID 1, but later startup can select another ID. An empty Conversation displays no invented answer.

Logical deletion removes a Conversation from normal use. It does not erase its title, history, model configuration, or native records. Do not use it to remove private data. There is no restore command or physical erasure feature. Forks keep their native parent history after the parent leaves normal use.

Deletion refuses the requesting Client's current Conversation, the saved startup selection, attached or opening Conversations, and task-owned, missing, or already deleted targets. It also refuses deletion while any task or queued/placed submission remains unfinished anywhere in the store. Select another Conversation first, detach other viewers, and let unfinished work settle. Selection does not cancel other saved work.

Before deletion, the terminal shows a warning such as:

> Logical delete Conversation 42 "Notes"? It will leave normal use. Its title and history remain in saved data. This does not erase data. Type DELETE 42 to confirm, or press Enter to cancel.

Type the exact `DELETE <id>` text. Empty or wrong input, EOF, and interrupt cancel without deleting. Confirmation holds no admission turn. After confirmation, Application repeats the title, membership, lifetime, attachment, startup selection, and whole-store work checks. A changed title requires a new confirmation. Success states that the title and history remain in saved data.

## Saved work and operating limits

Run only one genu instance per state directory. This is an operating precondition, not an enforced guarantee. There is no startup lock or automatic refusal of another process. Independent concurrent runtime owners are unsupported. Multiple logical Clients attached to one Application are different: they share one native Harness and store.

Logical deletion assumes Genu's fixed native tools and extensions, a healthy sole owner, no escaped native handles, and no registry mutation. Codemode leaves the unfinished-work checks unchanged. The check is not universal native quiescence. Custom tasks can retain work after a terminal commit and invalidate it. A host with such tasks must not use this deletion guarantee without a separate review.

Fresh state uses native root ID 1. Later startup follows the saved nondeleted selection, even when root leaves normal use. Each saved model, extension/tool selection, and working directory remains authoritative on reopen. Startup checks the selected Conversation and every Conversation with recovering work before dispatch. A missing saved reference fails without substitution, history erasure, or input resubmission. Paused native opening can still update task bookkeeping or retain an interrupted partial answer. Reopen an idle Conversation to display only its latest successfully answered input once. Earlier messages and thinking remain in native context, not in terminal replay.

If work is unfinished, reopening enables native recovery without resubmitting the input. A model request can regenerate its answer. Exact-token continuation, identical wording, background execution after exit, and exactly-once tool effects are not promised. One automated Bun 1.4.4 run passed real recovery and follow-up after both SIGINT and SIGKILL. This does not identify the cause of the historical recovery stall or prove a fix.

The native read/write/edit/bash tools run with your local user permissions. NodeExecutionEnv is not an operating-system sandbox. Saved transcripts, arguments, tool output, and database files can contain private content. Use fresh test-owned workspaces for verification. Do not point genu at demo state or run two owners against one store.

## Client Interface

The Application is a deep Module: it hides native resource order, recovery, projection, and final reconciliation behind one small Interface. A Client attaches to an explicit Conversation, manages titles and availability, submits input, and detaches. Create/open return a replacement Client. The replacement keeps the original borrowed lifetime, separate from the command wait and old attachment scope. Detach does not abort admitted input or close the Application. Only host closure closes the shared Harness and Storage.

```text
src/chat.ts           Host configuration and final shutdown
    ↓
src/application.ts    Native composition and shared Client coordination
    ↑
src/terminal.ts       Input, rendering, and per-Client display state
```

Host-only construction transfers Storage ownership, even when opening fails. Models and Registry remain host-owned. The selected native MemoryStorage and Node SQLite implementations support repeat-safe close. Caller Contexts are borrowed. Private attachment and wait children provide isolated cancellation.

```js
const app = await openApplication({ models, registry, storage, agent }, hostContext);
let client = await app.attach(app.defaultConversationId, view => render(view), clientContext);
client = await client.create('Notes', view => render(view), waitContext);
await client.rename(client.conversationId, 'Work notes', waitContext);
const result = await client.submit({ text, requestId }, waitContext);
await client.detach();
await app.close(cleanupContext);
```

`defaultConversationId` is the latest settled startup selection, not every Client's current ID. `View.conversation` supplies the observed ID and title. `list()` marks current relative to the requesting Client. `delete()` takes the exact ID/title returned by listing and repeats its safety checks after confirmation.

Metadata and input admission share one private admission turn. That turn releases before model completion. Cancelling a wait does not undo an admitted native commit. Management failures report whether mutation is absent, committed, or uncertain. Do not retry uncertain mutations automatically or reuse a sealed source after committed/uncertain handover. The foreground Host stops truthfully instead of claiming rollback.

Observers are synchronous, render-only, and non-reentrant. Each attachment receives an initial full snapshot before progress. Later views replace prior display state. Stream identity comes from the native generation task. Final identity comes from the persisted answer entry's `byTaskId`, never from text equality. Opaque or redacted thinking is not exposed.

Generate one UUID per input. Keep the exact text and busy policy if you explicitly retry that ID. Native deduplication does not compare reused content. Default busy behavior is native `followUp`; `steer` and `reject` retain their native meaning. Several inputs can share one answer. An `unanswered` receipt is not success.

An `AdmissionUncertain` error means that admission is unknown, not refused. Do not retry automatically. A wait failure after known admission includes the submission and request IDs. It cancels only that Client's wait. The `closed` promise distinguishes detach, observer failure, host closure, and failure. The foreground executable reports errors without printing potentially credential-bearing native messages.

## Automated verification

The default test command uses newly authored provider fixtures at the native Interface. It uses actual native MemoryStorage, SQLite, and coding tools. SQLite child-process checks wait for the prior host to exit before reopening. No default test calls an external model.

```sh
bun run typecheck
bun run test
```

The local TypeScript 6.0.3 compiler strictly checks all 12 production, test and fixture files and emits no files. The current default suite has 150 cases across Application, Terminal, Host, and Runner. The seven focused Codemode terminal tests passed. They cover live output, recovery of saved results, and calls to unavailable tools. Three CLI cases use a private loopback model adapter. They cover a direct read by default, a scripted read when Codemode is enabled, and SIGINT during a synchronous QuickJS search. Both read cases send `/quit` without closing stdin. The active cancellation case has a 4-second exit deadline.

A temporary shutdown probe on macOS with Bun 1.4.4 enlarged a Terminal write to 1 MiB. It started reading from the pipe 100 ms after SIGINT and read once per millisecond. Immediate exit delivered 8,151 of 1,048,576 bytes. With no fallback, the active worker kept the process alive past the test deadline. With the 500 ms fallback after cleanup, the slow reader received all 1,048,576 bytes. When the reader stayed blocked until exit, Genu still exited with status 0 and delivered only the 8,151 bytes already in the pipe.

The [test audit results](docs/plans/test-audit/results.md) record the two removals and pending preservation review. All three slices passed fresh independent review and parent acceptance under delegated authority. Fresh S3 reviewer `genu-s3-fresh-review` returned APPROVE with no findings. Its strict check and all 142 default cases passed once. The count retains the accepted 111-case S2 baseline and adds 15 Application cases and 16 Terminal cases. One old negative command input now uses malformed rename syntax because valid rename is part of S3. Its assertions and deadlines remain unchanged. This accepts the feature/offline milestone, not full original Product acceptance. See [Conversation verification](docs/plans/conversations-models/verification.md) for the checks and review boundary, separate from the older migration result. `skipLibCheck` skips validation of all `.d.ts` files. This reviewed limitation avoids changing the native dependency graph for an absent optional Google MCP peer; it is not proof that every vendor declaration is sound. The migration verification includes real Genu/native call negative controls and a diagnostic-only check with that flag disabled. See [compiler policy](docs/plans/typescript-bun/declaration-policy-review.md) and [migration evidence](docs/plans/typescript-bun/verification.md).

Real acceptance is separate and explicitly calls the supplied localhost server. It retains timestamped evidence under `.test-output/acceptance-*`. It does not change the server. Missing prerequisites fail checks rather than count as skipped passes.

```sh
bun run test:acceptance
```

The automated acceptance checks cover P1 through P6, including graceful and abrupt interruption. Each interruption allows 60 seconds for setup, 150 seconds for recovery settlement and render, and a separate 150 seconds for follow-up readiness through render. Owned-process cleanup gets 15 seconds. These are test budgets, not production timeout policies.

Recovery diagnostics record native restore, generation request, HTTP response receipt, readable content, persisted settlement, and render. HTTP response receipt does not prove first body byte. HTTP task association applies only to demonstrably serial requests. Fixture success does not prove real model behavior. Manual real-TTY evidence is separate and mandatory.

The one full live selection recorded seven passes and one failure. Actual Terminal streaming and both real interruption/recovery/follow-up cases passed. P6 failed native-tool proof, so its file-byte and final-answer assertions were not reached. The cause is unknown, and a migration contribution is not ruled out. Manual TTY and full Product acceptance remain incomplete. See the [current evidence summary](docs/plans/typescript-bun/verification.md#current-status).

## Manual real-terminal procedure

No manual terminal evidence exists yet. Pipes, mock terminals, and automated assertions do not replace this procedure. Use a real interactive terminal with Bun 1.4.4 and the existing user-managed server. Keep the server configuration unchanged. Record the runtime, command, observations, outcome, and remaining failures in the plan verification file.

Prepare a catalog with verified IDs and capabilities before this procedure. Declare any required endpoint/key environment mappings in it. Export the absolute catalog path as `GENU_MODELS_FILE`, plus any mapped variables. This fresh directory does not load the project's `.env`.

From the genu project, make a fresh workspace and start the terminal there:

```sh
project="$PWD"
mkdir -p "$project/.test-output"
workspace="$(mktemp -d "$project/.test-output/manual-XXXXXX")"
cd "$workspace"
CHAT_DATA_DIR="$workspace/state" bun --no-env-file "$project/src/chat.ts"
```

1. Enter a message that produces readable thinking and a multi-sentence answer.
2. Observe at least two growing thinking updates before the answer, then at least two growing answer updates before completion.
3. Make sure that `you>`, `thinking>`, and `agent>` appear correctly without a duplicated final answer.
4. Complete three distinct turns, then enter `/quit`.
5. Make sure that the shell cursor, echo, and input work normally after exit.
6. Reopen with the same command and state directory.
7. Make sure that only the latest completed answer appears once, without old messages or thinking.
8. Send a context-dependent follow-up and make sure that it completes.
9. At an empty prompt, press Ctrl+C and make sure that the shell returns normally.
10. Reopen and request native write/read/edit/bash operations only on `marker.txt` inside this fresh workspace.
11. Make sure that the tool results and file contents match the request.
12. Quit normally and record terminal restoration.

If thinking is absent or appears only as one completed block, do not mark the streaming requirement passed. If any check fails, preserve its evidence. The automated recovery checks separately require successful follow-up after both graceful and abrupt interruption. Do not accept v1 until those checks, the Bun runtime prerequisite, manual terminal evidence, and independent review all pass.

## Dependency provenance

Direct dependencies are pinned to Pi AI, pi-durable, and Chord 1.2.0, plus `@earendil-works/pi-codemode` 1.5.0 and `@inquirer/input` 5.1.7. Earendil Works packages declare MIT licensing. Inquirer includes an MIT license with copyright 2025 Simon Boudrias. Preserve the installed packages' applicable copyright and permission notices when redistributing them.

This is a newly authored native integration. It imports its own local dependencies. Demo modules, fixtures, tests, drivers, and prose were not copied or adapted. Demo behavior and the approved pinned-source evidence informed the requirements, not source reuse.
