import inputPrompt from '@inquirer/input';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { finished } from 'node:stream/promises';
import { randomUUID } from 'node:crypto';
import { withCancel, awaitWithContext } from '@earendil-works/chord/context';
import type { Context } from '@earendil-works/chord';
import type { TaskId } from '@earendil-works/pi-durable';
import { isManagementFailure, type Application, type Answer, type Client, type StartupWarningKey, type View } from './application.ts';
import { singleLine } from './conversations.ts';

export type TerminalStreams = {
  input: NodeJS.ReadableStream & { isTTY?: boolean };
  output: NodeJS.WritableStream & { isTTY?: boolean; columns?: number; rows?: number };
};
export type StartupWarningOutput = {
  handedOff(key: StartupWarningKey): void;
  endOpening(outcome: 'failed' | 'discarded'): void;
};
export const STARTUP_INTERRUPTION_WARNING = 'A tool call was interrupted. Genu cannot confirm what changed.';
type Segment = { thinking: string; text: string; tools: Map<string, string>; finalId?: Answer['entryId'] };
type Script = { sourceShown?: boolean; resultId?: Answer['entryId']; steps: Map<string, { status: string; output: string }> };
const chatHelp = `Chat commands:
  /help                 Show these commands.
  /new [title]          Start a chat in this workspace.
  /list                 List chats in this store.
  /open <id>            Open a saved chat by its ID.
  /rename <id> <title>  Change a chat title.
  /delete <id>          Hide a chat after confirmation. Its data stays saved.
  /quit                 Close this chat window.`;

function bounded(text: string) {
  return text.length <= 4096 ? text : `${text.slice(0, 4096)}\n[truncated]\n`;
}
function escapeControls(text: string) {
  return text.replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f\p{Bidi_Control}]/gu,
    character => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

// Pending I/O keeps only this guard after Terminal releases its application/display state.
function outputWriter(output: TerminalStreams['output'], notify: ((error: unknown) => void) | undefined) {
  let pending = 0;
  let released = false;
  let stopped = false;
  const nativeWrites = new Map<Uint8Array, () => void>();
  const onError = (error: unknown) => notify?.(error);
  output.on('error', onError);
  function writeNative(text: Uint8Array, callback: (error?: Error | null) => void) {
    if (stopped) { callback(); return; }
    pending++;
    function written(error?: unknown) {
      if (error) onError(error);
      pending--;
      // Keep the original thrown value at the Node callback seam, without replacing its identity.
      callback?.(error as Error | null | undefined);
      if (released && pending === 0) setImmediate(() => output.removeListener('error', onError));
    }
    const onNativeWrite = nativeWrites.get(text);
    nativeWrites.delete(text);
    try {
      onNativeWrite?.(); // The borrowed write owns the line even on backpressure or a late failure.
      output.write(text, written);
    } catch (error) { written(error); }
  }
  // Queue on an owned stream so cancelled prints never enter the borrowed stream's queue.
  const forwarding = new Writable({ write(chunk, _encoding, callback) { writeNative(chunk, callback); } });
  forwarding.on('error', onError);
  function write(text: string | Uint8Array, onNativeWrite?: () => void) {
    if (stopped) return;
    if (!onNativeWrite) { forwarding.write(text); return; }
    const chunk = Buffer.from(text);
    nativeWrites.set(chunk, onNativeWrite);
    forwarding.write(chunk);
  }
  function stop() { stopped = true; nativeWrites.clear(); }
  return {
    write, stop,
    drain() {
      const drained = finished(forwarding, { cleanup: true });
      void drained.catch(() => {});
      forwarding.end();
      return drained;
    },
    promptOutput() {
      // Inquirer ends its destination, so each prompt owns a fresh forwarding stream.
      // Acknowledge queueing here so prompt bytes enter the shared queue before Inquirer settles.
      const stream = new Writable({ write(chunk, _encoding, callback) { write(chunk); callback(); } });
      for (const key of ['isTTY', 'columns', 'rows'] as const) {
        Object.defineProperty(stream, key, { get: () => output[key] });
      }
      stream.on('error', onError);
      stream.once('close', () => stream.removeListener('error', onError));
      return stream;
    },
    async finish() {
      stop();
      // Observe errors already due this event turn, never wait for a blocked write callback.
      await new Promise(resolve => setImmediate(resolve));
      notify = undefined;
      released = true;
      if (pending === 0) output.removeListener('error', onError);
    },
  };
}

/**
 * A Client. It receives no native Storage or Harness handles.
 */
export async function runTerminal(application: Application, { input, output }: TerminalStreams, context: Context,
  onStop?: () => void, shellFolder?: string, startupWarning?: StartupWarningOutput): Promise<void> {
  const local = withCancel(context);
  const signal = local.context.abortSignal!;
  const segments = new Map<TaskId, Segment>();
  const scripts = new Map<string, Script>();
  const shownNotices = new Set<string>();
  let completedId = 0;
  let currentTask: TaskId | undefined;
  let ownWait = false;
  let commandWait = false;
  let lineOpen = false;
  let label: string | undefined;
  let ready = Promise.withResolvers<void>();
  let readyResolved = false;
  void ready.promise.catch(() => {});
  let attachment: Client | undefined;
  const initialToken = {};
  let activeToken = initialToken;
  let opening = startupWarning;
  function endOpening(outcome: 'failed' | 'discarded') {
    opening?.endOpening(outcome);
    opening = undefined;
  }
  let pendingToken: object | undefined;
  let clientFailure: unknown;
  let outputFailure: unknown;
  let primary: unknown;
  let reader: ReturnType<typeof createInterface> | undefined;
  const cleanupErrors: unknown[] = [];
  let stopping = false;
  function notifyStop() {
    if (signal.aborted) {
      endOpening('discarded');
      writer.stop();
    }
    if (stopping) return;
    stopping = true;
    try { onStop?.(); } catch (error) { cleanupErrors.push(error); }
  }
  const writer = outputWriter(output, failOutput);
  signal.addEventListener('abort', notifyStop, { once: true });
  if (signal.aborted) notifyStop();
  function failOutput(error: unknown) {
    outputFailure ??= error;
    local.cancel(error);
  }
  function write(text: string, onNativeWrite?: () => void) {
    if (outputFailure) throw outputFailure;
    writer.write(text, onNativeWrite);
  }
  const color = process.env.NO_COLOR === undefined && process.env.FORCE_COLOR !== '0' &&
    (process.env.FORCE_COLOR !== undefined || (output.isTTY && process.env.TERM !== 'dumb'));
  const prefix = (name: string) => color ? `\x1b[36m${name}>\x1b[0m ` : `${name}> `;
  function newLine() {
    if (lineOpen && !outputFailure) write('\n');
    lineOpen = false;
    label = undefined;
  }
  function print(name: string, text: string) {
    if (!text) return;
    if (label !== name) { newLine(); write(prefix(name)); label = name; }
    write(text);
    lineOpen = !text.endsWith('\n');
    if (!lineOpen) label = undefined;
  }
  function segment(taskId: TaskId): Segment {
    if (!segments.has(taskId)) segments.set(taskId, { thinking: '', text: '', tools: new Map() });
    return segments.get(taskId)!;
  }
  function replaceAware(state: Segment, name: string, key: 'thinking' | 'text', value: string) {
    const old = state[key];
    if (value === old) return;
    if (!value.startsWith(old)) newLine();
    print(name, value.startsWith(old) ? value.slice(old.length) : value);
    state[key] = value;
  }
  function prune() {
    if (!ownWait) {
      for (const task of segments.keys()) if (task !== currentTask) segments.delete(task);
    }
  }
  function final(answer: Answer | undefined, ownResult = false) {
    if (!answer || (!ownResult && answer.entryId <= completedId)) return;
    const state = segment(answer.taskId);
    if (state.finalId === answer.entryId) return;
    state.finalId = answer.entryId;
    // A delayed A must use A's offsets even when B has identical text.
    if (answer.taskId !== currentTask) newLine();
    replaceAware(state, 'agent', 'text', answer.text);
    completedId = Math.max(completedId, answer.entryId);
    newLine();
    prune();
  }
  function scriptLine(label: string, text: string) {
    newLine(); print(label, text); newLine();
  }
  function scriptBlock(text: string, indent: string) {
    if (!text) return;
    write(indent + escapeControls(text).replace(/\n(?!$)/g, `\n${indent}`) + (text.endsWith('\n') ? '' : '\n'));
  }
  function renderScripts(activities: View['codemode'] = []) {
    for (const key of scripts.keys()) if (!activities.some(activity => activity.key === key)) scripts.delete(key);
    for (const activity of activities) {
      let state = scripts.get(activity.key);
      if (!state) { state = { steps: new Map() }; scripts.set(activity.key, state); }
      if (!state.sourceShown && activity.code !== undefined) {
        scriptLine('codemode', 'program');
        scriptBlock(bounded(activity.code), '  ');
        state.sourceShown = true;
      }
      for (const step of activity.steps) {
        const name = escapeControls(step.name.slice(0, 256)).replaceAll('\n', '\\u000a');
        const status = `${name} ${step.state}`;
        const previous = state.steps.get(step.key);
        if (previous?.status !== status) scriptLine('  tool', status);
        const output = bounded(step.output);
        if (output && output !== previous?.output) {
          scriptBlock(previous && output.startsWith(previous.output) ? output.slice(previous.output.length) : output, '    ');
        }
        state.steps.set(step.key, { status, output });
      }
      if (activity.result && activity.result.entryId !== state.resultId) {
        scriptLine('codemode', `result (${activity.result.isError ? 'error' : 'ok'})`);
        scriptBlock(bounded(activity.result.text), '  ');
        state.resultId = activity.result.entryId;
      }
    }
  }
  function appendNotice(key: string, text: string, onNativeWrite?: () => void) {
    if (shownNotices.has(key)) return;
    shownNotices.add(key);
    newLine();
    write(`${text}\n`, onNativeWrite);
  }
  function render(view: View) {
    renderScripts(view.codemode);
    const firstInput = view.recoveredInterruption;
    if (firstInput !== undefined) {
      const conversationId = view.conversation.id;
      const original = activeToken === initialToken ? opening : undefined;
      appendNotice(`recovery:${conversationId}:${firstInput}`, STARTUP_INTERRUPTION_WARNING,
        original && (() => original.handedOff({ conversationId, firstInput })));
    }
    if (input.isTTY && output.isTTY && view.blockingCompactions) {
      for (const taskId of view.blockingCompactions) {
        appendNotice(`compaction:${view.conversation.id}:${taskId}`, 'Summarizing older messages before replying.');
      }
    }
    if (view.response && currentTask !== view.response.taskId) newLine();
    if (view.response) {
      currentTask = view.response.taskId;
      const response = view.response;
      const state = segment(response.taskId);
      replaceAware(state, 'thinking', 'thinking', response.thinking);
      replaceAware(state, 'agent', 'text', response.text);
      for (const tool of response.tools) {
        const status = `${tool.name} ${tool.state}`;
        if (state.tools.get(tool.key) !== status) {
          newLine(); print('tool', status); newLine(); state.tools.set(tool.key, status);
        }
        const key = `output:${tool.key}`;
        const old = state.tools.get(key) ?? '';
        if (tool.output !== old && tool.output) {
          newLine(); print('tool', tool.output.startsWith(old) ? tool.output.slice(old.length) : tool.output); newLine();
        }
        state.tools.set(key, tool.output);
      }
      const keys = new Set(response.tools.flatMap(tool => [tool.key, `output:${tool.key}`]));
      for (const key of state.tools.keys()) if (!keys.has(key)) state.tools.delete(key);
    }
    final(view.completed);
    currentTask = view.response?.taskId;
    if (view.problem) {
      newLine(); print('error', `${view.problem.code}: ${view.problem.message}`); newLine();
      endOpening(firstInput !== undefined && view.problem.startupInput === firstInput ? 'failed' : 'discarded');
      ready.reject(Object.assign(new Error(view.problem.message), { code: view.problem.code }));
    } else if (!view.pending) {
      endOpening('discarded');
      readyResolved = true;
      ready.resolve();
    } else if (readyResolved) {
      ready = Promise.withResolvers<void>();
      readyResolved = false;
      void ready.promise.catch(() => {});
    }
    prune();
  }
  function observer(token: object) {
    let initial = true;
    return (view: View) => {
      if (stopping || signal.aborted) return;
      if (token !== activeToken) {
        if (token !== pendingToken) return;
        endOpening('discarded');
        activeToken = token;
        pendingToken = undefined;
        newLine();
        segments.clear();
        scripts.clear();
        completedId = 0;
        currentTask = undefined;
        ownWait = false;
        ready = Promise.withResolvers<void>();
        readyResolved = false;
        void ready.promise.catch(() => {});
      }
      if (initial) {
        initial = false;
        newLine();
        const title = view.location ? singleLine(view.conversation.title, 240) : view.conversation.title;
        print('conversation', `${view.conversation.id}: ${title} (current)`);
        newLine();
        if (view.location) {
          const { cwd, model } = view.location;
          write(`Workspace: ${singleLine(cwd)}\n`);
          if (shellFolder !== undefined && shellFolder !== cwd) write(`Shell folder: ${singleLine(shellFolder)}\n`);
          write(`Model: ${singleLine(`${model.provider}/${model.modelId}`, 240)}\n`);
        }
      }
      render(view);
    };
  }
  function watchEnd(client: Client, token: object) {
    void client.closed.then(end => {
      if (token !== activeToken) return;
      // The Host closes on normal stop too; that expected closure must not cancel output drain.
      if (stopping && end.reason === 'host_closed') return;
      if (end.reason === 'failed' || end.reason === 'observer_failed') {
        clientFailure = end.error ?? new Error('The Client failed.');
        if (token === initialToken && !signal.aborted) endOpening('failed');
      }
      if (end.reason !== 'detached') local.cancel(end.error ?? new Error('The Application closed.'));
    });
  }
  function commandError(message: string) {
    newLine(); print('error', message); newLine();
  }
  const stop = () => local.cancel();
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  try {
    // Piped lines are buffered by Node while an answer runs, not dropped between prompts.
    let inputClosed = false;
    if (!input.isTTY) {
      reader = createInterface({ input, crlfDelay: Infinity, terminal: false });
      reader.once('close', () => { inputClosed = true; });
    }
    const lines = reader?.[Symbol.asyncIterator]();
    try { attachment = await application.attach(application.defaultConversationId, observer(initialToken), local.context); }
    catch (error) {
      if (!signal.aborted) endOpening('failed');
      throw error;
    }
    watchEnd(attachment, activeToken);
    if (shellFolder !== undefined) write('Type /help for chat commands.\n');
    let nextLine = lines?.next();
    void nextLine?.catch(() => {});
    async function readLine(name: string): Promise<string | undefined> {
      if (input.isTTY) {
        if (!input.readable) local.cancel();
        input.once('end', stop);
        try {
          return await inputPrompt({ message: `${name}>`, theme: { prefix: '', style: { message: (value: string) => value } } },
            { input, output: writer.promptOutput(), signal });
        } finally { input.removeListener('end', stop); }
      }
      write(prefix(name));
      const line = await awaitWithContext(nextLine!, local.context);
      if (line.done) { write('\n'); return; }
      const stopOnEOF = !inputClosed;
      // A buffered next line is not EOF, even after the underlying stream closes.
      nextLine = lines!.next();
      void nextLine.then(next => {
        if (next.done && stopOnEOF && (ownWait || commandWait)) local.cancel();
      }, () => {});
      return line.value;
    }
    while (!signal.aborted) {
      await awaitWithContext(ready.promise, local.context);
      newLine();
      let text = await readLine('you');
      if (text === undefined) break;
      const unsafeCommand = text.trimStart().startsWith('/') && /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(text);
      if (!input.isTTY) write(unsafeCommand ? '[invalid command]\n' : `${text}\n`);
      if (unsafeCommand) {
        commandError('A command must be one line without control characters.');
        continue;
      }
      text = text.trim();
      if (!text) continue;
      if (!attachment) throw new Error('The Client is not attached.');
      const source: Client = attachment;
      if (text.startsWith('/')) {
        const command = /^(\/\S+)(?: +(.*))?$/u.exec(text);
        const name = command?.[1], argument = command?.[2];
        if (name === '/quit' && argument === undefined) break;
        if (name === '/help' && argument === undefined) {
          print('help', chatHelp); newLine();
          continue;
        }
        if (!command || (name !== '/new' && name !== '/list' && name !== '/open' && name !== '/rename' && name !== '/delete') ||
            (name === '/list' && argument !== undefined)) {
          commandError('Use /new [title], /list, /open <id>, /rename <id> <title>, /delete <id>, or /quit. Type /help for details.');
          continue;
        }
        const rename = name === '/rename' ? /^(\S+) +(.+)$/u.exec(argument ?? '') : undefined;
        if (name === '/rename' && !rename) {
          commandError('Use /rename <id> <title> with a nonempty title.');
          continue;
        }
        const idText = name === '/rename' ? rename![1] : argument;
        if ((name === '/open' || name === '/rename' || name === '/delete') &&
            (!idText || !/^[1-9][0-9]*$/.test(idText) || !Number.isSafeInteger(Number(idText)))) {
          commandError(`Use ${name} with a positive decimal ID, without signs or leading zeros.`);
          continue;
        }
        const sourceToken = activeToken;
        commandWait = true;
        try {
          if (name === '/list') {
            for (const row of await source.list(local.context)) {
              print('conversation', `${row.id}: ${row.title}${row.current ? ' (current)' : ''}`);
              newLine();
              for (const problem of row.problems) commandError(`${problem.code}: ${problem.message}`);
            }
          } else if (name === '/rename') {
            const row = await source.rename(Number(idText), rename![2]!, local.context);
            print('conversation', `${row.id}: ${row.title}`); newLine();
          } else if (name === '/delete') {
            const row = (await source.list(local.context)).find(row => row.id === Number(idText));
            if (!row) { commandError(`Conversation ${idText} is unavailable.`); continue; }
            if (row.deleteRefusal) {
              const reason = { current: 'it is current in this Client', startup_selected: 'it is the saved startup selection',
                attached: 'a Client is attached', opening: 'it is being opened', work_pending: 'the store has pending work' }[row.deleteRefusal];
              commandError(`Cannot logically delete Conversation ${row.id}: ${reason}.`);
              continue;
            }
            print('warning', `Logical delete Conversation ${row.id} ${JSON.stringify(row.title)}? It will leave normal use. Its title and history remain in saved data. This does not erase data. Type DELETE ${row.id} to confirm, or press Enter to cancel.`);
            newLine();
            const confirmation = await readLine('confirm');
            if (confirmation === undefined) break;
            if (!input.isTTY) write(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(confirmation) ? '[invalid confirmation]\n' : `${confirmation}\n`);
            if (confirmation !== `DELETE ${row.id}`) { commandError('Logical deletion cancelled.'); continue; }
            const deleted = await source.delete({ id: row.id, title: row.title }, local.context);
            print('conversation', `Logically deleted Conversation ${deleted.id}. Its title and history remain in saved data.`);
            newLine();
          } else {
            const token = {};
            pendingToken = token;
            const replacement: Client = name === '/new'
              ? await source.create(argument, observer(token), local.context)
              : await source.open(Number(argument), observer(token), local.context);
            attachment = replacement;
            watchEnd(replacement, token);
          }
        } catch (error) {
          pendingToken = undefined;
          if (signal.aborted) throw error;
          if (activeToken === sourceToken && isManagementFailure(error) &&
              (error.selection?.state === 'unchanged' || (!error.selection && error.mutation === 'none'))) {
            commandError(`${error.code}: ${error.message}`);
            if (error.code === 'TitleChanged') commandError('Run /delete again to review the current title and confirm.');
            if (error.createdId !== undefined) commandError(`Conversation ${error.createdId} was created but not opened.`);
          } else throw error;
        } finally { commandWait = false; }
        continue;
      }
      ready = Promise.withResolvers<void>();
      readyResolved = false;
      // Attach a handler immediately: a problem view can arrive before the foreground wait completes.
      void ready.promise.catch(() => {});
      ownWait = true;
      try {
        const result = await source.submit({ text, requestId: randomUUID() }, local.context);
        if (result.receipt.status !== 'done' || !result.answer) throw new Error('The input ended without an answer.');
        final(result.answer, true);
      } finally { ownWait = false; prune(); }
    }
  } catch (error) {
    primary = clientFailure ?? (signal.aborted ? undefined : error);
    if (outputFailure && error !== outputFailure &&
        !(error !== null && (typeof error === 'object' || typeof error === 'function') && 'cause' in error && error.cause === outputFailure)) primary ??= error;
  } finally {
    notifyStop();
    if (!signal.aborted && primary === undefined && cleanupErrors.length === 0) {
      try {
        newLine();
        await awaitWithContext(writer.drain(), local.context);
      } catch (error) { if (!signal.aborted) cleanupErrors.push(error); }
    }
    local.cancel();
    try { reader?.close(); } catch (error) { cleanupErrors.push(error); }
    try { if (attachment) await attachment.detach(); } catch (error) { cleanupErrors.push(error); }
    segments.clear();
    scripts.clear();
    shownNotices.clear();
    process.removeListener('SIGINT', stop);
    process.removeListener('SIGTERM', stop);
    signal.removeEventListener('abort', notifyStop);
    await writer.finish();
  }
  const errors = [primary === undefined ? clientFailure : primary, ...cleanupErrors, outputFailure]
    .filter((error, index, all) => error !== undefined && all.indexOf(error) === index);
  if (errors.length === 1) throw errors[0];
  if (errors.length) throw new AggregateError(errors, 'Terminal and cleanup failed.');
}
