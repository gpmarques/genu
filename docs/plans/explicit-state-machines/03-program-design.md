# Program design: Explicit state machines

## Files

- `src/application.ts`: Application lifecycle, saved changes, Client
  lifetime and updates, admission and receipt waits.
- `src/terminal.ts`: terminal session, input, display, and the writer.
- `src/chat.ts`: ownership transfer, stop, and final diagnostics.

Keep the existing tests and public interfaces. Use the Application,
Client, Terminal, and CLI calls as test surfaces. Add a test only if it
can distinguish a real regression that the existing tests miss.

## Types and signatures

Use private named states with named transitions at the points where
later callbacks make decisions. These shapes describe the intended
rules, not new interfaces to export. Keep existing names when they
already express the rule.

Application must separate paused and running work from closing. It
must retain the first fatal error even if the error arrives during
close. The admission queue retains its raw promise tail. The caller's
wait does not own that tail.

```ts
type RunPhase = "paused" | "running" | "closing"
type ClientPhase = "preparing" | "staged" | "visible" | "sealed" | "ending"
type SubmitProgress = "admitting" | "waiting" | "reconciling"
```

Use the existing management outcomes for reporting. Give each raw
write one place to move its outcome from not started to uncertain to
committed. Track selection separately from creation. Keep saved
membership and selection in their existing document. Keep chat
reservations as counts. Name which operation acquires and releases
them. Keep resource and problem caches with Application and keep frame,
answer, and title data with Client. The rules for turning a frame or
receipt into a visible answer belong to Client's delivery lane.

The Client transition owners are prepare, activate, seal, and end.
Visible delivery and acceptance of new Client operations are related
but not the same as watching a staged chat. Never lose an in-progress
end or its join when a late operation tries to seal a Client. Keep
separate abort scopes for command waits, staging, and a borrowed
Client lifetime.

Terminal must say which Client can print and when a replacement takes
over. A foreground command and an answer wait use the same input loop
but represent different work. The output queue retains the count of
native writes that have not finished.

```ts
type Foreground = "idle" | "command" | "answer"
type WriterPhase = "accepting" | "stopped" | "released"
type StopPhase = "running" | "notified"
```

Keep the readiness promise together with whether an idle update
released it. Keep the active and candidate identities together and
promote only from the candidate's first update. Keep the pipe's
one-line read ahead and remember whether it was armed before input
closed. Keep display offsets per task with the rules for appending,
replacing, remembering final replies, and retiring old offsets.
Keep delete confirmation and each interactive prompt in their
existing lexical lifetime: acquire, wait, then clean up. They do not
need new dispatch or storage.

Host must name who owns the database: not acquired, acquired by Host,
or transferred to Application. Keep one close result after transfer,
including a rejection. Keep the list of errors as data that Host
collects until exit.

## Call stack

- Start: Host opens Storage, then transfers it on entry to
  `openApplication`. Application opens the paused engine and validates
  saved chats and unfinished work. Client publishes its first valid
  view before Application resumes work.
- Switch: reserve the target in admission, stage it outside admission,
  reenter admission, validate and save selection, then seal the source.
  Join the source outside admission. Activate the replacement on the
  original Client lifetime. Terminal changes which Client can print
  at the first replacement update, not on the promise return.
- Submit: queue raw admission, wait for the native receipt outside
  that queue, reconcile inside the Client lane, then return. Stopping
  the wait never cancels a committed request. Reopen waits on saved
  receipts and does not send another question.
- Stop: seal, cancel waits and disable callbacks, start native close,
  join work, then release resources. A clean Terminal stop notifies
  Host before it finishes printing queued output. An interrupted
  Terminal stops forwarding output without waiting on a held stdout
  callback. It keeps the late error guard until the callback finishes.

## Test plan

Run the focused file checks for each slice, then strict type checking
and all four local test files. Observe the same calls and outputs as
the baseline. Retain the existing tests for these cases:

- Application: cancellation before or during a write, committed
  creation with unchanged selection, replacement while another switch
  is still staging, source cleanup failure, and late watch delivery.
- Application: lost admission result with the same request ID,
  known receipt with a canceled wait, restart recovery outside the
  selected chat, and blocked delete during a raw write or reservation.
- Terminal: stale Client events, duplicate and out-of-order answers,
  split or replaced reply text, TTY input end, piped input that is
  buffered or live, confirmation with a changed name, and a held or
  failed stdout write during shutdown.
- Host: direct and package launch, startup error, safe diagnostics,
  and normal, EOF, and signal exits.

## Least confident decisions

1. Reentrant cancellation must not change Client shutdown. Mark
   visibility before calling the observer. It can close or cancel
   synchronously. Preserve the setup of the end join and the order of
   abort listeners, native stop, and joining. A rewrite of that
   ordering is not part of this refactor.
2. A failed write can already be durable. Do not infer rollback or
   add an await between the raw write and its outcome or handover.
   During shutdown, do not move native close after joins that depend
   on it.
3. Pipe close is not the same as consuming EOF. Terminal readiness,
   a Client switch, and output retirement involve independent clocks.
   Do not combine their states into one global machine.
4. When a direct helper already owns a transition, make the states
   clear there rather than creating a pass-through. Naming flags
   alone leaves rules scattered. Adding a runner would add an
   interface without hiding any of these decisions.
