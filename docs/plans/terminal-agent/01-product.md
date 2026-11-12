# Product: genu terminal agent

Historical approval-time snapshot. Approval and verification statements describe that checkpoint, not current progress. See [current status](00-status.md). The requirements below are unchanged.

**Gate 1 — APPROVED by the user on 2026-10-27, following independent review approval with no findings.** This approves Product requirements, not Architecture or implementation.

## Problem

I want to keep using the familiar terminal agent, see its response as it happens, and return to the same saved conversation without managing chats. If I close it during unfinished work, reopening must recover and finish that work rather than leave it hanging or make me submit it again.

## Success metric

**Acceptance target: 100% of the six acceptance scenarios below pass before v1 is accepted.** These checks cover observable terminal behavior, not a latency promise. None has been run in genu. Recovery must be verified within a bounded test; a timeout is a failure, not a skipped check. Program Design will specify the concrete fixtures, time budget, and evidence required.

## Announcement — the blog post before the feature

genu brings the familiar terminal agent into its own local home for one user. Open it with `npm run chat:resume:llama` and continue the default saved conversation, with no chat selection or sign-in. Watch readable thinking when the model supplies it and see the answer arrive incrementally. Reopen after a normal quit to see only the last completed answer once—not earlier messages, earlier answers, or thinking—then continue with prior conversation context retained. If you interrupt unfinished work, reopening recovers it without resubmission; an interrupted model request may restart and regenerate, so exact-token continuation and identical wording are not promised.

## Screens

- [Terminal preview](mockups/terminal.html) — one illustrative, nonfunctional screen showing live thinking → answer, normal last-answer-only reopen, and desired interrupted-response restart; not evidence that recovery works.

## Scope

**In:** one local user; the existing terminal client and invocation; one default saved conversation; live readable model-provided thinking and answer streaming; normal reopen and unfinished-work recovery; ordinary terminal and coding-tool behavior at baseline parity. Work resumes when the client reopens; no independently running background application.

**Out:** accounts/authentication; create/list/switch conversation commands; a second client; a web service or plugin framework; new agent/tool capabilities; remote publication. Future clients should be possible without duplicating conversation or agent behavior, but none is part of v1.

**Initial state:** start fresh with separate genu state. Demo conversations and data remain untouched; no migration work is in v1.

## Approved user-facing acceptance scenarios

1. **Familiar start and default conversation.** Run `npm run chat:resume:llama` locally without sign-in or chat-selection commands. Send a message and receive a completed answer in the default conversation; subsequent openings use that same conversation.
2. **True live streaming.** For a response that supplies readable thinking, see it grow incrementally under `thinking>` before the answer grows under `agent>`, while the response is still in progress. No repeated chunks or duplicate final answer appear. A completed response revealed only at the end does not pass.
3. **No supplied thinking.** A response without readable thinking still streams its answer correctly. Hidden or redacted reasoning is not exposed or required; no invented thinking is shown.
4. **Normal quit and reopen.** After multiple completed turns, quit normally and reopen. At startup, replay only the last completed answer once: no earlier user messages, earlier answers, or reasoning are printed. This is not whole-history replay. Send a follow-up and continue that same conversation with prior context retained.
5. **Interrupted unfinished work.** Interrupt a response before completion, then reopen the same conversation without resubmitting the message. Pending work recovers and finishes within the agreed verification bound, rather than hanging. A model request may restart/regenerate with different wording; exact-last-token continuation is not required. The final conversation must not present a duplicated completed answer, and a follow-up must work.
6. **Ordinary terminal/tool parity.** Use familiar `you>`, `thinking>`, and `agent>` output, normal terminal input/quit behavior, and a representative existing coding-tool interaction. Its user-visible behavior remains at baseline parity; no new capability is needed to pass. Program Design will name the bounded parity fixtures.

## Risks and approval boundary

- Supplied baseline evidence supports real streaming and last-completed-answer-only reopen, not genu itself. A reference interruption-recovery attempt stalled at 150 seconds; its cause is unknown. This is now an acceptance blocker to diagnose and resolve, not an allowed v1 limitation or something presumed fixed by moving code.
- Readable thinking depends on what the model supplies. The streaming check needs a suitable fixture, not a requirement to reveal private reasoning.
- Source reuse and licensing are under separate audit, not settled here.
- Gate 1 is approved. Gates 2–4 still require independent review and explicit user approval; implementation cannot begin before Gate 4 approval. Demo test deferral does not waive genu verification.
