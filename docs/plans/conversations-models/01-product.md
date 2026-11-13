# Product: Conversations and models

Gate 1 is APPROVED by parent review under user-delegated authority, including the explicit startup amendment below. This is not a separate user approval. The static examples are not runtime proof. No feature implementation exists.

## Problem

I want to separate work into saved Conversations without starting another genu home. I want to find a Conversation and continue it later. I want to name it and remove it from normal use without losing its saved history.

I also want genu to stop assuming one fixed model identity. New Conversations must use my configured default. Existing Conversations must keep their saved model, even after I change that default.

## Success metric

The Conversation target is 5/5 user operations: create, list, open, rename, and logical delete. Demonstrate all five with test-owned Conversations in one existing store, using one database. Then restart and make sure that the saved result remains correct.

For model selection, the target is zero hardcoded model assumptions in production. Demonstrate at least two declared local model IDs together. Change the configured default and create a new Conversation with it. Reopen an older Conversation and make sure that its original model and execution configuration remain unchanged.

Then remove the older model's definition from test-owned configuration. Opening its saved Conversation must report the missing model without substitution or history erasure. Its saved model, working directory, and agent configuration must remain unchanged. No new model/tool work can start before validation. Native startup bookkeeping is allowed as described below. These are acceptance targets, not measured results.

## Announcement

Keep separate pieces of work in named Conversations inside the same genu home. Create a Conversation, find it by title and ID, and return to its latest answer. Rename changes only its title. Logical deletion removes a Conversation from normal use, but its title and history remain in saved data. New Conversations use your configured default model. Changing that default never changes an older Conversation's saved model.

## Screens

[Terminal mockup](mockups/terminal.html) shows ordinary commands, titles, stable IDs, current selection, last-answer replay, confirmation, and refusal examples. It also shows configured-default behavior and a clear missing-saved-model error. It is plain static HTML, not a running application. All transcript text and IDs are illustrative.

```mermaid
sequenceDiagram
    participant User
    participant Terminal
    participant Conversation
    User->>Terminal: chooses
    Terminal->>Conversation: opens
    Conversation-->>Terminal: returns
    Terminal-->>User: displays
```

## Conversation behavior

Use these commands at an idle `you>` prompt:

- `/new [title]` creates and opens an empty Conversation with the configured default provider/model. It copies no history. An omitted title uses `Untitled`.
- `/list` shows available Conversations with stable IDs, titles, and the current selection.
- `/open <id>` opens an existing available Conversation and displays only its latest successful answer once.
- `/rename <id> <title>` changes title metadata. It does not change messages, model context, or saved execution configuration.
- `/delete <id>` requests logical deletion after the safety refusals and explicit confirmation below.
- `/quit` keeps its existing exit behavior.

The five measured operations exclude `/quit`. List and open together provide the requested read experience. No full history browser is included.

IDs identify Conversations, not positions in the list. IDs do not need to be consecutive. Titles can repeat because IDs remain distinct. Rename requires a nonempty single-line title.

Known management commands and their errors stay local. They are not sent as user messages to a model. An unknown slash command reports an error instead of starting a model request. Ordinary non-command text retains the existing conversation behavior.

A successful create or open becomes the saved startup selection. A command rejected before its change commits leaves selection unchanged. Reopening starts with the saved available Conversation, without a picker. Fresh state opens its default Conversation with the configured provider/model.

During a switch, keep the old Client usable while the candidate opens. If acquisition, cancellation, or a known pre-commit rejection occurs, discard the candidate and retain the old Client and selection. After a selection change commits, do not claim that selection stayed unchanged. Complete mandatory handover cleanup even if the caller stops waiting. Report a committed or uncertain outcome truthfully. A critical post-commit cleanup failure requires Host teardown, not fake rollback or silent fallback.

An empty Conversation displays no invented answer. Opening an idle Conversation displays only its latest successful answer, not earlier messages or thinking. Saved context remains available for a follow-up.

Commands are idle-only. Do not add commands during generation or unfinished startup recovery. Opening and detaching do not cancel admitted work. Selection is not a promise that other saved work stops.

## Logical deletion and confirmation

Do not use logical deletion to erase private content. It removes a Conversation from normal use, but its title and history remain in saved data. Physical deletion and secure erasure are outside this feature.

Before confirmation, refuse logical deletion when the target is current or attached to a Client. Also refuse it while any saved work in the store remains unfinished. These are conservative Product limits. Architecture must establish their native coverage before implementation.

If the target is eligible, show its exact ID and title. Show this warning before the confirmation input:

> Logical delete Conversation 1 "Notes"? It will leave normal use. Its title and history remain in saved data. This does not erase data. Type DELETE 1 to confirm, or press Enter to cancel.

The number and title above are examples. Require the target ID in the confirmation. Empty input, a different answer, EOF, or an interrupt cancels the action and leaves the Conversation unchanged. Confirmation input never becomes a model prompt.

After success, report `Logically deleted Conversation 1. Its title and history remain in saved data.` The target disappears from normal lists and cannot be opened, renamed, or submitted to. Other Conversations retain their titles, history, and selection.

To remove the current Conversation from normal use, create or open another one first. No restore command, archive list, or automatic cancellation of unfinished work is included. The same visible rules apply to any eligible Conversation, including the original default.

## Model selection

A provider names a model service. Configure the supported provider/model pairs and an explicit default in genu's own configuration. Declare each model's required information. Genu must not guess it from a model name or choose the first model returned by a service.

Keep multiple local model IDs declared at the same time. New Conversations use the configured default and start without history. Existing Conversations keep their saved provider/model, working directory, and other saved configuration. Changing the default affects only new Conversations.

If a saved model definition is missing, report that exact missing provider/model pair clearly. Keep its saved model, working directory, and agent configuration. Retain saved history. Never switch it to the default, infer a replacement, or special-case Qwen. Production must contain no literal Qwen identity or compatibility branch.

The missing-model message is `Saved model unchanged; no replacement selected. Saved history retained.` It does not promise that native work-status bookkeeping is byte-for-byte unchanged.

The optional `GENU_MODELS_FILE` chooses genu's configuration file. A standard location and minimum complete example belong to Architecture. The exact file format belongs to later design. No model picker or model-changing command is required.

Keep credentials outside the configuration file and saved Conversation. Use them only at runtime for the intended provider. Do not scan global Pi credentials, sign in through OAuth, run credential commands, or automatically enable cloud services. No PiModelRuntime or global Pi configuration is added.

The existing local service must not be silently redirected to another service or API. Architecture must explicitly resolve `LLAMA_BASE_URL` and `LLAMA_API_KEY` support. No automatic `/models` selection, metadata inference, model download, or new provider framework is included.

## Parent-approved startup amendment

The parent reviewed and approved this narrow amendment under delegated authority. Missing configuration must not substitute or overwrite the saved model, working directory, or agent configuration. It must not erase history, resubmit input, or start new model/tool work before validation.

Opening can update unfinished-work status, finish already recorded outcomes, or retain interrupted text as an aborted partial response. This native bookkeeping is not a model replacement or history erasure. A missing-model startup therefore does not promise that all Conversation/history/task bytes remain unchanged. Normal metadata rejection and cancelled deletion still make no metadata change.

See [gate reviews](gate-reviews.md) for the rationale and parent re-review record. The amendment removes an overstrong planning promise, not a verified user safety requirement.

## Scope and proof

The implementation must preserve the existing terminal, native ownership, saved configuration, and no-resubmission behavior. It must not open another saved home to implement Conversation commands. Existing shell, output, cancellation, and cleanup behavior remain requirements.

Later proof uses only newly created test-owned workspaces and saved data. Demonstrate all five operations, confirmed and cancelled logical deletion, safety refusals, restart selection, last-answer replay, and a context-dependent follow-up. Management text and confirmation input must never become model prompts. Recovery of previously admitted work is separate and must remain observable. No demonstration can use user or demo Conversations.

Preserve all 64 existing offline cases and strict checking of all 11 baseline files. Add feature evidence without replacing those cases or weakening their assertions and deadlines. The separately authorized fixture portability correction passes all 64 original cases plus one regression. That baseline evidence does not implement or prove this feature. See [verification](verification.md).

Bun 1.4.4 is the required runtime. Historical migration evidence reports seven live passes and one P6 failure, `Missing successful native read.` Its cause remains unknown. Manual real-TTY and full original Product acceptance remain incomplete. This proposal does not resolve those gaps.

## Exclusions

- Physical deletion, secure erasure, direct SQL, or vendor changes.
- Another store, coding-agent session framework, or execution owner.
- A history browser, fork UI, picker, restore UI, or mid-run commands.
- Model/provider inference, silent saved-model fallback, or a Qwen-specific compatibility path.
- OAuth, global Pi authentication, or import commands.
- System-prompt changes, P6 fixes, server changes, or model downloads.

## Review boundary

The parent approved the original Product and explicitly approved the narrow startup amendment. The staged-switch requirements follow the parent's Architecture review correction. See [gate reviews](gate-reviews.md) for the reviewed snapshots, rationale, and limits. Revised Gate 2 subsequently passed separate parent and independent design review. Gate 3 documentation now requires its own parent review. Gate 4 and feature implementation remain unstarted and unauthorized.
