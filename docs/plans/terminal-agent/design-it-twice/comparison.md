# Design It Twice — application Interface comparison

**Historical Gate 2 draft for independent review; no design or implementation approved at this checkpoint.** All three proposals were recovered after provider termination. Read the [current status](../00-status.md) for gate state.

## Requirements being compared

- A Node.js application built on **pi-durable**, with the demo-style terminal Client initially.
- Multiple future Clients can access the same Conversation without each owning another Harness or duplicating agent behavior.
- Reuse compatible Pi SDK facilities; do not confuse the coding-agent SDK's AgentSession with pi-durable Harness or introduce two execution/persistence owners.
- Follow the native initialization path: models, registry/CodingTools, storage, Harness open, Conversation create/retrieve, then submission/observation.
- Preserve the approved initial terminal behavior, native persistence/recovery, fresh independent state, and existing dependency baseline. No additional Clients, accounts, transports, backend, or hosting platform is introduced now.

The user's sketch is Clients → Node.js App → pi-durable → Conversations, with User/Conversation associations belonging to the App. It does not itself require replicated application runtimes. Native task ownership is not User identity; no account/association tables are needed for the initial single-user/default-Conversation flow.

## Design A — small application Interface (recommended)

[Recovered proposal](01-minimal-interface.md): Clients attach to a Conversation, submit input, and detach. The host separately constructs and closes the Application.

The Application hides native initialization/lifecycle, saved environment validation, observation/progress ordering, pending-receipt recovery, readable response projection, and persisted-final reconciliation. It uses native IDs, receipts, Storage, extensions, and watches internally rather than wrapping every native method.

Clients own input, labels/formatting, and per-Client printed offsets. Application-owned interpretation supplies initial/current/completed response state; the terminal applies its last-answer-only replay/presentation policy. Native history is retained, not copied or truncated.

A Client receives no live Harness/Storage handle. Detach releases only its observation/waiting; the host owns shutdown. In v1 the terminal executable hosts the Application and closes it when the whole application exits. Future hosting/transport can change without moving recovery and agent behavior into each Client.

**Depth:** a small Interface hides several native ordering and lifecycle obligations. **Locality:** native interpretation and coordination change once, while presentation remains Client-local. **Cost:** a small maintained projection and attachment implementation. Deleting that Module would move meaningful coordination into every Client.

## Design B — native composition (main alternative)

[Recovered proposal](02-native-composition.md): the host opens Harness and passes the same native Conversation to Clients. Shared helpers perform startup selection and projection; Clients directly use native watch/submit/wait.

**Depth:** most behavior is already supplied by native Modules; fewer genu operations are introduced. **Locality:** simple interpretation helpers are shared, but each Client must understand native observation ordering, callback serialization, replacement handling, wait/cancellation, and final reconciliation.

This is a credible smaller starting point, not a strawman. Its cost is the native lifecycle knowledge every Client must learn. Future network Clients would need a host-side Adapter; native handles are not a remote protocol or restricted capability.

## Scoped interaction — considered, not another public layer

[Recovered proposal](03-scoped-interaction.md): one callback scope attaches, runs Client interaction, and cleans up on return/throw/cancellation.

It makes cleanup convenient but imposes callback control flow and cooperative-cancellation rules. Its definition of completing recovery before entering the callback must distinguish host startup from joining an already-active Conversation. Prefer ordinary scoped cleanup inside the terminal implementation unless another real caller justifies making this the public Interface. Do not stack this abstraction on Design A now.

## Recommendation and limits

Choose **A's application Interface**, with **B's direct native composition inside its implementation**. This is one Module, not a facade for every SDK object. The conceptual split is:

```text
Terminal Client now; other Clients later
                 |
        Application Interface
        initialization / submit / observe / recovery
                 |
       pi-durable Harness + native Storage
          Conversation A   Conversation B
                 |
       compatible Pi AI/provider facilities
```

Models/providers come from Pi AI; registry/CodingTools, durable execution, Storage and Conversations come from pi-durable; Chord supplies Context. The separate coding-agent SDK's helpers are reused only when compatibility is established—not by inserting AgentSession.

Retain native submission behavior, including its busy-input policies and possible grouped answers. Do not add a queue or promise one independent generation/answer per submitted input. Exact configuration, signatures, request-ID responsibilities, cancellation errors, and callback contracts need bounded Program Design after Architecture approval; the recovered sketches do not settle them.

The host must own shared progress and failure/cleanup handling. Joining a live Conversation must not rerun host recovery or reset another Client's work. A renderer/detach problem should be isolated from other Clients; fatal native runtime/storage failures are different. These are design requirements, not verified behavior.

## Verification and remaining obligations

- Prove two logical Clients share identity/state, receive updates, and can submit under native admission semantics without creating separate Harnesses.
- Prove one Client's detach/cancel/render failure does not stop another Client or withdraw admitted work; shutdown remains host-owned.
- Prove initial-state, response-replacement, collapsed-update, and final-reconciliation behavior through the Application Interface.
- Retain all six real Product acceptance checks; MemoryStorage/fake providers cannot prove durable recovery, real tools, or model thinking/answer streaming.
- **Unresolved:** admission of one host before native storage opens, concrete partial-open/shutdown handling, and the existing 150-second recovery stall. A shared Application Interface is not proof these are solved. No distributed-ownership guarantee or exactly-once external effects is added.

No new research on OS locks, shared backends, or Cloudflare is authorized by this comparison. No implementation, dependency installation, runtime experiment, or migration has occurred as part of these recovered drafts.
