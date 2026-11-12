import inputPrompt from '@inquirer/input';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { randomUUID } from 'node:crypto';
import { withCancel, awaitWithContext } from '@earendil-works/chord/context';
import type { Context } from '@earendil-works/chord';
import type { TaskId } from '@earendil-works/pi-durable';
import type { Application, Answer, Client, View } from './application.ts';

export type TerminalStreams = {
  input: NodeJS.ReadableStream & { isTTY?: boolean };
  output: NodeJS.WritableStream & { isTTY?: boolean; columns?: number; rows?: number };
};
type Segment = { thinking: string; text: string; tools: Map<string, string>; finalId?: Answer['entryId'] };

// Pending I/O keeps only this guard after Terminal releases its application/display state.
function outputWriter(output: TerminalStreams['output'], notify: ((error: unknown) => void) | undefined) {
  let pending = 0;
  let released = false;
  const onError = (error: unknown) => notify?.(error);
  output.on('error', onError);
  function write(text: string | Uint8Array, callback?: (error?: Error | null) => void) {
    pending++;
    function written(error?: unknown) {
      if (error) onError(error);
      pending--;
      // Keep the original thrown value at the Node callback seam, without replacing its identity.
      callback?.(error as Error | null | undefined);
      if (released && pending === 0) setImmediate(() => output.removeListener('error', onError));
    }
    try { output.write(text, written); }
    catch (error) { written(error); if (!callback) throw error; }
  }
  return {
    write,
    promptOutput() {
      // Inquirer ends its destination, so each prompt owns a fresh forwarding stream.
      const stream = new Writable({ write(chunk, _encoding, callback) { write(chunk, callback); } });
      for (const key of ['isTTY', 'columns', 'rows'] as const) {
        Object.defineProperty(stream, key, { get: () => output[key] });
      }
      stream.on('error', onError);
      stream.once('close', () => stream.removeListener('error', onError));
      return stream;
    },
    async finish() {
      // Observe errors already due this event turn, never wait for a blocked write callback.
      await new Promise(resolve => setImmediate(resolve));
      notify = undefined;
      released = true;
      if (pending === 0) output.removeListener('error', onError);
    },
  };
}

/**
 * The only Client. It receives no native Storage or Harness handles.
 */
export async function runTerminal(application: Application, { input, output }: TerminalStreams, context: Context): Promise<void> {
  const local = withCancel(context);
  const signal = local.context.abortSignal!;
  const segments = new Map<TaskId, Segment>();
  let completedId = 0;
  let currentTask: TaskId | undefined;
  let ownWait = false;
  let lineOpen = false;
  let label: string | undefined;
  let ready = Promise.withResolvers<void>();
  let readyResolved = false;
  void ready.promise.catch(() => {});
  let attachment: Client | undefined;
  let clientFailure: unknown;
  let outputFailure: unknown;
  let primary: unknown;
  let reader: ReturnType<typeof createInterface> | undefined;
  const cleanupErrors: unknown[] = [];
  const writer = outputWriter(output, failOutput);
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
  function render(view: View) {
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
      ready.reject(Object.assign(new Error(view.problem.message), { code: view.problem.code }));
    } else if (!view.pending) {
      readyResolved = true;
      ready.resolve();
    } else if (readyResolved) {
      ready = Promise.withResolvers<void>();
      readyResolved = false;
      void ready.promise.catch(() => {});
    }
    prune();
  }
  const stop = () => local.cancel();
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  try {
    // Piped lines are buffered by Node while an answer runs, not dropped between prompts.
    if (!input.isTTY) reader = createInterface({ input, crlfDelay: Infinity, terminal: false });
    const lines = reader?.[Symbol.asyncIterator]();
    attachment = await application.attach(application.defaultConversationId, render, local.context);
    void attachment.closed.then(end => {
      if (end.reason === 'failed' || end.reason === 'observer_failed') clientFailure = end.error ?? new Error('The Client failed.');
      if (end.reason !== 'detached') local.cancel(end.error ?? new Error('The Application closed.'));
    });
    while (!signal.aborted) {
      await awaitWithContext(ready.promise, local.context);
      newLine();
      let text;
      if (input.isTTY) {
        text = await inputPrompt({ message: 'you>', theme: { prefix: '', style: { message: (value: string) => value } } },
          { input, output: writer.promptOutput(), signal });
      } else {
        write(prefix('you'));
        const line = await awaitWithContext(lines!.next(), local.context);
        if (line.done) { write('\n'); break; }
        text = line.value;
        write(`${text}\n`);
      }
      text = text.trim();
      if (text === '/quit') break;
      if (!text) continue;
      ready = Promise.withResolvers<void>();
      readyResolved = false;
      // Attach a handler immediately: a problem view can arrive before the foreground wait completes.
      void ready.promise.catch(() => {});
      ownWait = true;
      try {
        const result = await attachment.submit({ text, requestId: randomUUID() }, local.context);
        if (result.receipt.status !== 'done' || !result.answer) throw new Error('The input ended without an answer.');
        final(result.answer, true);
      } finally { ownWait = false; prune(); }
    }
  } catch (error) {
    primary = clientFailure ?? (signal.aborted ? undefined : error);
    if (outputFailure && error !== outputFailure &&
        !(error !== null && (typeof error === 'object' || typeof error === 'function') && 'cause' in error && error.cause === outputFailure)) primary ??= error;
  } finally {
    local.cancel();
    try { reader?.close(); } catch (error) { cleanupErrors.push(error); }
    try { if (attachment) await attachment.detach(); } catch (error) { cleanupErrors.push(error); }
    segments.clear();
    process.removeListener('SIGINT', stop);
    process.removeListener('SIGTERM', stop);
    try { newLine(); } catch (error) { cleanupErrors.push(error); }
    await writer.finish();
  }
  const errors = [primary, ...cleanupErrors, outputFailure]
    .filter((error, index, all) => error !== undefined && all.indexOf(error) === index);
  if (errors.length === 1) throw errors[0];
  if (errors.length) throw new AggregateError(errors, 'Terminal and cleanup failed.');
}
