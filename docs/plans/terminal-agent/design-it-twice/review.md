# Independent review — Interface comparison

Historical review receipts. Approval and pending-work statements describe their recorded checkpoints. See [current status](../00-status.md) for current approvals and validation limits.

**Reviewer:** `genu-review-interface-comparison` (independent, read-only).
**Verdict:** **APPROVE — no findings.**
**Scope:** comparison and recommended Interface direction only; not Gate 2 completion, user gate approval, implementation, or runtime acceptance.

Reviewed [comparison](comparison.md) SHA-256:
`835d2e35ed8026463fadf405131dc851c5be1bdd0dfc35e44cc8522e6dabe4e1`

Parent independently checked that the comparison still matched this hash before recording this receipt. The repository has no initial commit; these are documentation snapshots, not a committed implementation diff.

## Assessment

- **A earns Depth and Locality:** one Application Module hides meaningful observation, recovery, reconciliation, and lifetime obligations, while keeping presentation Client-local. It must not become wrappers around individual native objects.
- **B is a fair smaller-operation alternative:** startup/projection helpers are already shared, but Clients still coordinate native observation, receipt completion, cancellation, and final reconciliation. A provides the smaller complete caller contract for the explicit multi-Client requirement; native composition belongs inside it.
- **C is not needed as another public layer:** scoped cleanup is convenient, but its callback control flow adds no required capability. Keep ordinary cleanup internal.
- Joining active work is distinguished from host recovery; Client failures are isolated from shared lifetime; no silent resubmission is introduced; native busy-input/grouped-answer semantics and all six Product checks remain requirements.

## Reported read-only verification

The reviewer ran Git status/diff metadata checks and SHA-256 checks of the four draft documents. `git rev-parse HEAD` was unavailable because there is no initial commit.

Targeted installed **1.2.0** source inspection confirmed:

- Busy policies and shared-answer settlement: `pi-durable/dist/harness/submissions.js:117–190`, `inbox.js:35–70`, `live.js:27–35`.
- Initial value needs explicit handling; callbacks serialize; pending frames collapse; stop does not join: `pi-durable/dist/session/observation.js:143–276`.
- Client wait cancellation removes/rejects its waiter, not admitted durable work: `pi-durable/dist/harness/util.js:5–23`.
- Progress-seeking operations enable shared scheduling; runtime close is separate: `pi-durable/dist/harness/types.d.ts:640–646`, `dist/session/session.js:306–334`.
- Package declarations establish Pi AI model facilities, pi-durable registry/CodingTools, and Chord Context ownership. No coding-agent helper interoperability was inferred.

Package base: `<reference-worktree>/node_modules/@earendil-works/`, using the neutral read-only checkout alias defined in [source evidence](../source-evidence.md#scope-and-provenance-of-this-audit).

## Limits

No tests, imports, native execution, database/model/server calls, or runtime experiments were run. Host admission before storage open, concrete cleanup sequencing, and the known 150-second recovery stall remain unresolved. Review approval does not authorize implementation or advancement past the required user gates.

## Follow-up — Architecture amendment fidelity

After the user selected Design A as the Interface direction, the same independent reviewer inspected the new header/amendment before `## Fit` in `../02-architecture.md` and cross-checked current status.

**Verdict: APPROVE — no findings.** The amendment faithfully records the selected direction, shared Conversation identity, isolated Client lifetimes, host-owned progress/resources/shutdown, native composition, SDK distinctions, and existing constraints. It introduces no speculative signatures, new hosting, dependencies, or infrastructure.

This follow-up performed only document inspection: no commands, tests, imports, runtime calls, or new native research. Historical-body preservation relies on the parent's comparison, not an independent reviewer recheck; parent rechecked the unchanged 17,069-character baseline after the final review.

Host admission before storage open, concrete cleanup sequencing, and the recovery stall remain unresolved. This approval covers amendment fidelity—not full Gate 2 completion, user gate approval, or runtime acceptance.
