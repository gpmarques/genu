# Candidate 2 — native composition

**Historical Gate 2 exploration, recovered from `genu-design-native`; not selected, independently reviewed, or runtime-verified at this checkpoint.** Reuse native Harness, Conversation, ConversationWatch, and Submission directly rather than adding a genu Conversation facade. New names below are proposed genu helpers, not final Gate 3 signatures. See [current status](../00-status.md) for the selected design and approvals.

## 1. Interface and caller

Only shared startup selection, projection, and final-answer interpretation earn new names:

```ts
readStartup(h: Harness, c: Conversation, ctx: Context):
  Promise<{ pending: readonly Submission[]; last?: EntryRecord }>;
project(view: ConversationView):
  { thinking?: string; answer?: string; source: ConversationView };
readFinal(h: Harness, receipt: SettledSubmissionRecord, ctx: Context):
  Promise<EntryRecord | undefined>;
```

Illustrative host composition; option shapes and listeners are placeholders, not verified final configuration:

```js
const models = createModels(modelOptions);
const registry = createRegistry();
registry.install(CodingTools);
const storage = await openNodeSqliteStorage(storageOptions);
const harness = await Harness.open(storage, { models, registry, env }, hostCtx);
const conversation = await harness.root(hostCtx, { agent });
const startup = await readStartup(harness, conversation, hostCtx);
const watchA = await conversation.watch(clientACtx);
const watchB = await conversation.watch(clientBCtx);
// Process each watch.value; install each Client's serialized listener.
watchA.start(listenerA);
watchB.start(listenerB);
harness.resume();
const receiptA = await conversation.submit(inputA, clientACtx);
const receiptB = await conversation.submit(inputB, clientBCtx);
const settledA = await receiptA.wait(clientACtx);
const finalA = await readFinal(harness, settledA, clientACtx);
```

Clients borrow the same native Conversation identity; they do not open Harnesses.

## 2. Responsibilities and lifetime

The host composition Module owns configuration, genu's separate storage (reused on reopen), saved-environment validation, initial observation-before-progress ordering, pending-receipt reacquisition, recovery, failure reporting, and partial-setup cleanup. Native progress is Session-wide; submit/wait can enable it too.

The projection Module hides readable-thinking filtering, current-response interpretation, successful-receipt answer selection, and last-completed-answer-only startup selection. It creates neither transcript persistence nor token events.

Each Client owns its watch, callback serialization, replacement-aware display cursor, and final reconciliation. Joining during active work requires buffering observation while startup selection reconciles against current state. Detach stops only that watch/cancels that Client's waiting; it never calls Conversation abort or Harness close. Native watch stop does not join an active callback.

Only host shutdown closes shared runtime/storage and releases environments. No background deployment is introduced.

## 3. Dependencies and SDK distinction

Pi AI owns providers, models, and createModels. Pi-durable owns Harness, registry/extensions, CodingTools, storage, execution environments, watches, and receipts. Chord supplies Context.

The separate pi-coding-agent SDK owns AgentSession; it is not Harness. No verified SDK ResourceLoader/ModelRuntime-to-durable Adapter exists here, and no second agent loop is proposed.

Orchestration/projection are in-process; native Memory/SQLite Storage and ExecutionEnv are local-substitutable Seams; provider I/O is external through native interfaces. No bespoke ports.

## 4. Depth, Locality, and deletion test

Native Modules supply most Depth and Leverage. Small shared helpers concentrate interpretation Locality without forwarding every native method. Deleting those helpers would duplicate meaningful policy; deleting a Harness wrapper would mostly remove indirection.

Cost: Clients remain deliberately coupled to native watch/receipt semantics and lifecycle conventions. Native handles are not restricted capabilities.

## 5. Verification and evidence limits

Verify two Clients sharing identity; busy submissions; independent detach; replacement/collapsed frames and final reconciliation; startup replay and all six Product checks.

Recovered installed **1.2.0** anchors: `pi-durable/dist/harness/types.d.ts:23–48,588–658`; `dist/types.d.ts:329–389,784–793`; `dist/harness/submissions.js` functions submit/wait/admitSubmission; `dist/harness/inbox.js:applyBoundary`. Base: `<reference-worktree>/node_modules/@earendil-works/pi-durable/`, using the neutral read-only checkout alias defined in [source evidence](../source-evidence.md#scope-and-provenance-of-this-audit). These are the designer's reported anchors, not a fresh parent re-audit.

Inputs queue/steer/reject; grouped inputs may share an answer—not independent simultaneous generations. No runtime checks ran. Duplicate-host admission and the 150-second recovery stall remain unresolved; this design solves neither. The bootstrap sketch does not resolve admission before opening storage.
