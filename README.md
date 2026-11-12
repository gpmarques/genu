# genu

genu runs one saved Conversation in a foreground terminal process. It starts with fresh genu state, not demo data. The implementation uses native Pi AI, pi-durable, and Chord. Full Product acceptance is not complete. See [current verification results](docs/plans/typescript-bun/verification.md#current-status).

## Run

Use Bun 1.4.4 for installation, checking, tests and the application. Make sure that `bun` on PATH selects that version, including child commands. Other versions are not verified. Install the locked dependencies locally, then start the terminal:

```sh
bun install --frozen-lockfile
bun run chat:resume:llama
```

The former Node 24 target was never verified. The active prerequisite is now Bun 1.4.4, not a claim that the old check passed. No runtime manager, automatic download or Node fallback is included. Bun uses the existing native SQLite adapter and saved format without conversion.

The command uses an existing localhost llama.cpp server. It does not start a server or download a model. Enter a message at `you>`. Use `/quit`, EOF, Ctrl+C, or SIGTERM to close the foreground host. Readable model thinking appears under `thinking>`. Answers appear under `agent>`, and native tool activity appears under `tool>`.

Root `bunfig.toml` disables Bun's automatic environment-file loading, including the outer script runner. The Host loads only optional `.env` from the working directory before importing environment-sensitive Modules. Existing shell variables win, including empty values. Dollar text stays literal. `.env.local` and mode-specific files are ignored. Missing `.env` is allowed; other loading errors fail startup without exposing its contents. When starting directly, also disable automatic loading:

```sh
bun --no-env-file src/chat.ts
```

From another working directory, keep that flag before the source path. The Host retains that directory as its cwd and settings location. Do not replace this command with `--env-file` or the old Node env-file flag. These environment variables control the existing behavior:

- `LLAMA_BASE_URL`: The OpenAI-compatible base URL, default `http://127.0.0.1:8080/v1`.
- `LLAMA_API_KEY`: The server key, when required. An absent or empty value uses the non-secret `genu-local-no-auth` placeholder. That placeholder cannot authenticate to a protected server.
- `CHAT_DATA_DIR`: The state directory. The default is `.genu` in this project, with database `state.sqlite`.
- `NO_COLOR`, `FORCE_COLOR`, `TERM`: Terminal color behavior. `NO_COLOR` takes precedence, and `FORCE_COLOR=0` disables color.

The model alias is `qwen3.5-0.8b-bf16`. Its declared context window is 16384, its maximum output is 2048 tokens, and `reasoning` is false. The host does not change generation settings to induce thinking. It never loads credential stores, and it keeps the runtime key out of saved agent configuration and diagnostics.

## Saved work and operating limits

Run only one genu instance per state directory. This is an operating precondition, not an enforced guarantee. There is no startup lock or automatic refusal of another process. Independent concurrent runtime owners are unsupported. Multiple logical Clients attached to one Application are different: they share one native Harness and store.

The default Conversation is native root ID 1. Its saved model, extension selection, and working directory remain authoritative on reopen. Opening checks their availability before progress starts. Reopen an idle Conversation to display only its latest successfully answered input once. Earlier messages and thinking remain in native context, not in terminal replay.

If work is unfinished, reopening enables native recovery without resubmitting the input. A model request can regenerate its answer. Exact-token continuation, identical wording, background execution after exit, and exactly-once tool effects are not promised. One automated Bun 1.4.4 run passed real recovery and follow-up after both SIGINT and SIGKILL. This does not identify the cause of the historical recovery stall or prove a fix.

The native read/write/edit/bash tools run with your local user permissions. NodeExecutionEnv is not an operating-system sandbox. Saved transcripts, arguments, tool output, and database files can contain private content. Use fresh test-owned workspaces for verification. Do not point genu at demo state or run two owners against one store.

## Client Interface

The Application is a deep Module: it hides native resource order, recovery, projection, and final reconciliation behind one small Interface. A Client attaches to an explicit Conversation, submits input, and detaches. Detach does not abort admitted input or close the Application. Only host closure closes the shared Harness and Storage.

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
const client = await app.attach(app.defaultConversationId, view => render(view), clientContext);
const result = await client.submit({ text, requestId }, waitContext);
await client.detach();
await app.close(cleanupContext);
```

Observers are synchronous, render-only, and non-reentrant. Each attachment receives an initial full snapshot before progress. Later views replace prior display state. Stream identity comes from the native generation task. Final identity comes from the persisted answer entry's `byTaskId`, never from text equality. Opaque or redacted thinking is not exposed.

Generate one UUID per input. Keep the exact text and busy policy if you explicitly retry that ID. Native deduplication does not compare reused content. Default busy behavior is native `followUp`; `steer` and `reject` retain their native meaning. Several inputs can share one answer. An `unanswered` receipt is not success.

An `AdmissionUncertain` error means that admission is unknown, not refused. Do not retry automatically. A wait failure after known admission includes the submission and request IDs. It cancels only that Client's wait. The `closed` promise distinguishes detach, observer failure, host closure, and failure. The foreground executable reports errors without printing potentially credential-bearing native messages.

## Automated verification

The default test command uses newly authored provider fixtures at the native Interface. It uses actual native MemoryStorage, SQLite, and coding tools. SQLite child-process checks wait for the prior host to exit before reopening. No default test calls an external model.

```sh
bun run typecheck
bun run test
```

The local TypeScript 6.0.3 compiler strictly checks all 11 production, test and fixture files and emits no files. The 64 default tests pass in both primary and isolated installations. `skipLibCheck` skips validation of all `.d.ts` files. This reviewed limitation avoids changing the native dependency graph for an absent optional Google MCP peer; it is not proof that every vendor declaration is sound. The migration verification includes real Genu/native call negative controls and a diagnostic-only check with that flag disabled. See [compiler policy](docs/plans/typescript-bun/declaration-policy-review.md) and [migration evidence](docs/plans/typescript-bun/verification.md).

Real acceptance is separate and explicitly calls the supplied localhost server. It retains timestamped evidence under `.test-output/acceptance-*`. It does not change the server. Missing prerequisites fail checks rather than count as skipped passes.

```sh
bun run test:acceptance
```

The automated acceptance checks cover P1 through P6, including graceful and abrupt interruption. Each interruption allows 60 seconds for setup, 150 seconds for recovery settlement and render, and a separate 150 seconds for follow-up readiness through render. Owned-process cleanup gets 15 seconds. These are test budgets, not production timeout policies.

Recovery diagnostics record native restore, generation request, HTTP response receipt, readable content, persisted settlement, and render. HTTP response receipt does not prove first body byte. HTTP task association applies only to demonstrably serial requests. Fixture success does not prove real model behavior. Manual real-TTY evidence is separate and mandatory.

The one full live selection recorded seven passes and one failure. Actual Terminal streaming and both real interruption/recovery/follow-up cases passed. P6 failed native-tool proof, so its file-byte and final-answer assertions were not reached. The cause is unknown, and a migration contribution is not ruled out. Manual TTY and full Product acceptance remain incomplete. See the [current evidence summary](docs/plans/typescript-bun/verification.md#current-status).

## Manual real-terminal procedure

No manual terminal evidence exists yet. Pipes, mock terminals, and automated assertions do not replace this procedure. Use a real interactive terminal with Bun 1.4.4 and the existing user-managed server. Keep the server configuration unchanged. Record the runtime, command, observations, outcome, and remaining failures in the plan verification file.

Export any nondefault server settings and required `LLAMA_API_KEY` before these commands. This fresh directory does not load the project's `.env`.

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

Direct dependencies are pinned to Pi AI, pi-durable, and Chord 1.2.0, plus `@inquirer/input` 5.1.7. Earendil Works packages declare MIT licensing. Inquirer includes an MIT license with copyright 2025 Simon Boudrias. Preserve the installed packages' applicable copyright and permission notices when redistributing them.

This is a newly authored native integration. It imports its own local dependencies. Demo modules, fixtures, tests, drivers, and prose were not copied or adapted. Demo behavior and the approved pinned-source evidence informed the requirements, not source reuse.
