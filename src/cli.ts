import { constants, lstatSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { access, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { matchLine, singleLine } from './conversations.ts';
import { checkStore, existingStateRoot, UnsafeStore, workspaceKey } from './workspaces.ts';
import type { readHistory, WorkspaceHistory } from './history.ts';
import type { ResumeChoice } from './picker.ts';

function incompleteInstall() {
  console.error('Genu could not find its installed files. Repeat the install steps in the Genu README.');
  process.exitCode = 1;
}

function localWorkspaceKey() {
  const folder = realpathSync(process.cwd());
  if (!statSync(folder).isDirectory()) throw new Error('Workspace is not a directory.');
  return workspaceKey(folder);
}

function readGroups(read: typeof readHistory, text?: string, localKey?: string, cached?: { key: string; groups: WorkspaceHistory[] }) {
  const root = existingStateRoot(homedir());
  const groups = [...(cached?.groups ?? [])];
  if (root !== undefined) {
    const keys = localKey === undefined ? readdirSync(root).filter(key => /^[0-9a-f]{64}$/.test(key)) : [localKey];
    for (const key of keys) {
      if (key === cached?.key) continue;
      const directory = join(root, key);
      if (localKey !== undefined && !lstatSync(directory, { throwIfNoEntry: false })) continue;
      const file = join(directory, 'state.sqlite');
      if (!checkStore(file)) continue;
      const group = read({ file, key }, text);
      if (group) groups.push(group);
    }
  }
  return groups.sort((a, b) => a.folder < b.folder ? -1 : a.folder > b.folder ? 1 : 0);
}

async function listChats(all: boolean, text?: string) {
  const history = await import('./history.ts').catch(() => undefined);
  if (!history) { incompleteInstall(); return; }
  try {
    const groups = readGroups(history.readHistory, text, all ? undefined : localWorkspaceKey());
    const empty = text !== undefined ? (all ? 'No matching chats. Try different text or run genu chats --all.' :
      'No matching chats in this workspace. Try genu chats --all with the same text.') :
      (all ? 'No saved chats. Run genu in a workspace to start one.' :
        'No saved chats in this workspace. Run genu to start one, or genu chats --all to list every workspace.');
    console.log(groups.length ? groups.map(({ folder, rows }) =>
      [`Workspace: ${singleLine(folder)}`, 'ID   Title', ...rows.flatMap(({ id, title, match }) => [
        `${id}    ${singleLine(title, 240)}`, ...(match ? [`    ${matchLine(match)}`] : []),
      ])].join('\n')).join('\n\n') : empty);
  } catch (error) {
    console.error(error instanceof UnsafeStore ? error.message : history.historyDiagnostic(error));
    if (all) console.error('To search one workspace, run genu chats there.');
    process.exitCode = 1;
  }
}

async function startChat(choice?: ResumeChoice) {
  const host = await import('./chat.ts').catch(() => undefined);
  if (host) process.exitCode = await host.runHost({ home: homedir(), choice });
  else incompleteInstall();
}

async function resumeChat(text?: string) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    console.error('genu --resume needs an interactive terminal. Run genu chats to list saved chats without one.');
    process.exitCode = 1;
    return;
  }
  const modules = await Promise.all([import('./history.ts'), import('./picker.ts')]).catch(() => undefined);
  if (!modules) { incompleteInstall(); return; }
  const [history, picker] = modules;
  let local: { key: string; groups: WorkspaceHistory[] } | undefined;
  let choice: ResumeChoice | undefined;
  try {
    choice = await picker.pickChat(scope => {
      if (scope === 'local') {
        const key = localWorkspaceKey();
        local = { key, groups: readGroups(history.readHistory, text, key) };
        return local.groups;
      }
      return readGroups(history.readHistory, text, undefined, local);
    }, process, text);
  } catch (error) {
    console.error(error instanceof UnsafeStore ? error.message : history.historyDiagnostic(error));
    process.exitCode = 1;
    return;
  }
  if (choice) await startChat(choice);
  else console.log('No chat opened.');
}

const [command, ...args] = process.argv.slice(2);
if (command === '--help' && args.length === 0) {
  const readme = fileURLToPath(new URL('../README.md', import.meta.url));
  const readable = await Promise.all([stat(readme), access(readme, constants.R_OK)])
    .then(([entry]) => entry.isFile(), () => false);
  if (!readable) incompleteInstall();
  else console.log(`Usage: genu
       genu --help
       genu chats [--all] [text]
       genu --resume [text]

  genu              Start or resume a chat in this folder.
  genu --help       Show this help.
  genu chats        List saved chats in this folder.
  genu chats --all  List saved chats in all workspaces.
  genu --resume     Choose a saved chat. Type to filter by title or folder.
                   Tab switches scope, Up/Down move, Enter opens, Esc/Ctrl+C cancel.

For chats or --resume, add one quoted search to find titles, folders, saved prompts or replies.
Put -- before search text that starts with a dash.

For model setup, read “Connect a model” in ${singleLine(readme)}.
Send messages inside a chat.`);
} else if (command === undefined) {
  await startChat();
} else {
  const all = command === 'chats' && args[0] === '--all';
  const search = args.slice(all ? 1 : 0);
  const escaped = search[0] === '--';
  const text = search[escaped ? 1 : 0];
  const validSearch = search.length === 0 || (search.length === (escaped ? 2 : 1) && text?.trim() &&
    (escaped || !text.startsWith('-')) && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(text));
  if (validSearch && command === 'chats') await listChats(all, text);
  else if (validSearch && command === '--resume') await resumeChat(text);
  else {
    console.error('Invalid command. Run genu --help.');
    process.exitCode = 2;
  }
}
