# Product: Codemode in Genu

## Problem

"I want Genu's model to use several tools together when it needs them
to answer me. I want to try it without changing how Genu works when
I open it as usual. When the model runs a program, I want to see what
it wrote and what the program did in the terminal."

## Success metric

One repeatable example must answer a question about a sample file.
With Codemode on, the model must read that file from a program and use
what it read in the answer. With Codemode off, Genu must offer zero
Codemode calls to the model in the same example. Ordinary tool calls
must still work. With Codemode on, the terminal must show the program,
at least one tool step before its run ends, and the script result
before the reply. Repeating an update must not repeat the same text.

## Announcement

You can turn on Codemode in Genu. The model can then write a short
program that calls tools Genu already provides. Genu shows that program,
its tool steps, and its result in the terminal. You still type your
question the same way. If you do
not turn it on, Genu offers the same tools as before.

## Screens

No new screen or terminal command.

## Scope

The model writes and runs the program. This pass does not add a command
for you to run a program yourself. It does not change how you find
commands or set up a model. When Genu restarts with work unfinished,
use the same Codemode setting. Changing that setting during unfinished
work is outside this pass. Show the program when it runs. Do not add
Pi's screen layout, timers, or controls for expanding the display.
