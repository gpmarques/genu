# Product: typed, single-tool development workflow

## Problem

Developers want stronger checks when changing genu and a consistent way to install, check, test and run it, without changing the terminal experience or losing existing conversations.

## Success metric

Zero new failing behavioral checks relative to the published baseline: preserve all 46 existing offline checks, add an explicit static-type check with zero errors, and verify that existing saved conversations can still be reopened. Previously failing or unverified real-world acceptance remains explicitly reported, not converted into a pass.

## Announcement — the blog post before the feature

Genu gains a type-checked development workflow with one primary toolchain. The terminal experience stays the same, and existing conversations continue without a manual conversion or resubmission. Streaming, interruption, cleanup and shared-client behavior retain their existing protections. This change does not claim to resolve the current inconsistent model/tool responses or complete the outstanding real-terminal and recovery validation.

## User-visible scope

- Preserve input, output, labels, colors, streaming, quitting and interruption behavior.
- Preserve the meaning and precedence of existing settings, including optional settings loading.
- Preserve saved conversations and their working directories; do not require users to delete or convert existing state.
- Provide an explicit type-check step and a consistent developer workflow; exact commands and supported runtime policy belong to the architecture proposal.
- No new features, model/server changes, prompt tuning, startup-lock work or relaxed acceptance criteria.

## Screens

No UI changes. Reuse the [approved terminal mockup](../terminal-agent/mockups/terminal.html); no new screen or visual redesign is proposed.

## Approval boundary

This approves the migration's outcomes and exclusions only. Runtime selection, compatibility policy, dependencies, environment handling, file changes and implementation steps belong to the subsequent migration gates. After this Product approval, the user delegated subsequent approvals to autonomous self-review with verifiable evidence; see the migration status. The original terminal-agent gates remain historical approvals; this migration does not restart them or declare their unfinished acceptance complete.
