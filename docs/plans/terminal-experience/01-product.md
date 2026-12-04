# Product: Genu terminal experience

## Problem

“I want to install Genu once and open it in the folder where I work. I want to keep working in one project while I use Genu in another. I want to find and return to saved chats without learning how Genu is built.”

Today the guide assumes that the reader has the source checkout and knows how to connect a model. The launch command refers to Llama even when the user selects a different model. The chat prompt does not offer help until the user enters an unknown command.

## Success metric

Complete five out of five journeys using only the guide and terminal help. Start from a clean setup outside the Genu checkout with a supported model service available.

1. Install Genu, connect the model, and get a reply in Atlas.
2. Quit and reopen Genu in Atlas. Return to the same chat with its saved model and working folder.
3. Keep Atlas and Cedar open in two terminals. Get a reply from each. From a third terminal, search both workspaces for text from a saved reply. Try to open a second chat window for Atlas and follow the message that points to the first window.
4. Start with no model configuration. Follow the error instructions to set it up, then find commands from inside the chat.
5. Interrupt a chat in Atlas while Cedar is open. Keep working in Cedar without running work in Atlas. Reopen Atlas to recover the interrupted input without entering it again.

## Announcement

Install Genu once and type `genu` in the folder where you want to work. Connect a model once and use it across projects. You can have a chat open in Atlas and another in Cedar at the same time. Genu opens the last chat in your current workspace, or starts one if you have none. Search saved chats by title, folder, or words from a past prompt or reply. The guide shows you how to start a chat, find help, and return to your work.

## Screens

- `mockups/shell.html`: Open Genu in two workspaces, find help, and list or search saved chats from another terminal.
- `mockups/chat.html`: Read the active folder, use chat commands, and resume a chat in its workspace.

## Workspaces

A workspace is the folder where Genu works. You can have one live chat window for Atlas and one for Cedar. If the user tries to open a second live window for the same workspace, Genu tells them to use the existing window or quit it before trying again. This does not block other workspaces.

New chats use the current workspace. Saved chats keep their model and working folder. Interrupted work in one workspace does not run when the user starts or resumes a chat in another. Reopen the workspace with unfinished work to recover it. Do not move an existing chat or change its folder to make it available elsewhere.

## Saved chats

List recent chats in the current workspace. Show each chat's title and folder. The user can list or search across workspaces. To reopen a chat, choose it from a picker. The user does not have to type the folder or chat ID.

Search titles, folders, and saved prompts and replies. Do not include deleted chats, hidden reasoning, or raw tool records. If a message matches, show an excerpt and the chat details. Listing and searching work while chat windows are open. They do not change saved chats, start a chat, or send anything to the model.

The prompt manages chats in its active workspace. Use the shell to choose a chat from a different workspace. If that workspace already has a live window, say so and do not take it over. If Genu opens a chat from a different workspace, show its working folder before accepting input. A full transcript viewer is not part of this plan.

## Product boundaries

Send prompts inside the chat. Shell help works before model setup. If no model is set up, the startup message gives a command that leads to the setup guide. The user does not need the source checkout to follow it. Chat help is a local command, not a prompt to the model.

The guide starts with what Genu does, one install and model setup path, and the first chat. It then shows help, recovery, concurrent workspaces, and how to find a saved chat. Keep the source setup and test instructions apart from this path. The contributor path keeps access to its existing chats. Keep Codemode optional.

Do not add scripted prompts, a model server, a new chat interface, multiple live windows in one workspace, or automatic data migration. Subagents inside Genu are out of scope. This plan does not approve publication.
