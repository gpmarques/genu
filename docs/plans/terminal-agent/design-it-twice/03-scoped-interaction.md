# Candidate 3 — scoped Client interaction

**Historical Gate 2 exploration, recovered from `genu-design-scoped`; not selected, independently reviewed, or runtime-verified at this checkpoint.** Names below are proposed genu names except native identity/receipt types. These are illustrative Interface sketches, not final Gate 3 signatures. See [current status](../00-status.md) for the selected design and approvals.

## 1. Interface and caller

```ts
type Display = {
  phase: "startup" | "live" | "settled";
  responseKey?: string; // replacement identity, not a token sequence
  answerEntryId?: EntryId;
  thinking?: string;
  answer?: string;
  // Existing tool activity projection: shape deferred.
};
type Interaction = {
  readonly signal: AbortSignal;
  send(text: string): Promise<SettledSubmissionRecord>;
};
type WithInteraction = <T>(
  options: {
    conversationId: ConversationId;
    signal?: AbortSignal;
    render(view: Display): void;
  },
  use: (interaction: Interaction) => Promise<T>
) => Promise<T>;
```

Illustrative terminal caller:

```ts
await withInteraction(
  { conversationId: defaultConversationId, signal: quitSignal, render },
  terminalLoop,
);
```

The host supplies `withInteraction`; Clients receive neither native handles nor a long-lived application facade. `terminalLoop` uses scoped `send` and observes `signal`. Two overlapping calls with the same Conversation identity have separate observation/display lifetimes.

Before invoking `use`, establish observation, process initial state, and finish required recovery/reconciliation. Return, throw, or cancellation detaches this scope; escaped `send` calls reject. Callbacks must cooperate with cancellation. Renderer failures reject that scope. `unanswered` remains an explicit unsuccessful receipt, not successful completion.

## 2. Hidden responsibilities and lifetime

The Module hides native state interpretation, startup selection, watch/wait ordering, submission request IDs, receipt recovery, and persisted-final reconciliation. `send` admits once and waits; cancellation after admission never silently retries.

The application host orders models → registry/CodingTools → storage → Harness.open → root/create/retrieve Conversation → observation → progress/submission. Native root supplies today's default identity without create/list commands.

The host owns Harness progress, saved-cwd execution environments, partial-failure cleanup, and shutdown. Scope exit cancels only its observation/waits—not durable input, another Client's work, or Harness. The terminal executable closes its application host when the overall application exits; individual Client detach does not do so.

Each Client owns printed offsets/replacement handling. Startup exposes only the last completed answer when idle; pending reopen follows unfinished work instead. Full-state updates may collapse; final reconciliation prevents omitted or duplicated completed text. No persisted display cursor or duplicate transcript.

## 3. Dependencies and SDK distinction

Reuse pi-durable Harness, registry, CodingTools, submissions, watches, and Storage; reuse compatible Pi AI Models/provider interfaces. Native filesystem environments and Memory/SQLite Storage are internal substitution Seams. Memory/fakes cannot prove persistence, recovery, real tools, or genuine streaming.

Pi coding-agent SDK AgentSession is distinct: do not introduce its separate agent loop/persistence owner or assume its extension runtime fits the durable registry.

## 4. Depth, Locality, and deletion test

Depth/Leverage: lexical attachment makes forgotten detach and accidental shared shutdown harder than explicit open/close handles. Locality: recovery and reconciliation changes remain inside one Module.

Tradeoff: callback-oriented control flow and cooperative cancellation constrain callers. The Seam surrounds an interaction, not the whole application lifetime. Deleting it would scatter observation ordering and detach safety across Clients; avoid additional forwarding wrappers.

## 5. Verification and evidence limits

Verify shared-Conversation submissions/observation; one Client detaching during another's work; no post-detach rendering; replacement/final deduplication; all six Product checks.

Recovered source anchors in installed pi-durable **1.2.0**: `dist/harness/types.d.ts:588–658`; `dist/harness/submissions.js:30–60,120–193`; `dist/harness/inbox.js:28–70`; `dist/harness/live.js:23–35`; `dist/session/observation.js:175–276`. Base: `<reference-worktree>/node_modules/@earendil-works/pi-durable/`, using the neutral read-only checkout alias defined in [source evidence](../source-evidence.md#scope-and-provenance-of-this-audit). These are the designer's reported anchors, not a fresh parent re-audit.

Busy input queues natively; selected inputs can share a run/answer. Promise neither independent simultaneous generations nor one distinct answer per input. No runtime tests ran. Duplicate-host admission and the known 150-second recovery stall remain unresolved; this Interface fixes neither.
