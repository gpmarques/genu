# Architecture: TypeScript + Bun migration

Gate 2: **PASS on parent self-review under the user's delegated approval protocol**. The parent checked the proposal against approved Product scope and inspected the nine-case saved launch results. This is architecture readiness, not migration execution proof. Gate 3 and the slice plan remain separate checkpoints.

## Fit

Keep exactly three production Modules. A Module contains an Interface and its Implementation. The Application retains `attach` and `close`; each Client retains `submit` and `detach`. The default Conversation identity stays unchanged.

- **Host**: settings, native composition, Storage ownership transfer, Terminal invocation, and final shutdown. Optional environment loading moves here, before environment-sensitive imports.
- **Application**: the same deep Module for native Harness ownership, recovery, Clients, projection, receipt reconciliation, and cleanup. TypeScript describes its existing Interface rather than adding wrappers.
- **Terminal**: the same Client for input, rendering, display state, signals, and borrowed streams. It receives no Harness or Storage handle.

The native Harness remains the only execution owner. Preserve private cancellation scopes, admitted-input survival, task-based answer identity, serialized observation, callback draining, native execution joining, and environment cleanup order. Preserve the late-output-error guard without ending borrowed output or waiting for blocked callbacks. No startup-lock work, second execution loop, loader Module, or new Client is included.

## Runtime and developer commands

Choose **Bun 1.4.4** as the sole validated application and test runtime. It passed all 46 unchanged offline checks and the native SQLite probes. Bun 1.3.10 is not supported. Later releases need verification rather than an assumed compatibility claim.

For evidence references, `<verified-bun>` means the checksum-verified Bun 1.4.4 executable recorded in `.test-output/typescript-bun-newer-21XpkUWY/`; its machine-specific path remains in ignored evidence. The global installation remains unchanged. The commands below target the completed migration; they are not active yet. They require `bun` on the caller's PATH to select 1.4.4. Selecting only the outer executable is insufficient if a package script resolves another `bun` from PATH. Synthetic checks used the explicit verified executable and its directory first in the child PATH, without changing global configuration.

```sh
bun install --frozen-lockfile
bun run typecheck
bun run test
bun run chat:resume:llama
# Separate live acceptance, not part of default verification:
bun run test:acceptance
```

Retain the existing chat script name. Scripts explicitly execute Bun, not `node`, `npm`, or an executable's Node shebang. Keep explicit offline test filenames. Keep live acceptance separately selected. Do not translate `node --test` or `--test-concurrency=1` blindly. The existing top-level checks remain serial without opting into Bun concurrency.

Replace the active Node 24 prerequisite with an explicit Bun 1.4.4 prerequisite. Check `process.versions.bun`, not the Node version that Bun reports. Keep the historical facts: Node 24 was not verified, Node 25 passed the original baseline, and neither result is a Bun acceptance result. This replaces the active runtime policy; it does not skip a failed check or claim Node 24 passed. Retire active Node/npm setup instructions and `.nvmrc` without removing their recorded history. No dual-runtime framework, provisioning wrapper, or version manager is added.

## Environment loading and initialization order

Add a project-root `bunfig.toml` containing the native top-level setting `env = false`. This prevents automatic environment-file loading in the outer runner as well as direct project startup. Retain `--no-env-file` in inner application/test/check commands. Direct startup uses:

```sh
bun --no-env-file src/chat.ts
```

When starting from another working directory, keep that flag before the source path. The project configuration is not assumed to apply outside the project. Do not use `--env-file` or the ignored Node `--env-file-if-exists` flag as a substitute. Explicit user overrides or an unrelated wrapper that preloads environment files are outside these launch commands.

The Host loads only `.env` from the launch working directory with native `process.loadEnvFile()`. Package scripts run from the project, so this is the existing project-local settings file. The Host does not change directories. Existing shell variables win, including empty strings. Dollar text remains literal. `.env.local` and mode-specific files are ignored. Only `ENOENT` means optional absence. Other loading errors fail startup before application resources or model work, through sanitized host error reporting. Do not print file contents or native credential-bearing error text.

After loading, the Host dynamically imports its environment-sensitive dependencies, including Application and Terminal. Static imports of those dependencies would execute before a top-level loader call. Built-in imports and erased type imports do not require another loader layer. The explicit acceptance entry also loads its optional settings before sensitive initialization; its fixture children inherit that environment. Default offline tests do not load `.env`.

This changes initialization order, not the Application Interface. Native providers, model settings, credential handling, and resource ownership remain unchanged.

## Data and call flow

Keep native `openNodeSqliteStorage` and the current SQLite format. Bun 1.4.4 implements the required `node:sqlite` operations. No Bun-specific storage adapter, database conversion, alternate backend, or deletion of existing state is needed.

Keep the project-relative default state directory, `CHAT_DATA_DIR` resolution, database filename, root Conversation ID, saved model/extension selection, and saved working directory. Reopen must not overwrite saved configuration or resubmit unfinished input. One running runtime owner per store remains an operating precondition, not an enforced lock.

Startup order is: disable automatic environment loading before entry execution; load optional settings; import dependencies; compose Models/Registry; open native Storage; transfer ownership to Application; validate saved configuration; attach initial observation; enable native progress; run Terminal. Exit still detaches the Client, drains observation, joins Harness work, and cleans execution environments. Preserve partial-open cleanup and independent cleanup errors.

## Dependencies and tooling

Keep Pi AI, pi-durable, and Chord at 1.2.0 and Inquirer at 5.1.7. Preserve the locked native dependency graph rather than using migration as an upgrade. Keep ESM and the working `node:test`, `node:assert`, and `node:sqlite` Interfaces.

Add a project-local TypeScript checker and explicit `@types/node` declarations. The native packages already supply declarations. No proposed application API requires Bun-specific types, so do not add `@types/bun`. Use `process.versions.bun` for runtime identification. No Biome, test framework, dotenv package, or runtime dependency is justified.

The checker command explicitly runs the installed compiler with Bun, for example `bun --no-env-file --no-install ./node_modules/typescript/bin/tsc --noEmit`. Do not use `bunx tsc` or depend on a Node shebang. A missing compiler must fail, not install another package. Compiler version, declaration version, and exact compiler options belong to Gate 3. Require strict checking of production code, tests, and fixtures, with no emitted build tree or generated runtime layer.

Use Bun's normal package-manager commands to establish `bun.lock` from the existing dependency graph, then verify frozen installs. Retire the npm lock after that verification, rather than maintaining two authoritative locks. No installation or lock change occurred at this gate.

## External configuration

No new endpoint or hosted process. Retain the user-managed model server and existing model configuration. Keep `LLAMA_BASE_URL`, `LLAMA_API_KEY`, `CHAT_DATA_DIR`, `NO_COLOR`, `FORCE_COLOR`, and `TERM`, with their current meanings and precedence. Keep credentials in runtime configuration, not saved agent configuration or diagnostics. Native tools retain local-user permissions, not sandbox guarantees.

## Required migration verification

- Preserve all 46 behavioral checks, including simulated Inquirer, late EPIPE, blocked output, shared Clients, native tools, SQLite close/crash/reopen, and recovery receipts. Keep their deadlines and assertions.
- Add a positive Bun baseline check and reject Node or the unsupported Bun version. Update the explicit acceptance prerequisite rather than skipping it.
- Check launch settings through the actual migrated package command and direct command: shell/empty-value precedence, literal dollars, ignored extra files, optional absence, real loading errors, and import-time visibility. Check the selected runtime in children and preserve working directories.
- Before replacing the baseline JavaScript files, create fresh test-owned saved state with the existing Node baseline fixture. Record runtime/source identity and confirmed process exit. Reopen that state with migrated Bun to verify IDs, saved cwd/configuration, latest-answer replay, context, and unfinished-input recovery without resubmission. This is migration evidence, not a second supported production runtime or a Node 24 pass. Do not use a user store or open two owners concurrently.
- Require zero type errors and a frozen Bun install. Update fixture URLs, inline child imports, command launchers, documentation, and runtime assertions together. Existing source behavior must not disappear during extension changes.
- Keep live acceptance and manual real-TTY evidence separate. P6 remains inconsistent, real recovery acceptance is incomplete, and the old stall has no verified cause or fix. Do not weaken checks or attribute these existing failures to migration.

## Alternatives and evidence

Prefer native configuration plus direct Host loading over a preload/loader Module: deleting a loader Module would leave forwarding, while the Host already owns startup settings. Prefer the existing native SQLite adapter and `node:test` over a storage bridge or framework rewrite because the selected Bun release passed the unchanged checks. Prefer a local explicit compiler entry over executable discovery or automatic downloads.

Tagged Bun sources are from `bun-v1.4.4`, not current main. Local copies are in `.test-output/typescript-bun-architecture-env-tZ9I2yDT/`: `bunfig.mdx` (Runtime / env and bun run), `environment-variables.mdx` (Disabling automatic loading), and `run.mdx` (runtime execution and `--no-install`). Upstream paths are `docs/runtime/bunfig.mdx`, `docs/runtime/environment-variables.mdx`, and `docs/snippets/cli/run.mdx` in the Bun repository at that tag.

The same evidence directory contains `launch-unfinished-results.json` and per-case stdout/stderr. Nine unfinished cases completed with their expected outcomes: configured direct/outer startup, shell precedence, optional absence, a real `EISDIR` startup failure, static-versus-dynamic import timing, startup from a foreign cwd, missing-local-compiler failure, and explicit compiler-runtime routing. Each child was bounded to five seconds. The compiler routing fixture is not TypeScript and proves no actual type-check result.

The earlier control's assertion failed because its simple inner-flag launch did **not** reproduce outer environment pollution. Preserve `launch-probes.stdout` and `.stderr`; do not claim that control proved a leak. It stopped before the other cases. The continuation ran only those unexecuted cases. The chosen configuration does not rely on that control behaving unsafely: configured outer and direct startup both proved the required settings and import order.

Native/runtime evidence remains `.test-output/typescript-bun-newer-21XpkUWY/`: official release metadata/checksum, tagged compatibility documentation, native Storage probes, `offline-tests.stderr` (46 passed), and runtime audit. This gate did not repeat that suite or run live requests.

## Self-review and remaining risks

Author self-review and parent self-review: **PASS for architecture readiness**, against [approved Product](01-product.md). The parent inspected `launch-unfinished-results.json`: literal values and shell/empty-value precedence were preserved, optional absence continued, `EISDIR` stopped before imports, static imports demonstrated the timing hazard, and explicit checker routing used Bun. The fake checker did not establish an actual type-check pass. The failed initial control remains a recorded failed assumption, not evidence of outer-runner pollution. The proposal preserves terminal behavior, settings meaning, saved work, all 46 checks, and lifecycle protections. It selects one supported runtime, keeps the three Modules, and adds only native environment configuration plus development checking. No project production/test/configuration Implementation was written.

Remaining proof belongs to implementation: actual TypeScript checking, lock reproducibility, tests against the migrated entrypoints, Node-produced state compatibility, and explicit Bun runtime enforcement. Bun provisioning is a documented prerequisite, not performed here. Permission-denied loading was not separately probed; the chosen error rule ignores only `ENOENT`, and the directory-error probe proved a real failure stops imports. Explicit environment overrides can bypass the documented command contract. Live Product acceptance remains incomplete.
