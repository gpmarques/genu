# Gate 3 review — first draft

**Reviewer:** `genu-review-interface-comparison`, independent and read-only.
**Verdict:** **REJECT for Gate 3 readiness.**
**Reviewed draft SHA-256:** `2ad6677a6427037d4eef131395795ea8e840534c1def6900bec60dedbcfe9cf5`.
Parent verified that the draft still matched this hash before recording the review.

## Findings to resolve

1. **P1 — Owned cancellation children.** The draft accepts borrowed caller Contexts but says detach cancels Client Contexts. Two Clients can share a caller Context. Specify borrowed Context → private attachment child → per-wait child; cancel only owned children and combine caller/attachment cancellation. Chord `dist/context/index.js:53–68` supports derived Contexts/private cancellation handles; mandatory cleanup derives separately with `withoutAbortSignal`.
2. **P1 — Final-to-stream identity.** Live `response.key` has no corresponding identity in `Answer`/`Result`. Delayed final A can arrive after B starts; equal text cannot establish identity. Define and justify the link, including replacement/collapse, and test successive identical-text answers with delayed reconciliation.
3. **P1 — Thinking must actually stream.** The real check currently requires multiple growing answer snapshots but only thinking-before-answer. Require timestamped, multiple growing readable-thinking snapshots while generation remains active, followed by incremental answer output.
4. **P1 — Bounded follow-up.** The 150-second bound ends at recovered settlement/render although the case also requires a follow-up. Give that follow-up an explicit bounded deadline, or include it clearly in a total bound.
5. **P2 — Directory versus file.** `CHAT_DATA_DIR` must name the directory; derive `state.sqlite` within it. The proposed default directory is `.genu/`, not `.genu/state.sqlite`.

## Confirmed facts and limits

The reviewer confirmed repeat-safe close behavior for the selected native SQLite and MemoryStorage adapters, allowing failed-open cleanup to use existing contracts rather than custom once-close bookkeeping. Do not generalize this to all custom Storage implementations without evidence.

Pi AI exposes HTTP-response observation at `dist/api/openai-completions.js:202`; this is not first-body-byte evidence. Provider constructor/default configuration remains unconfirmed. Model constants match existing recorded evidence. Applicable dependency notices must be preserved; this does not establish a mandatory standalone notices filename.

The Application Interface earns Depth and Locality, and the three-source-file layout needs no extra public layer. Admission remains a known unresolved requirement, not a new finding or permission to reopen the approved Architecture. The recovery stall remains unproved/unfixed.

Checks were read-only plan/native-source inspection, Git metadata, and draft hashing. No tests, imports, database/model/server calls, or writes were run by the reviewer. Real acceptance and manual TTY evidence remain required. Neither this review nor a later corrected draft supplies user Gate 3 approval.

## Focused re-review — five findings closed

**Revised draft SHA-256:** `5796313fc46ac6fc6a96871e944a1f3722409514e4bc0e9cb2f177394ce7e61d` (parent checked before further revision).
**Verdict:** original five findings closed at design level; **REJECT for full Gate 3 readiness**.

Owned child cancellation, native task attribution, incremental-thinking assertions, the whole-follow-up deadline, and directory handling are now correctly specified. Selected native Storage cleanup and the explicit manual-TTY requirement are also supported. No runtime behavior is thereby proved.

**Remaining P2:** retire display bookkeeping for non-final tool-round generations. Native `pi-durable/dist/harness/generation.js:450–560` can commit an assistant/tool round and hand over without settling an input against that earlier entry. Retire such state after committed handover/termination and drained delivery, keeping only segments needed by outstanding own results. Add several non-final tool rounds followed by a delayed final; no new public layer is needed.

### Provider facts now established

- `createProvider` accepts `baseUrl`, required auth configuration, baseline models, and `api: openAICompletionsApi()`: `pi-ai/dist/models.d.ts:211–252`.
- Caller options survive `Models.applyAuth`, dispatch, Completions `streamSimple`, and `buildBaseOptions`, which preserves `onResponse`: `models.js:422–460,603–604`, `api/openai-completions.js:518–530`, `api/simple-options.js:18–40`.
- Completions uses `model.baseUrl`; without an API key or recognized authorization header, it throws before sending: `api/openai-completions.js:34–39,532–564`. Unauthenticated local use therefore needs an explicit nonempty application placeholder, not an assumed keyless SDK default.
- The recorded localhost endpoint/model settings are Application configuration. HTTP-response receipt is not first-body-byte evidence. `onResponse` has no task identity: limit correlation to serial acceptance requests; never assume a global current-task value is safe under concurrent calls.

Admission remains the known unresolved decision. Provider facts must be incorporated and the P2 retirement rule corrected before further readiness assessment. The recovery stall remains unproved/unfixed. This re-review performed only document/source inspection, Git status, and hashing; no runtime checks or writes.

## Subsequent correction — recorded, not full gate approval

The author added retirement after committed handover/termination and drained delivery, preserving only current state and state needed by outstanding own results. Ambiguous own results retain candidate segments until resolution/cancellation; obsolete segments and deduplication IDs are then pruned, and detach clears them. The behavioral plan now includes several non-final tool rounds followed by delayed finals. Parent checked that the document includes these rules; this is not a new independent full-readiness verdict.

The draft now records the confirmed native provider/auth construction, an explicit proposed non-secret local compatibility placeholder, complete onResponse forwarding, and serial-only HTTP attribution with overlap/ambiguity treated as non-passing. Parent also clarified the cleanup wording so it cannot imply cancellation of a borrowed shared Context.

No runtime proof or new ownership mechanism was added. Gate 3 remained provisional at this point because startup exclusivity had no selected, verified mechanism; the old recovery stall remained an acceptance blocker.

## Final independent review — APPROVE for design readiness

The user subsequently deferred automatic duplicate-start protection. One running genu instance per store remains an explicit operating precondition; no DB flag, OS guard, or platform restriction was adopted. The final review uses this current scope, not the superseded enforcement blocker.

**Reviewed SHA-256:** `9c659ee22a449e66dc23af6b3554a8aed5c6b8b1c9b73813fbb1a76da4f4acad`. Parent independently confirmed the current file matches.
**Verdict:** **APPROVE for Gate 3 design readiness. No findings.** This is not user Gate 3 approval.

All five original findings remain closed. The later display-retirement P2 is also closed: committed handover/termination and drained delivery allow pruning of non-final segments and IDs, while outstanding own results retain required candidate state. Behavioral checks cover delayed finals and non-final tool rounds without exposing private maps or adding public layers.

The complete design preserves the three-source-file shape, native composition, Client isolation, input-admission uncertainty/deduplication, task attribution, native-resource cleanup ordering, confirmed provider configuration, and serial-only HTTP observations. All six Product checks, actual incremental thinking, manual real-TTY evidence, separate bounded recovery/follow-up checks, and confirmed old-host exit before sequential reopen remain required.

The reviewer read the current status/Architecture, complete Program Design, approved Product, and review history, checked the draft hash and Git status, and performed no new source research or writes. No imports, implementation, runtime tests, database/model/server calls, installs, or Git mutations occurred.

Recovery, real model compatibility, streaming, cleanup, and acceptance outcomes remain unproved. Approval concerns the PROGRAM DESIGN only; it does not establish runtime correctness, approve Gate 4, or authorize implementation. The user subsequently received the expanded proposal and explicitly approved Gate 3, requested exactly one implementation slice, and required ponytail + karpathy-guidelines for implementation and ponytail-review for review. Gate 3 approval is recorded in status. Next is writing/reviewing the single-slice Gate 4 plan and obtaining its separate approval; no implementation is authorized yet.
