# Slice plan: genu terminal agent

Gate 4 is APPROVED. Independent review returned APPROVE with no findings, then the user selected “Approve Gate 4 — implement the single slice (Recommended)”. Gates 1–4 are approved. This authorizes exactly the single slice and bounded verification below, not additional scope.

## One complete slice

- [ ] Slice 1: implement and verify the complete local genu terminal agent.

Scope is the approved [Product](01-product.md), [Architecture](02-architecture.md), and [Program Design](03-program-design.md). Use exactly the source and supporting files in [the approved file list](03-program-design.md#files). Production has three source files, not three delivery slices:

```text
src/chat.mjs -> src/application.mjs -> native pi-durable + SQLite
                      ^
               src/terminal.mjs
```

The deep Application Module owns shared coordination. Clients use its small Interface. Native dependencies provide the Seams. No new public layers, provider/storage ports, scheduler, or transcript store are needed.

After Gate 4 approval, this slice permits project-local npm manifest/lock/dependency creation, implementation, and bounded verification of that scope. Keep JavaScript ESM, Node >=24, npm, Pi AI/pi-durable/Chord 1.2.0, and Inquirer 5.1.7. Use Node's existing test tools. No new dependencies, upgrades, frameworks, global installs, or throwaway product modes are authorized.

## Internal build and check order

These are steps inside ONE slice. They are not separate slices or approval gates. Apply ponytail and karpathy-guidelines throughout implementation: state assumptions, write only required code, and tie changes to observable assertions.

1. Create the approved project-local configuration and wire the runnable vertical path first: host composition -> Application -> default Conversation -> Terminal input/submit -> native provider/Storage -> displayed answer -> closure. Proof: the approved command runs against fresh test-owned state, and the deterministic native-provider fixture exercises the same Client Interface. This first path is not a mock-only final deliverable.
2. Complete shared attachments, borrowed/private Context ownership, native busy/grouped submissions, immutable request identity, deduplication, and input-admission uncertainty. Complete initial/full-state projection, replacement/collapse, task-attributed final reconciliation, delayed identical answers, tool-round retirement, and readable-only thinking. Proof: named deterministic/native-fixture assertions in Program Design pass, including two Clients sharing one parent Context and independent detach/render failures.
3. Complete native persistence, saved-cwd tools/environments, failed-open cleanup, callback draining, prompt cancellation, and foreground shutdown. Diagnose the historical recovery stall instead of assuming the new design fixes it. Proof: actual native SQLite close/crash/reopen and normal/abrupt interruption recover without resubmission. Confirm the old test-owned Node host ended before reopening its store. Failed-open and join-before-environment-disposal checks pass.
4. Run all six real Product checks, the supported-runtime checks, and manual real-TTY verification below. Proof: retain timestamped, credential-free outcomes and failure diagnostics. Use the existing user-managed local model server unchanged. Missing prerequisites, runtime checks, or manual evidence are blocked/unverified, not skipped passes.
5. Obtain independent ponytail-review of the connected implementation, callers, tests, and README, not only its diff. Address concrete findings with targeted fixes and rerun affected checks. Proof: record the final review result, actual commands/runtimes checked, complete acceptance outcomes, and any remaining blockers.

## Required acceptance evidence

- P1: `npm run chat:resume:llama` starts the same default Conversation without login or a picker. Fresh genu state remains separate from the untouched demo.
- P2 and P3: genuine readable thinking grows across multiple timestamped snapshots while generation remains active, then the answer grows incrementally. No-thinking output still streams. Opaque/redacted reasoning stays hidden. Whole-thinking or final-only reveals do not pass streaming.
- P4: after multiple turns and normal reopen, display only the latest completed answer once, without prior messages/reasoning. A follow-up uses saved context.
- P5: both normal and abrupt interruption recover the persisted input, finish without duplicate completion, and accept a successful follow-up. Capture restore -> generation request -> HTTP response receipt -> readable content -> persisted settlement -> render. HTTP task association requires demonstrably serial requests. Ambiguous/concurrent attribution is non-passing.
- P6: actual native read/write/edit/bash behavior works in a temporary workspace. Automated pipe/quit/signal/color checks and separate manual real-TTY input, streaming, cancellation, labels, exit, and terminal-restoration evidence are all required.

Use the approved deadlines for each interruption case: setup 60 seconds; recovery 150 seconds from reopen start through persisted settlement AND final render; a separate follow-up 150 seconds from recovered render through readiness, submit/admission, successful settlement, and render; test-owned process cleanup 15 seconds. These are verification budgets, not runtime timers or product latency guarantees.

## Operating limits and blocked work

- Operate one running genu instance per store. Automatic duplicate-start protection remains deferred. Multiple attached Clients are supported by the Interface, not independent concurrent runtime owners. Add no guard, platform restriction, or concurrent-host test for an unpromised guarantee.
- Use fresh test-owned state/processes and preserve the user-managed server. No demo source/test/driver/prose copying, user-data migration, credential discovery/dumps, or unrelated project changes. Keep credentials out of durable agent configuration and diagnostics.
- Verify the Node 24 baseline and record every actual runtime used. If a required runtime, real-model prerequisite, or manual-TTY path is unavailable, report blocked/unverified. Ask before provisioning or installing anything beyond the approved project-local dependencies.
- A required native-core, dependency/version, backend/platform, hosting, or scope change needs user approval. No commits, remotes, pushes, global configuration, or server changes are authorized by this plan.

## DONE

The single slice is DONE only when deterministic/native-fixture checks pass through the Client Interface, all SIX real Product checks pass, actual SQLite/tool/runtime and manual-TTY evidence exists, cleanup completes honestly, and independent ponytail-review findings are resolved with targeted rechecks.

Fake-provider/model-only success, timeout, unanswered/error-only completion, manual resubmission, missing follow-up, or missing manual evidence cannot count as acceptance. The historical recovery stall remains unproved until the required recovery cases pass. Report blocked work rather than mark the slice complete. The user has explicitly approved Gate 4, authorizing this implementation, approved project-local setup, and bounded verification. The operating limits above remain in force.
