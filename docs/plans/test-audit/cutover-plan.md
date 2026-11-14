# Serialized cutover

The edit sequence below is applied. The frozen candidate has 99 declarations and 140 passing cases, with unchanged official coverage. It removes 2 of 21 targeted declarations and leaves a gap of 19. The proposed A25 OR-to-AND control survives. Removing the actual delivery guard instead fails its final post-settlement view assertion. All source bytes are restored. See [results](results.md) for the execution receipt. Fresh independent preservation review remains with the parent.

The parent approved two cuts after independent layer review. The target stays at 21 declarations. The other 99 declarations retain named contracts in the four ledgers. Do not combine independent cases to meet the target.

Application/Harness review retained 55 declarations, repaired A25, and conditionally consolidated A23 into A38. Host/Terminal review retained 41 declarations, repaired H08/H09, and approved H02 deletion. No whole layer, shared fixture, or production seam became dead. The original classifications stay R96/F3/C1/D1.

```mermaid
flowchart LR
  Repairs -->|preserve| Baseline
  Baseline -->|permits| Consolidation
  Consolidation -->|permits| Deletion
  Deletion -->|requires| Controls
  Controls -->|freeze| Candidate
```

## Assertions and ownership

Carry A23's pending list and done-retry assertions into A38 before cutting A23. Track list and delete completion separately during the same held native admission. After release, require the listed root to report `work_pending`. Keep A09's receipt identity and one-request proof.

A25 must await sequential public lists until the retained created row reports exactly `deleteRefusal === null`. A non-opening row is insufficient because attachment refusal precedes the pin check. Keep the existing 5-second fixture observation budget and 10-second body limit. Then require zero candidate views, root selection, the retained title/ID, and no current or attached candidate.

H08 must import the complete copied Host in a fresh child with an invalid `.env` directory in that same workspace. Require exit 0, an import marker, unchanged child SIGINT/SIGTERM listener counts, no diagnostic/prompt, and no state. Keep its lookup/error controls.

H09 keeps all 38 malformed rows and both positives. Move the unsafe ID to the nondefault descriptor and require `ModelsFileInvalid at models[1].id.`. Write actual JSON `1e999` bytes for the overflow row and require `ModelsFileInvalid at models[0].cost.input.`.

Move seven stage predicates and their local trace helper from Application into existing Runner. Move the pure streaming predicate there too. Move the contiguous twelve Host declarations and existing bootstrap helpers into new `test/host.test.ts`. These eight harness moves and twelve Host moves earn zero removal credit. Keep all four files in explicit default routing. No new helper framework or production API is needed.

## Execution gates

1. Preserve original raw Istanbul baseline and tracked payload hashes. Apply repairs, carries, and moves with all 101 declarations and 142 registered identities intact. Run strict, default, and official coverage with the final four-file selection.
2. Remove only A23. Run Application/Harness siblings and whole official coverage. Expect 100 declarations and 141 cases.
3. Remove only H02. Run Host/Terminal siblings and whole official coverage. Expect 99 declarations and 140 cases.
4. Run temporary mutations against the actual production owners, one at a time. Restore bytes and compare source hashes after every control. Identify the failing assertion, not just an unrelated exit.
5. Run final strict and default checks after the last meaningful change. Reuse coverage only for the identical final snapshot. Freeze for the parent's fresh preservation review. Do not claim acceptance.

Coverage uses the unchanged ignored Istanbul project at `.test-output/test-audit-instrumentation-20261113T1256Z`. Compare both metrics against the original exact ratios, total and each production file, with at most 2 percentage points lost. Compare cuts against the repaired pre-cut run too. Repairs do not reset the allowance. Child Host coverage is not merged. Keep runtime, dependencies, inner deadlines, source, and lockfiles unchanged.

Evidence goes in ignored `.test-output/test-audit-cutover/`. No commit, staging, push, PR, live model, user state, dependency installation, or cross-project edit is authorized.
