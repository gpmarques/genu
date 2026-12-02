# Program design: Codemode in Genu

## Files

- `src/chat.ts`: check the setting, install Codemode, and close its
  sandbox in Host.
- `package.json` and `bun.lock`: declare the pinned sandbox directly
  with Bun. No dependency updates.
- `test/host.test.ts`: prove the opt-in behavior through the actual
  Genu process and a local scripted model.
- `README.md`: show how to turn Codemode on and restart work.

The terminal visibility requirement adds `src/application.ts` for the
watch projection, `src/terminal.ts` for printing, and an integration
case in `test/terminal.test.ts`. Do not introduce a module that only
forwards calls to the registry, sandbox, or watch.

## Types and signatures

No public method signature changes. Host retains its existing entry
point and owns one new optional resource:

```ts
async function main(): Promise<void>
let sandbox: CodemodeSandbox | undefined;
```

Use a type-only import for that type and load the two runtime modules
only on the enabled path. Use the pinned library's public operations:

```ts
new CodemodeSandbox({ memoryLimitBytes: 256 * 1024 * 1024 })
createCodemodeExtension({ sandbox, models: false })
sandbox.close()
```

These are calls to existing interfaces, not a new Genu interface.
Read `process.env.GENU_CODEMODE` after loading optional `.env` and
validating the model settings. Only `1` enables the extension. Keep
the existing cleanup and diagnostic paths; catch sandbox close
failure through Host's error collection after Application or Storage
cleanup, even when that cleanup failed.

The existing `View` gains optional display data. Keep it separate from
assistant response text so a saved answer cannot hide the script result.
This is the shape for the projection, not a replacement tool interface:

```ts
type CodemodeActivity = {
  key: string;
  code: string;
  state: string;
  steps: readonly ToolActivity[];
  result?: { entryId: EntryId; text: string };
};
```

Read source from the committed parent tool call. Use an identity
that stays stable across pending and running. Include live nested
status and text for that parent. At completion, read the parent result
text and outcomes from its saved result, without copying raw inputs
or other detail fields. Do not print the same tools again through the
ordinary tool renderer. Keep completed results for the current work
only. Terminal prints the source once, adds changed status or new
text, and prints each result once. Escape control characters in the
new output. Reset display state on a chat switch.

## Call stack

```text
main
  load .env and model settings
  registry.install(CodingTools)
  if enabled: allocate sandbox and install Codemode
  openApplication
  runTerminal
    Client.submit
      Durable calls the model
      model calls codemode
        sandbox runs script
        Durable executes a nested read
      model uses the result in the reply
  close Application or release storage
  close sandbox if allocated
```

## Test plan

Add one named `host-codemode:` integration case through the real CLI.
Use a scratch working directory and sample file, a test model catalog,
a private loopback OpenAI Completions server, and a small allowlist of
child environment variables. Do not inherit shell credentials. Use
the existing test spawn and cleanup patterns. Run to a clean quit.

- Off: use the ordinary launch. Require the existing tools and no
  Codemode tool. Have the model call `read` directly.
- On: pass the setting. Require the existing tools plus Codemode.
  Return a Completions function call named `codemode` with a string
  `code` argument. Have the script call `tools.read`. Check that
  the next model request carries the file content inside the script
  result, not a separate direct call.
- Both: generate an answer from the actual tool result, see that
  answer in the terminal, send `/quit`, and verify a clean exit.
  The expected file marker must not appear in the model prompt or
  in its first response.

The test must fail before implementation because the enabled process
does not offer Codemode, not because a server or timeout fails.
Compare the same assertions after implementation. Then check a frozen
install, strict type checking, the full local test command, and the
diff. Live-provider tests are not part of this slice.

For visibility, use the existing `runTerminal` fixture pattern with
real Codemode and a child tool that can wait in the test. Require the
program and the child's status or new output while it is still held.
Require the terminal to print the script result before the last model
reply. Make sure duplicate updates do not repeat source, child output
or result, and that new control characters are escaped. A call that
finished between watch updates must still show its saved outcome.
Do not change any activation test to rely on a live model.

The review reproduced a second problem: the submission can settle
before the watch reaches it. A queued `/quit` can then hide the entire
script. On a successful foreground submission, read the saved entries
from that submission through its answer when Codemode can be used.
Reuse the display projection and deliver the script result with the
answer. Do not wait for another watch update or replace the live frame.
Keep the read to that request, keep existing cancellation and answer
handling, and ignore late duplicate updates for the same script.
Keep those identities until ordered watch delivery passes them, even
if another foreground request completes first.

A new context head can cut saved entries out of a combined watch
frame. Read the saved entries in a missed range before advancing the
floor or printing the reply. This uses the same saved projection and
does not restore lost live updates. Keep both saved reads off when
the model tool is not installed.

Hold the native watch before it hands the update to Genu, queue
`/quit`, and let the model finish. The terminal must show the program
and result before the reply and clean exit. The test must fail without
the saved read. It does not require replay of missed live progress.

## Least confident decisions

1. A real Bun process must both run the QuickJS script and exit. The
   installed worker docs do not equate cancellation with worker
   exit. Test this before adding any extra lifecycle code.
2. A local catalog uses the Completions function-tool form, not the
   raw custom-tool form. The test must confirm the offered schema
   and pass the script in the `code` field.
3. Leave replay to the pinned extension. Verify same-setting
   recovery where the existing test seam makes it cheap. Do not
   claim a crash during an unfinished script was tested if the
   test only resumes a model turn.
