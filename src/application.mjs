import { stat } from 'node:fs/promises';
import { withCancel, withAbortSignal, withoutAbortSignal } from '@earendil-works/chord/context';
import { Harness, AgentDoc, AssistantEntry, ConversationBusy } from '@earendil-works/pi-durable';
import { NodeExecutionEnv } from '@earendil-works/pi-durable/env/node';

/** @typedef {import('@earendil-works/chord').Context} Context */
/** @typedef {{entryId: number, taskId: number, text: string}} Answer */
/** @typedef {{text: string, requestId: string, whenBusy?: 'followUp'|'steer'|'reject'}} Input */
/** @typedef {{receipt: import('@earendil-works/pi-durable').SettledSubmissionRecord, answer?: Answer}} Result */
/** @typedef {{conversationId: number, closed: Promise<{reason: 'detached'|'observer_failed'|'host_closed'|'failed', error?: Error}>,
 * submit(input: Input, context: Context): Promise<Result>, detach(): Promise<void>}} Attachment */
/** @typedef {{defaultConversationId: number,
 * attach(id: number, observe: (view: View) => void, context: Context): Promise<Attachment>,
 * close(context: Context): Promise<void>}} Application */
/** @typedef {{initial: boolean, revision: number, pending: boolean,
 * response?: {taskId: number, thinking: string, text: string, tools: readonly object[]},
 * completed?: Answer, problem?: {code: string, message: string}}} View */

function failure(code, message, cause, details = {}) {
  return Object.assign(new Error(message, cause === undefined ? undefined : { cause }), { code, ...details });
}
function combined(errors, message) {
  if (errors.length === 1) return errors[0];
  return new AggregateError(errors, message);
}
function textOf(message) {
  return (message?.content ?? []).filter(part => part.type === 'text').map(part => part.text).join('');
}
function answerOf(entry) {
  const message = entry?.model?.find(message => message.role === 'assistant');
  if (!AssistantEntry.is(entry) || !entry.byTaskId || !message) {
    throw failure('ReconciliationFailed', 'The saved answer or its native task attribution is missing.');
  }
  return { entryId: entry.id, taskId: entry.byTaskId, text: textOf(message) };
}

/**
 * Transfer Storage ownership, including on failed open. Models and Registry stay host-owned.
 * @param {{models: import('@earendil-works/pi-ai').Models,
 * registry: import('@earendil-works/pi-durable').Registry,
 * storage: import('@earendil-works/pi-durable').Storage,
 * agent: import('@earendil-works/pi-durable').AgentChange}} configuration
 * @param {Context} context Borrowed host context, never a Client prompt context.
 * @returns {Promise<Application>}
 */
export async function openApplication({ models, registry, storage, agent }, context) {
  const cleanup = withoutAbortSignal(context);
  const environments = new Map();
  let harness;
  try {
    harness = await Harness.open(storage, {
      models, registry,
      env: ({ cwd }) => {
        if (!environments.has(cwd)) environments.set(cwd, new NodeExecutionEnv({ cwd }));
        return environments.get(cwd);
      },
    }, context);
    const root = await harness.root(context, { agent });
    const saved = await harness.snapshot(AgentDoc, root.id, context);
    const resolved = await root.agent(context);
    if (!resolved.model || !models.getModel(resolved.model.provider, resolved.model.modelId)) {
      throw failure('ModelUnavailable', 'The saved model is not available in this host.');
    }
    const selection = saved?.extensions;
    for (const name of Array.isArray(selection) ? selection : selection?.add ?? []) {
      if (!registry.snapshot().extension(name)) throw failure('ExtensionUnavailable', 'A saved extension is not installed.');
    }
    const selectedTools = [
      ...(Array.isArray(saved?.tools) ? saved.tools : []),
      ...(Array.isArray(saved?.modelTools) ? saved.modelTools : saved?.modelTools?.add ?? []),
    ];
    for (const name of selectedTools) {
      if (!registry.snapshot().tools().some(item => item.tool.name === name)) {
        throw failure('ToolUnavailable', 'A saved tool is not installed.');
      }
    }
    if (!resolved.cwd || !(await stat(resolved.cwd)).isDirectory()) {
      throw failure('WorkingDirectoryUnavailable', 'The saved working directory is not a directory.');
    }
    context.abortSignal?.throwIfAborted();
    const initialInspection = await harness.inspect(context);
    return createApplication(harness, root.id, storage, environments, initialInspection, cleanup);
  } catch (primary) {
    const errors = [primary];
    try {
      if (harness) await harness.close(cleanup);
      else await storage.close(cleanup); // Selected native stores have repeat-safe close, including failed open.
    } catch (error) { errors.push(error); }
    for (const env of environments.values()) {
      try { await env.cleanup(cleanup); } catch (error) { errors.push(error); }
    }
    throw combined(errors, 'Application opening and cleanup failed.');
  }
}

function createApplication(harness, defaultConversationId, storage, environments, initialInspection, cleanup) {
  const attachments = new Set();
  const opening = new Set();
  const recovering = new Set();
  const progress = withCancel(cleanup);
  let sealed = false;
  let started = false;
  let closing;
  let fatal;

  // Reports alone are not fatal. The native Session/watch termination is authoritative.
  void harness.closed.then(end => {
    if (end.reason === 'failed') {
      fatal = end.error;
      for (const client of attachments) client.end('failed', end.error);
    }
  });

  function startProgress() {
    harness.resume();
    for (const record of initialInspection.submissions) {
      if (record.conversationId !== defaultConversationId || record.type !== 'input') continue;
      const recovery = (async () => {
        try {
          const submission = await harness.submission(record.id, progress.context);
          if (!submission) throw failure('RecoveryFailed', 'The saved input receipt is missing.');
          const receipt = await submission.wait(progress.context);
          if (receipt.status === 'done') {
            answerOf(await harness.commit(tx => tx.entry(receipt.answer), progress.context));
          } else {
            for (const client of attachments) client.report({ code: 'Unanswered', message: `Recovered input ${receipt.id} ended without an answer (${receipt.reason}).` });
          }
        } catch (error) {
          if (!sealed) {
            for (const client of attachments) client.report({
              code: error?.code === 'ReconciliationFailed' ? error.code : 'RecoveryFailed',
              message: 'Saved work could not be reconciled. No input was resubmitted.',
            });
          }
        }
      })();
      recovering.add(recovery);
      void recovery.finally(() => recovering.delete(recovery));
    }
  }

  async function attach(id, observe, borrowed) {
    if (sealed || fatal) throw failure('ApplicationClosed', 'The Application is closed.', fatal);
    if (typeof observe !== 'function') throw new TypeError('An observer function is required.');
    const child = withCancel(borrowed);
    const waits = new Set();
    const work = new Set();
    const closed = Promise.withResolvers();
    let active = true;
    let watch;
    let lane = Promise.resolve();
    let ending;
    let revision = 0;
    let current;
    let completed;
    let startupFloor = 0;
    let problem;
    let conversation;

    function enqueue(operation) {
      const result = lane.then(() => active ? operation() : undefined);
      lane = result.catch(() => {});
      return result;
    }
    function track(promise) {
      work.add(promise);
      void promise.finally(() => work.delete(promise)).catch(() => {});
      return promise;
    }
    function end(reason, error) {
      if (ending) return ending;
      active = false; // Seal delivery before cancellation, since native stop does not join callbacks.
      child.context.abortSignal.removeEventListener('abort', onAbort);
      child.cancel();
      for (const wait of waits) wait.cancel();
      const stopped = watch?.stop();
      ending = (async () => {
        await stopped;
        await Promise.allSettled([...work]);
        await lane;
        current = undefined;
        completed = undefined;
        watch = undefined;
        conversation = undefined;
        attachments.delete(internal);
        closed.resolve({ reason, ...(error === undefined ? {} : { error }) });
      })();
      return ending;
    }
    const internal = { end, report(value) {
      if (id !== defaultConversationId) return;
      void enqueue(() => { problem = value; deliver(); }).catch(error => { void end('failed', error); });
    } };
    attachments.add(internal);
    function onAbort() { void end('detached'); }
    child.context.abortSignal.addEventListener('abort', onAbort, { once: true });

    function deliver(initial = false) {
      if (!active) return;
      const live = current?.docs['pi.live'];
      const taskId = live?.run?.taskId;
      const message = live?.generation ? live.generation.message : live?.tools
        ? current.entries.findLast(entry => AssistantEntry.is(entry) && entry.byTaskId === taskId)
          ?.model?.find(message => message.role === 'assistant')
        : undefined;
      const response = taskId && (!completed || taskId > completed.taskId) ? {
        taskId,
        thinking: (message?.content ?? [])
          .filter(part => part.type === 'thinking' && !part.redacted && typeof part.thinking === 'string')
          .map(part => part.thinking).join(''),
        text: textOf(message),
        tools: [...(live.tools ?? []), ...(live.nestedTools ?? [])].map(slot => ({
          key: `${slot.taskId ?? taskId}:${slot.callId}`, name: slot.name,
          state: slot.status, output: slot.output ?? '',
        })),
      } : undefined;
      const view = {
        initial, revision: ++revision,
        pending: !!live?.run || !!current?.docs['pi.inbox']?.items?.length,
        ...(response ? { response } : {}), ...(completed ? { completed } : {}),
        ...(problem ? { problem } : {}),
      };
      try {
        const returned = observe(view);
        if (returned?.then) {
          void Promise.resolve(returned).catch(() => {});
          throw new TypeError('Observers must be synchronous.');
        }
      } catch (error) {
        void end('observer_failed', error);
        throw error;
      }
    }

    async function project(frame, initial) {
      current = frame;
      const pending = !!frame.docs['pi.live']?.run || !!frame.docs['pi.inbox']?.items?.length;
      // A handoff can remove the answer from active context. The frame's history cutoff still excludes future answers.
      const through = frame.entries.reduce((last, entry) => Math.max(last, entry.id), 0);
      let cursor;
      let candidate;
      let latestInput;
      do {
        const page = await storage.scanSubmissions({ conversationId: id }, 256, cursor, child.context);
        for (const receipt of page.items) {
          if (receipt.type === 'input' && (!latestInput || receipt.id > latestInput.id)) latestInput = receipt;
          if (receipt.type === 'input' && receipt.status === 'done' &&
              receipt.answer <= through &&
              (!candidate || receipt.answer > candidate.answer)) candidate = receipt;
        }
        cursor = page.next;
      } while (cursor);
      if (initial && pending) startupFloor = candidate?.answer ?? 0;
      if (latestInput?.status === 'unanswered' && !pending) {
        problem = { code: 'Unanswered', message: `Input ${latestInput.id} ended without an answer (${latestInput.reason}).` };
      }
      if (candidate && candidate.answer > startupFloor && (!completed || candidate.answer > completed.entryId)) {
        completed = answerOf(frame.entries.find(entry => entry.id === candidate.answer) ??
          await harness.commit(tx => tx.entry(candidate.answer), child.context));
      }
      if (initial) {
        const inspection = started ? await harness.inspect(child.context) : initialInspection;
        if (inspection.tasks.some(task => task.record.conversationId === id && task.state.kind === 'blocked')) {
          problem = { code: 'BlockedWork', message: 'Saved work cannot run with the installed registry.' };
        }
      }
      deliver(initial);
    }

    async function submit(input, waitContext) {
      if (!active || sealed || fatal) throw failure('AttachmentClosed', 'The attachment is closed.', fatal);
      if (!input || typeof input.text !== 'string' || !input.text.trim() ||
          typeof input.requestId !== 'string' || !input.requestId.trim()) {
        throw new TypeError('Nonempty text and requestId are required.');
      }
      if (input.whenBusy !== undefined && !['followUp', 'steer', 'reject'].includes(input.whenBusy)) {
        throw new TypeError('Unknown busy-input policy.');
      }
      waitContext.abortSignal?.throwIfAborted();
      const wait = withCancel(withAbortSignal(child.context.abortSignal, waitContext));
      waits.add(wait);
      let submission;
      try {
        try {
          submission = await conversation.submit({
            type: 'input', content: input.text, requestId: input.requestId,
            whenBusy: input.whenBusy ?? 'followUp',
          }, wait.context);
        } catch (cause) {
          if (cause instanceof ConversationBusy) throw cause;
          throw failure('AdmissionUncertain', 'Input admission is uncertain. Do not resubmit automatically.', cause,
            { requestId: input.requestId });
        }
        let receipt;
        try {
          receipt = await submission.wait(wait.context);
          const result = await enqueue(async () => {
            const answer = receipt.status === 'done'
              ? answerOf(await harness.commit(tx => tx.entry(receipt.answer), wait.context)) : undefined;
            if (answer && (!completed || answer.entryId > completed.entryId)) completed = answer;
            if (!answer) problem = { code: 'Unanswered', message: `Input ${receipt.id} ended without an answer (${receipt.reason}).` };
            deliver();
            return { receipt, ...(answer ? { answer } : {}) };
          });
          if (!result) throw failure('SubmissionWaitFailed', 'The admitted input wait ended after detach.', undefined,
            { requestId: input.requestId, submissionId: submission.id });
          return result;
        } catch (cause) {
          if (cause?.code === 'ReconciliationFailed' || cause?.code === 'SubmissionWaitFailed' ||
              (receipt && !wait.context.abortSignal.aborted)) throw cause;
          throw failure('SubmissionWaitFailed', 'The admitted input is no longer being awaited by this Client.', cause,
            { requestId: input.requestId, submissionId: submission.id });
        }
      } finally {
        waits.delete(wait);
        wait.cancel();
      }
    }

    try {
      child.context.abortSignal.throwIfAborted();
      conversation = await harness.conversation(id, child.context);
      if (!conversation) throw failure('ConversationNotFound', 'The Conversation does not exist.');
      watch = await conversation.watch(child.context);
      const first = watch.value;
      await enqueue(() => project(first, true));
      if (!active || sealed) throw failure('AttachmentClosed', 'The attachment closed while opening.');
      watch.start(frame => enqueue(() => project(frame, false)).catch(error => { void end('failed', error); }));
      void watch.closed.then(outcome => {
        if (!active) return;
        void end(outcome.reason === 'session_closed' ? 'host_closed' : 'failed', outcome.error);
      });
      if (!started) {
        started = true;
        startProgress();
      }
      return {
        conversationId: id, closed: closed.promise,
        submit: (input, waitContext) => track(submit(input, waitContext)),
        detach: () => end('detached'),
      };
    } catch (error) {
      await end('failed', error);
      throw error;
    }
  }

  return {
    defaultConversationId,
    attach(id, observe, context) {
      const promise = attach(id, observe, context);
      opening.add(promise);
      void promise.finally(() => opening.delete(promise)).catch(() => {});
      return promise;
    },
    close(_context) {
      if (closing) return closing;
      sealed = true;
      progress.cancel();
      closing = (async () => {
        const errors = [];
        await Promise.allSettled([...attachments].map(client => client.end('host_closed')));
        await Promise.allSettled([...opening]);
        await Promise.allSettled([...recovering]);
        try { await harness.close(cleanup); } catch (error) { errors.push(error); }
        for (const env of environments.values()) {
          try { await env.cleanup(cleanup); } catch (error) { errors.push(error); }
        }
        environments.clear();
        if (errors.length) throw combined(errors, 'Application cleanup failed.');
      })();
      return closing;
    },
  };
}
