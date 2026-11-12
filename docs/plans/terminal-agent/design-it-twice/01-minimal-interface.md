# Candidate 1 — minimal deep application Interface

**Historical Gate 2 exploration, recovered from `genu-design-minimal`; not selected, independently reviewed, or runtime-verified at this checkpoint.** Proposed genu names below are illustrative, not final Gate 3 signatures. Parent normalized the example to use the same Conversation ID for both attachments. See [current status](../00-status.md) for the selected design and approvals.

## 1. Interface and caller

Three principal client operations: **attach, submit, detach**.

```ts
Host.attach(id: ConversationId, observe: (view: View) => void): Promise<Attachment>
Attachment.submit(text: string, requestId: string): Promise<SettledSubmissionRecord>
Attachment.detach(): Promise<void>

// Separate host construction/lifetime, not client operations:
openApplication({ models, registry, storage, agent }, context): Promise<Host>
Host.defaultConversationId: ConversationId
Host.close(context): Promise<void>
```

`ConversationId` and `SettledSubmissionRecord` are native pi-durable types. Proposed `View` carries initial-state indication, response replacement identity, readable thinking, answer text, tool activity, reconciled completed-answer identity/text, and observable failure.

Illustrative call order, not an implementation:

```js
const models = createModels();
// Register the configured native provider/model.
const registry = createRegistry();
registry.install(CodingTools);
const storage = await openNodeSqliteStorage(genuStatePath);
const host = await openApplication({ models, registry, storage, agent }, context);
const first = await host.attach(host.defaultConversationId, renderFirst);
const second = await host.attach(host.defaultConversationId, renderSecond);
await first.submit("Continue our discussion", uniqueRequestId);
await first.detach(); // second remains attached
// The application owner eventually calls host.close(context).
```

Attach delivers initial state before enabling its progress path. Submit follows native follow-up queuing, not independent simultaneous generations. Resolution returns the native receipt; `unanswered` is not success. A request ID identifies one immutable input. Detach rejects outstanding client waits without withdrawing admitted work; rejected submission calls do not necessarily prove non-admission. Attachment/host closure and observation failures remain explicit errors.

## 2. Hidden responsibilities and lifetime

The deep Application Module owns Harness opening, native root create/retrieve, saved-configuration validation, environment lifetime, pending-receipt reacquisition, progress, projection, and persisted-final reconciliation.

Each attachment owns independent observation/display state. Clients own input, rendering, and terminal resources. Initial normal replay exposes only the last completed answer, without reasoning/history. Recovery does not resubmit input.

Detach stops only that attachment and prevents later delivery. Host shutdown seals operations, coordinates callbacks, closes/joins Harness, and cleans environments, including partial-open failures. Native watch stop alone does not join active callbacks. Host shutdown—not last-client reference counting—controls runtime lifetime. Initial terminal hosting still stops work on application exit.

## 3. Dependencies and SDK distinction

Reuse native Models/providers, registry/extensions, CodingTools, Storage, Harness, and full-state watches. Orchestration/projection are in-process; MemoryStorage/SQLite and ExecutionEnv provide existing local-substitutable Seams; provider I/O uses native external interfaces. Add no bespoke ports.

The coding-agent SDK's AgentSession is distinct from pi-durable Harness. Do not introduce a second agent loop, persistence owner, or unverified SDK extension bridge. Keep pinned Node/npm/ESM dependencies unchanged; author fresh integration without copying demo source.

## 4. Depth, Locality, and deletion test

High Depth/Leverage: three operations hide recovery, ordering, and reconciliation across Clients. Locality concentrates native-state interpretation in one Module; presentation remains client-local.

Cost: genu owns a small response projection. Deleting it would duplicate coordination in every Client; deleting hypothetical managers/repositories would remove only forwarding. No event bus, token reducer, scheduler, or client-per-Harness strategy.

## 5. Verification and evidence limits

Interface checks: same-Conversation observation/submission; detach isolation; initial-state delivery; collapsed/replaced snapshots and final deduplication; partial-failure cleanup. Retain all six approved Product checks.

Recovered source anchors in installed pi-durable **1.2.0**: `dist/harness/types.d.ts:588–658`; `dist/harness/submissions.js:117–190`; `dist/session/observation.js:175–276`; `dist/session/session.js:306–334`; `dist/harness/harness.js:201–249`. Base: `<reference-worktree>/node_modules/@earendil-works/pi-durable/`, using the neutral read-only checkout alias defined in [source evidence](../source-evidence.md#scope-and-provenance-of-this-audit). These are the designer's reported anchors, not a fresh parent re-audit.

No runtime tests ran. Duplicate-host admission remains unresolved; this Interface does not establish recovery correctness or fix the known 150-second stall. The bootstrap sketch does not resolve admission before opening storage.
