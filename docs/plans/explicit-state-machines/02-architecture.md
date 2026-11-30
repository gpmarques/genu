# Architecture: Explicit state machines

## Fit

Keep the existing modules and the interfaces they present to callers.
Each module must say which states it can be in and which events move it
between those states. A new type name alone does not make the rules
explicit.

| Owner | Rules to bring together |
| --- | --- |
| Host in `src/chat.ts` | Startup, transfer of database ownership, one close operation, and errors reported at exit. |
| Application in `src/application.ts` | Paused startup, recovery, fatal errors, and shutdown; saved chat selection, titles and deletion; the queue for changes, reservations while opening a chat, and the outcome of each change. |
| Client in `src/application.ts` | A chat's update subscription from preparation to close; which live update or saved answer to show; sending a question, waiting for its result, and separating a stopped wait from a committed submission. |
| Terminal in `src/terminal.ts` | Which chat's updates can print, when to offer the next prompt, interactive and piped input, delete confirmation, display progress, and normal or interrupted stop. |
| Writer in `src/terminal.ts` | Accepting or draining output, cancellation, and retiring a write that is still in progress. |

Keep the environment map and the counts that protect chats from deletion
as data in their owning module. Name their rules there. They do not
need their own public interfaces. Keep caches of problems and answers
with the workflows that use them. Keep tasks, receipts, retry
deduplication, and model/tool execution in pi-durable. Genu owns when
to resume and what to show, not the engine's internal rules.

## Endpoints

None. Keep the CLI and the Application and Client interfaces unchanged.

## Data

No schema or format changes. Keep SQLite data, the conversation
document, saved agent settings, and native receipt identities. Existing
stores must still open. Do not copy data into a new representation of
the engine's state.

## Flow

On startup, Host hands the database to Application. Application
validates the saved selection and unfinished work before it dispatches
anything. After the first successful chat update, it resumes the
original work, including work in chats that are not selected
(`src/chat.ts:163–222`, `src/application.ts:187–228,274–315,581–589`).

For an ordinary question, Client admits it, waits outside the queue
for its result, and reconciles the result with live updates. If the
caller cancels the wait, work already admitted stays admitted. For
a chat change, Application keeps actual writes in order even if a
caller stops waiting. It prepares the replacement without showing it,
saves the selection, stops and joins the old Client, then publishes the
replacement. Terminal changes which updates it accepts on that first
publication. A partial or uncertain write must not look like a rollback
(`src/application.ts:233–257,352–511,675–731`,
`src/terminal.ts:198–231,336–355`).

For shutdown, seal admission and disable updates before joining work.
Start closing the engine before waiting for jobs that depend on its
close. Terminal can drain queued output while the engine closes. On
interrupt it must not wait for a blocked write to borrowed stdout
(`src/application.ts:733–756,777–799`, `src/terminal.ts:17–72,368–393`).

## External

No new dependencies, settings, or remote calls. Bun remains 1.4.4.
Keep pi-durable, SQLite, Inquirer, and readline behind the current
interfaces. Tests already use real local stores and scripted providers
instead of a live model.

## Alternatives

Rename the flags only: less code changes, but the next-state rules
would still live in several places. Keep the rules with each existing
owner: callers learn nothing new, and the tests still use the same
interfaces. A shared state runner or a new adapter would add another
place to read without replacing the work each owner must do. Do not add
one. Extract a module only if removing it would spread its rules back
across multiple callers.

## Baseline and proof

The frozen install succeeded from `e73d85a` with Bun 1.4.4. It left the
manifest and lockfile unchanged. On 2026-11-29,
`bun --no-env-file run typecheck` passed and
`bun --no-env-file run test` passed 140 tests with no failures. This is
the four-file suite that does not use a live model.

Compare the same checks after each slice. Use the existing Application,
Terminal, and CLI test interfaces to check write order, interruption and
reopen, stale updates, piped input, and shutdown. Use saved state and
observed events, not raw database bytes or elapsed time. Do not add an
interface only for tests. Manual terminal checks and live-provider
acceptance have not run. Do not run live-provider tests without approval.
