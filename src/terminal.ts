import inputPrompt from '@inquirer/input';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { finished } from 'node:stream/promises';
import { randomUUID } from 'node:crypto';
import { withCancel, awaitWithContext } from '@earendil-works/chord/context';
import type { Context } from '@earendil-works/chord';
import type { TaskId } from '@earendil-works/pi-durable';
import { isManagementFailure, type Application, type Answer, type Client, type View } from './application.ts';

export type TerminalStreams = {
  input: NodeJS.ReadableStream & { isTTY?: boolean };
  output: NodeJS.WritableStream & { isTTY?: boolean; columns?: number; rows?: number };
};
type TaskOffsets = { thinking: string; text: string; tools: Map<string, string>; finalEntry?: Answer['entryId'] };
type Line = { phase: 'closed'; label?: undefined } | { phase: 'prefixed' | 'open'; label: string | undefined };
type Foreground = 'idle' | 'command' | 'answer';
type Observations = { phase: 'active'; active: object } | { phase: 'staging'; active: object; candidate: object };
type Readiness = { phase: 'waiting' | 'sawIdle'; latch: PromiseWithResolvers<void> };
type WriterPhase = 'accepting' | 'draining' | 'aborted' | 'released';

// Pending I/O keeps only this guard after Terminal releases its application/display state.
function outputWriter(output: TerminalStreams['output'], notify: ((error: unknown) => void) | undefined) {
  let pending = 0;
  let phase: WriterPhase = 'accepting';
  const onError = (error: unknown) => notify?.(error);
  output.on('error', onError);
  function writeNative(text: string | Uint8Array, callback: (error?: Error | null) => void) {
    if (phase === 'aborted' || phase === 'released') { callback(); return; }
    pending++;
    function written(error?: unknown) {
      if (error) onError(error);
      pending--;
      // Keep the original thrown value at the Node callback seam, without replacing its identity.
      callback?.(error as Error | null | undefined);
      // The borrowed stream can still emit this write's error after invoking its callback.
      if (phase === 'released' && pending === 0) setImmediate(() => output.removeListener('error', onError));
    }
    try { output.write(text, written); }
    catch (error) { written(error); }
  }
  // Queue on an owned stream so cancelled prints never enter the borrowed stream's queue.
  const forwarding = new Writable({ write(chunk, _encoding, callback) { writeNative(chunk, callback); } });
  forwarding.on('error', onError);
  function write(text: string | Uint8Array) {
    if (phase === 'accepting') forwarding.write(text);
  }
  function abort() { phase = 'aborted'; }
  return {
    write,
    abort,
    drain() {
      // The last newline can synchronously abort before this call.
      if (phase === 'accepting') phase = 'draining';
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
    async release() {
      abort();
      // Observe errors already due this event turn, never wait for a blocked write callback.
      await new Promise(resolve => setImmediate(resolve));
      notify = undefined;
      phase = 'released';
      if (pending === 0) output.removeListener('error', onError);
    },
  };
}

/**
 * A Client. It receives no native Storage or Harness handles.
 */
export async function runTerminal(application: Application, { input, output }: TerminalStreams, context: Context, onStop?: () => void): Promise<void> {
  const local = withCancel(context);
  const signal = local.context.abortSignal!;
  const offsets = new Map<TaskId, TaskOffsets>();
  let completedThrough = 0;
  let visibleTask: TaskId | undefined;
  let line: Line = { phase: 'closed' };
  let foreground: Foreground = 'idle';
  let readiness = newReadiness();
  let attachment: Client | undefined;
  const initialToken = {};
  let observations: Observations = { phase: 'active', active: initialToken };
  let clientFailure: unknown;
  let outputFailure: unknown;
  let primary: unknown;
  let reader: ReturnType<typeof createInterface> | undefined;
  const cleanupErrors: unknown[] = [];
  let session: 'running' | 'notified' = 'running';
  function notifyStop() {
    // An interrupt can still stop the writer after a normal stop notifies Host.
    if (signal.aborted) writer.abort();
    if (session === 'notified') return;
    session = 'notified';
    try { onStop?.(); } catch (error) { cleanupErrors.push(error); }
  }
  const writer = outputWriter(output, failOutput);
  signal.addEventListener('abort', notifyStop, { once: true });
  if (signal.aborted) notifyStop();
  function failOutput(error: unknown) {
    outputFailure ??= error;
    local.cancel(error);
  }
  function write(text: string) {
    if (outputFailure) throw outputFailure;
    writer.write(text);
  }
  const color = process.env.NO_COLOR === undefined && process.env.FORCE_COLOR !== '0' &&
    (process.env.FORCE_COLOR !== undefined || (output.isTTY && process.env.TERM !== 'dumb'));
  const prefix = (name: string) => color ? `\x1b[36m${name}>\x1b[0m ` : `${name}> `;
  function newLine() {
    if (line.phase === 'open' && !outputFailure) write('\n');
    line = { phase: 'closed' };
  }
  function print(name: string, text: string) {
    if (!text) return;
    if (line.label !== name) {
      newLine();
      write(prefix(name));
      line = { phase: 'prefixed', label: name };
    }
    write(text);
    line = text.endsWith('\n') ? { phase: 'closed' } : { phase: 'open', label: line.label };
  }
  function taskOffsets(taskId: TaskId): TaskOffsets {
    if (!offsets.has(taskId)) offsets.set(taskId, { thinking: '', text: '', tools: new Map() });
    return offsets.get(taskId)!;
  }
  function replaceAware(state: TaskOffsets, name: string, key: 'thinking' | 'text', value: string) {
    const old = state[key];
    if (value === old) return;
    const extendsOld = value.startsWith(old);
    if (!extendsOld) newLine();
    print(name, extendsOld ? value.slice(old.length) : value);
    state[key] = value;
  }
  function pruneOffsets() {
    if (foreground !== 'answer') {
      for (const task of offsets.keys()) if (task !== visibleTask) offsets.delete(task);
    }
  }
  function printFinal(answer: Answer | undefined, from: 'view' | 'submit') {
    if (!answer || (from === 'view' && answer.entryId <= completedThrough)) return;
    const state = taskOffsets(answer.taskId);
    if (state.finalEntry === answer.entryId) return;
    state.finalEntry = answer.entryId;
    // A delayed A must use A's offsets even when B has identical text.
    if (answer.taskId !== visibleTask) newLine();
    replaceAware(state, 'agent', 'text', answer.text);
    completedThrough = Math.max(completedThrough, answer.entryId);
    newLine();
    pruneOffsets();
  }
  function render(view: View) {
    if (view.response && visibleTask !== view.response.taskId) newLine();
    if (view.response) {
      visibleTask = view.response.taskId;
      const response = view.response;
      const state = taskOffsets(response.taskId);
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
    printFinal(view.completed, 'view');
    visibleTask = view.response?.taskId;
    observeReadiness(view);
    pruneOffsets();
  }
  function newReadiness(): Readiness {
    const latch = Promise.withResolvers<void>();
    // A problem can arrive before the input loop starts waiting on this latch.
    void latch.promise.catch(() => {});
    return { phase: 'waiting', latch };
  }
  function observeReadiness(view: View) {
    if (view.problem) {
      newLine(); print('error', `${view.problem.code}: ${view.problem.message}`); newLine();
      readiness.latch.reject(Object.assign(new Error(view.problem.message), { code: view.problem.code }));
    } else if (!view.pending) {
      readiness.phase = 'sawIdle';
      readiness.latch.resolve();
    } else if (readiness.phase === 'sawIdle') {
      readiness = newReadiness();
    }
  }
  function observer(token: object) {
    let initial = true;
    return (view: View) => {
      if (session !== 'running' || signal.aborted) return;
      if (token !== observations.active) {
        if (observations.phase !== 'staging' || token !== observations.candidate) return;
        // The first view takes over before the management call returns the replacement handle.
        observations = { phase: 'active', active: token };
        newLine();
        offsets.clear();
        completedThrough = 0;
        visibleTask = undefined;
        readiness = newReadiness();
      }
      if (initial) {
        initial = false;
        newLine();
        print('conversation', `${view.conversation.id}: ${view.conversation.title} (current)`);
        newLine();
      }
      render(view);
    };
  }
  function watchEnd(client: Client, token: object) {
    void client.closed.then(end => {
      if (token !== observations.active) return;
      // The Host closes on normal stop too; that expected closure must not cancel output drain.
      if (session === 'notified' && end.reason === 'host_closed') return;
      if (end.reason === 'failed' || end.reason === 'observer_failed') clientFailure = end.error ?? new Error('The Client failed.');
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
    let pipe: 'open' | 'closed' = 'open';
    if (!input.isTTY) {
      reader = createInterface({ input, crlfDelay: Infinity, terminal: false });
      reader.once('close', () => { pipe = 'closed'; });
    }
    const lines = reader?.[Symbol.asyncIterator]();
    attachment = await application.attach(application.defaultConversationId, observer(initialToken), local.context);
    watchEnd(attachment, initialToken);
    let lookahead = lines?.next();
    void lookahead?.catch(() => {});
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
      const read = await awaitWithContext(lookahead!, local.context);
      if (read.done) { write('\n'); return; }
      // Only EOF from a read armed while open interrupts work. Buffered lines still count after close.
      const armedWhile = pipe;
      lookahead = lines!.next();
      void lookahead.then(next => {
        if (next.done && armedWhile === 'open' && foreground !== 'idle') local.cancel();
      }, () => {});
      return read.value;
    }
    while (!signal.aborted) {
      await awaitWithContext(readiness.latch.promise, local.context);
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
        if (!command || (name !== '/new' && name !== '/list' && name !== '/open' && name !== '/rename' && name !== '/delete') ||
            (name === '/list' && argument !== undefined)) {
          commandError('Use /new [title], /list, /open <id>, /rename <id> <title>, /delete <id>, or /quit.');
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
        const sourceToken: object = observations.active;
        foreground = 'command';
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
            observations = { phase: 'staging', active: sourceToken, candidate: token };
            const replacement: Client = name === '/new'
              ? await source.create(argument, observer(token), local.context)
              : await source.open(Number(argument), observer(token), local.context);
            attachment = replacement;
            watchEnd(replacement, token);
          }
        } catch (error) {
          if (observations.phase === 'staging') observations = { phase: 'active', active: observations.active };
          if (signal.aborted) throw error;
          if (observations.active === sourceToken && isManagementFailure(error) &&
              (error.selection?.state === 'unchanged' || (!error.selection && error.mutation === 'none'))) {
            commandError(`${error.code}: ${error.message}`);
            if (error.code === 'TitleChanged') commandError('Run /delete again to review the current title and confirm.');
            if (error.createdId !== undefined) commandError(`Conversation ${error.createdId} was created but not opened.`);
          } else throw error;
        } finally { foreground = 'idle'; }
        continue;
      }
      readiness = newReadiness();
      foreground = 'answer';
      try {
        const result = await source.submit({ text, requestId: randomUUID() }, local.context);
        if (result.receipt.status !== 'done' || !result.answer) throw new Error('The input ended without an answer.');
        printFinal(result.answer, 'submit');
      } finally { foreground = 'idle'; pruneOffsets(); }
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
    offsets.clear();
    process.removeListener('SIGINT', stop);
    process.removeListener('SIGTERM', stop);
    signal.removeEventListener('abort', notifyStop);
    await writer.release();
  }
  const errors = [primary === undefined ? clientFailure : primary, ...cleanupErrors, outputFailure]
    .filter((error, index, all) => error !== undefined && all.indexOf(error) === index);
  if (errors.length === 1) throw errors[0];
  if (errors.length) throw new AggregateError(errors, 'Terminal and cleanup failed.');
}
