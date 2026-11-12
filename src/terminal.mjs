import inputPrompt from '@inquirer/input';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { randomUUID } from 'node:crypto';
import { withCancel, awaitWithContext } from '@earendil-works/chord/context';

// Pending I/O keeps only this guard after Terminal releases its application/display state.
function outputWriter(output, notify) {
  let pending = 0;
  let released = false;
  const onError = error => notify?.(error);
  output.on('error', onError);
  function write(text, callback) {
    pending++;
    function written(error) {
      if (error) onError(error);
      pending--;
      callback?.(error);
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
      for (const key of ['isTTY', 'columns', 'rows']) {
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
 * @param {import('./application.mjs').Application} application
 * @param {{input: NodeJS.ReadableStream, output: NodeJS.WritableStream}} streams
 * @param {import('@earendil-works/chord').Context} context
 */
export async function runTerminal(application, { input, output }, context) {
  const local = withCancel(context);
  const signal = local.context.abortSignal;
  const segments = new Map();
  let completedId = 0;
  let currentTask;
  let ownWait = false;
  let lineOpen = false;
  let label;
  let ready = Promise.withResolvers();
  let readyResolved = false;
  void ready.promise.catch(() => {});
  let attachment;
  let clientFailure;
  let outputFailure;
  let primary;
  let reader;
  const cleanupErrors = [];
  const writer = outputWriter(output, failOutput);
  function failOutput(error) {
    outputFailure ??= error;
    local.cancel(error);
  }
  function write(text) {
    if (outputFailure) throw outputFailure;
    writer.write(text);
  }
  const color = process.env.NO_COLOR === undefined && process.env.FORCE_COLOR !== '0' &&
    (process.env.FORCE_COLOR !== undefined || (output.isTTY && process.env.TERM !== 'dumb'));
  const prefix = (name) => color ? `\x1b[36m${name}>\x1b[0m ` : `${name}> `;
  function newLine() {
    if (lineOpen && !outputFailure) write('\n');
    lineOpen = false;
    label = undefined;
  }
  function print(name, text) {
    if (!text) return;
    if (label !== name) { newLine(); write(prefix(name)); label = name; }
    write(text);
    lineOpen = !text.endsWith('\n');
    if (!lineOpen) label = undefined;
  }
  function segment(taskId) {
    if (!segments.has(taskId)) segments.set(taskId, { thinking: '', text: '', tools: new Map() });
    return segments.get(taskId);
  }
  function replaceAware(state, name, key, value) {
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
  function final(answer, ownResult = false) {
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
  function render(view) {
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
      ready = Promise.withResolvers();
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
        text = await inputPrompt({ message: 'you>', theme: { prefix: '', style: { message: value => value } } },
          { input, output: writer.promptOutput(), signal });
      } else {
        write(prefix('you'));
        const line = await awaitWithContext(lines.next(), local.context);
        if (line.done) { write('\n'); break; }
        text = line.value;
        write(`${text}\n`);
      }
      text = text.trim();
      if (text === '/quit') break;
      if (!text) continue;
      ready = Promise.withResolvers();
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
    if (outputFailure && error !== outputFailure && error?.cause !== outputFailure) primary ??= error;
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
