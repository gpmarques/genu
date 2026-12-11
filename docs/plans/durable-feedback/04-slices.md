# Slice plan: Durable feedback

The user approved this plan on 2026-12-05. Evidence starts pending and is tracked in [Program Design](03-program-design.md#correctness-evidence). [Program Design](03-program-design.md#test-plan) names the checks and their limits.

## Slices

1. **Fixture tracer (P3):** Feed one mock blocking wait through the existing Terminal view in a test. Render the plain notice before the fixture reply using the existing writer. Run the first `compaction/terminal-order` assertion. The mock stays in the fixture. Native identity, freshness, and the rest of P3 and P4 remain pending.
2. **Native compaction (P3, P4):** Connect a real blocking summary to the same display, then prove retry deduplication, distinct task IDs, stale-view rejection, pipe and background suppression, and reply or error order. Run `compaction/identity-and-freshness` and the remaining `compaction/terminal-order` checks. Screen visibility remains unverified. Recovery and launch isolation checks remain pending.
3. **Recovery warning (P1, P4):** Ship the bounded saved direct-tool warning on both publication paths. Run `recovery/interruption` for both commit timings and `recovery/order-and-scope` for folded views, earlier answers, unanswered receipts, and exact-chat delivery. Preserve recovery behavior. Unreadable evidence and untested schedules remain limits. Launch checks remain pending.
4. **Codemode default (P2, P4):** Change the default on the source and installed paths. Keep the exact opt-out, saved direct and nested restrictions, and shell-only discovery. Run `launch/codemode` and `launch/saved-filters`. The checks cannot predict which tools a real model chooses or extend to untested runtime versions.

## Proof and review after approval

Start at `867b221`. Before each slice changes production code, run its new positive assertions against the pre-slice code. Make sure that they fail for the missing behavior, not for setup. Then make them pass and run the relevant existing regressions and type check. Use Bun `1.4.4`, the locked dependencies, disposable stores and home folders, loopback providers, and the existing stream and pseudo-terminal fixtures. A pseudo-terminal can prove byte order, not screen visibility. Do not use real home, model, or chat data. Do not add persistence, controls, Stop, permissions, or dependencies. Do not change versions, commit, or push.

For each slice, dispatch a worker. Require `ponytail` and `karpathy-guidelines` before implementation. Give the worker the user need, smallest approved change, tools, constraints, and exclusions from `craft`. Include the relevant P#, A#, protocol steps, and evidence.

Show the result and proof for each slice. Dispatch a fresh reviewer with the exact changes, the same `craft` handoff, and `ponytail-review`. The reviewer checks the contract, protocol, and constraints. Resolve required findings before completion. Record earned coverage and remaining gaps in `03-program-design.md`. Check off the slice in `00-status.md` only after proof and review. If evidence invalidates an approved decision, return to that gate.

At the slice boundary, state that it is safe to start a fresh session. Ask: “Continue to slice N+1, or re-steer?” Use the next slice number. Do not begin the next slice without the user’s direction.
