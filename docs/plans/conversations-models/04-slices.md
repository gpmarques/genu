# Slices: Conversations and models

Gate 4 PARENT REVIEW PASS under delegated authority, not separate user approval.
The parent reviewed the full 60-line plan digest `a22a38d7a9958d86c19a0a5723fba5fd666b3b57a58a8bf5462411134ecb74a3`.
Gate 3 PARENT REVIEW PASS includes both clarifications in [Program Design](03-program-design.md).
S1 implementation is authorized. S2 and S3 remain unauthorized until separate slice reviews.

```mermaid
flowchart LR
    Catalog -->|enables| Handover
    Handover -->|enables| Safety
```

## S1: External catalog through the actual Host

Replace the fixed model with the approved strict catalog and native Models composition in `src/chat.ts`.
Keep the existing working application as the faithful end-to-end starting path. Do not add a fake production stub.
Add the nonsecret example and required configure-before-use instructions. Adapt existing fixtures and acceptance configuration setup only.
Keep actual Host bootstrap, native fixture requests, SQLite, and test-owned HTTP when needed.
Prove two declared model IDs, configured defaults across restart, preserved saved agents, and missing-reference rejection without fallback or new dispatch.
Prove malformed configuration fails before state creation, scoped credentials stay private, and forged native errors cannot supply displayed text.
Finish with the existing strict check and default suite, including all 65 baseline cases.
Save command results and feature evidence, update status, and obtain parent review before S2.

## S2: Create, list, and open through Terminal/Application

Implement native metadata, paginated listing, empty creation, durable selection, recovery generalization, and joined handover in the existing Modules.
Wire `/new`, `/list`, and `/open` through actual Terminal commands. Keep management text out of model context.
Prove one-store creation/list/open, stable IDs, latest-answer replay once, retained context, independent Clients, and restart selection.
Prove the source observes/submits during staging and survives confirmed pre-commit rejection.
Separate the original borrowed lifetime from command waits and source private attachment cancellation.
After success, cancel the command wait and detach the old source. The replacement must still observe and submit.
Cancel the original borrowed lifetime and require replacement detach without ending another Client.
Prove raw commit ownership, bounded staging, truthful committed/uncertain outcomes, and Host stop instead of sealed-source reuse.
Preserve non-joining native observation drain while joining owned projector callbacks and mandatory handover cleanup.
Finish with strict checking, the default suite, actual Terminal/Application/SQLite feature proof, saved evidence, and parent review before S3.

## S3: Rename, logical delete, and complete proof

Wire title-only `/rename` and confirmed `/delete` through actual Terminal/Application and the same metadata/admission path.
Keep title and history on disk. Refuse current/startup/attached/opening targets and all-store unfinished work.
Recheck exact title, membership, lifetime, pins, and native tasks/submissions after human confirmation outside the lane.
Prove cancelled/changed-title confirmation, pagination, owned work, competing raw admission, and deletion rejection after uncertain admission.
Complete five-operation one-store/restart proof, hidden-root selection, retained deleted history, model/default proof, and no command/confirmation dispatch.
Exercise missing saved dependencies across selected and recovering Conversations before resume, without replacement, history erasure, or resubmission.
Complete cancellation, stale-callback, borrowed-stream, cleanup, and fatal-handover cases from Program Design.
Finish operator documentation and verification notes. Record remaining live/manual/P6 gaps without claiming a fix.
Finish with strict checking, the default suite, complete offline feature evidence, and parent review of the completed scope.

## Fixed limits for every slice

- Keep three production Modules, one native Harness/SQLite owner, private source/settings copy-on-write behavior, and unchanged native pins.
- Add no dependency, lock change, extra production framework, store, or global configuration. Use actual native fixtures and test-owned data only.
- Preserve all 65 baseline cases, the cwd regression, original acceptance prompts/assertions/budgets, and actual write-admission guards. Only required catalog setup changes.
- Keep credentials runtime-only. Use authentic internally created errors for curated messages and retain raw causes privately.
- Do not touch user/server stores, `.env`, authentication files, global configuration, downloads, tool prompts, or P6 behavior.
- Real-model/live acceptance is neither required nor authorized. No source/test/configuration/example/README changes or executions occur in this documentation pass.

Self-review: each slice changes a working path end to end and ends with observable proof and review.
The order resolves Host configuration before command lifecycle changes, then completes metadata mutation and safety on that proven path.
Evidence handoff: `.test-output/conversations-models-slices-handoff/handoff.json`.
