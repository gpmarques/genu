# Genu

Genu is a terminal coding agent built on `pi-durable`. It can read and edit files, run shell commands, and pick up saved work.

- Work in several folders at once. Each workspace is a working folder with its own chats and at most one live chat window.
- Return to a saved chat and recover an interrupted reply without sending the prompt again.
- Search saved prompts and replies across workspaces. Use the Pi-style picker to choose a chat by title or folder.
- Codemode lets the model write JavaScript that calls Genu's tools. Genu shows the script and tool steps as they run.

```mermaid
flowchart LR
    Terminal -->|opens| Genu
    Genu -->|runs| Runtime["pi-durable"]
    Runtime -->|calls| Model
    Runtime -->|calls| Tools
    Runtime -->|saves| SQLite
    Genu -->|queries| Search
    Search -->|reads| SQLite
```

The terminal shows replies and tool activity. Genu chooses a workspace, and `pi-durable` runs and recovers its work. The model generates replies and can request tools. The tools act with your user permissions. Search reads local SQLite databases without starting the model.

## Quickstart

With Bun 1.4.4 on your `PATH`, run these commands from the Genu checkout:

```sh
./install.sh
export PATH="$HOME/.local/bin:$PATH"
genu --help
```

The installer copies the app to `$HOME/.local/share/genu` and installs the dependencies pinned in `bun.lock`. It leaves existing model configuration and chats alone. Keep `$HOME/.local/bin` on your `PATH` in each terminal.

## Connect a model

Open `$HOME/.config/genu/models.json`. Genu uses this model catalog across workspaces. The installer copies the example there only if the file is absent.

The example needs a running service with an OpenAI-compatible Chat Completions endpoint. Genu does not start the service.

1. Set a model entry's `id`, `baseUrl`, `contextWindow`, and `maxTokens` to match your service.
2. Set `default.provider` and `default.modelId` to that entry's exact `provider` and `id`.
3. If the service needs an API key, set `apiKeyEnv` in the provider entry. Export the key in the named variable, not in the catalog.

For a service at `http://127.0.0.1:8080/v1/chat/completions`, use `http://127.0.0.1:8080/v1` as `baseUrl`. If you set `LLAMA_BASE_URL`, the example uses it instead.

Set `GENU_MODELS_FILE` to use a different catalog. Genu resolves relative paths from the folder where you launch it. Keep the exact provider and model IDs for existing chats in the catalog. A new default applies only to new chats.

## Use Genu

```sh
cd /path/to/project
genu
genu chats
genu chats --all "draft release"
genu --resume "draft release"
```

Type a message at `you>`. Type `/help` for chat commands or `/quit` to exit. In an interactive terminal, Genu shows a notice when it waits for a summary of older messages before replying.

Codemode is on by default. To turn it off for one run, use `GENU_CODEMODE=0 genu`. The model can still call tools directly. Saved tool choices still apply.

`genu chats` lists the current workspace. Add `--all` to include all workspaces. Search ignores case and matches titles, folders, saved prompts, and completed replies. It excludes deleted chats, hidden reasoning, and raw tool records. Put `--` before a search that starts with a dash.

`genu --resume` opens the picker in an interactive terminal. Type to filter by title or folder. Press Tab to switch between the current workspace and all workspaces. Use Up and Down to move, Enter to open, or Esc to leave. A chosen chat opens in its saved workspace with its saved model.

## Saved work

Run `genu` again in the same folder to reopen its last selected chat. If you interrupted a reply, wait for recovery and do not resend the prompt. Genu can generate the reply again. If Genu confirms a tool call was interrupted during recovery, it warns that it cannot confirm what changed. It does not keep running after you exit or recover other workspaces in that window. Use the same Codemode setting when you reopen unfinished work.

Installed chats live under `$HOME/.local/state/genu/workspaces`, one SQLite store per physical folder. If Genu reports an unsafe store path or a different saved folder, leave the files unchanged. Do not link stores together or point a source launch at an installed store.

## Run from source

From the checkout, prepare a separate catalog, then edit it as in [Connect a model](#connect-a-model):

```sh
bun install --frozen-lockfile
mkdir -p .genu
cp -n models.example.json .genu/models.json
# Edit .genu/models.json before launching.
bun run chat:resume:llama
```

From another folder, use `bun --no-env-file --no-install /path/to/genu/src/chat.ts`. The source launch reads the optional `.env` in the launch folder, and shell variables take precedence. It resolves `GENU_MODELS_FILE` or the default `.genu/models.json` from that folder. It saves to `.genu/state.sqlite` in the checkout unless you set `CHAT_DATA_DIR`. Run only one source instance per state directory. For old chats saved with the `llama` provider, keep `llama` and the saved model ID in the catalog.

Installed Genu does not read a project `.env`, use `CHAT_DATA_DIR`, or open or move source chats.

For contributor checks, run `bun run typecheck` and `bun run test`. The checkout also contains the [terminal design](docs/plans/terminal-experience/03-program-design.md), [terminal verification](docs/plans/terminal-experience/00-status.md), [Codemode details](docs/plans/codemode/00-status.md), and [model and recovery verification](docs/plans/conversations-models/verification.md).
