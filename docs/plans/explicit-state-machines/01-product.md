# Product: Make Genu's rules explicit

## Problem

"I want to see what Genu does when I switch chats, interrupt a reply, or
open it again. I want those rules to be easy to find when I work on Genu.
I do not want to change how I use Genu."

## Success metric

Zero unexpected differences in what Genu prints, what it saves, or how
it exits. Compare the same scripted examples before and after. Cover
opening, creating, switching, and deleting chats. Also cover answering
a question, restarting with work left to do, and stopping normally or
by interrupt.

## Announcement

Genu keeps the same commands and prompts. Your saved chats still open
as before. If you interrupt a saved question and reopen Genu, it follows
the same rules for finishing that work. This change makes those rules
easier to find and maintain.

## Screens

No UI changes.

## Scope

Cover the behavior from the audit: startup, saved chats, waiting for and
recovering answers, showing replies, reading input, and shutting down.
This is not a change to what Genu does. It is a change to how clearly
Genu's rules are written.
