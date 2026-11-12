import { stat } from 'node:fs/promises';
import { withCancel, withAbortSignal, withoutAbortSignal } from '@earendil-works/chord/context';
import { Harness, AgentDoc, AssistantEntry, ConversationBusy } from '@earendil-works/pi-durable';
import { NodeExecutionEnv } from '@earendil-works/pi-durable/env/node';

import type { Context } from '@earendil-works/chord';
import type { AssistantMessage, Models } from '@earendil-works/pi-ai';
import type { AgentChange, Registry, Storage, InputSubmissionDraft, SettledSubmissionRecord,
  ConversationId, EntryId, TaskId, SubmissionId, ToolSlot, ConversationView, ConversationWatch,
  Conversation, LiveState, InboxState, EntryRecord, HarnessInspection, Cursor, Submission, SubmissionRecord,
} from '@earendil-works/pi-durable';

export type ApplicationOptions = { models: Models; registry: Registry; storage: Storage; agent: AgentChange };
export type Input = { text: string; requestId: string } & Pick<InputSubmissionDraft, 'whenBusy'>;
export type Answer = { entryId: EntryId; taskId: TaskId; text: string };
export type Result = { receipt: SettledSubmissionRecord; answer?: Answer };
export type ToolActivity = { key: string; name: string; state: ToolSlot['status']; output: string };
export type View = {
  initial: boolean; revision: number; pending: boolean;
  response?: { taskId: TaskId; thinking: string; text: string; tools: readonly ToolActivity[] };
  completed?: Answer; problem?: { code: string; message: string };
};
export type ClientEnd = { reason: 'detached' | 'observer_failed' | 'host_closed' | 'failed'; error?: unknown };
export interface Client {
  readonly conversationId: ConversationId; readonly closed: Promise<ClientEnd>;
  submit(input: Input, context: Context): Promise<Result>;
  detach(): Promise<void>;
}
export interface Application {
  readonly defaultConversationId: ConversationId;
  attach(id: ConversationId, observe: (view: View) => void, context: Context): Promise<Client>;
  close(context: Context): Promise<void>;
}
type InternalClient = { end(reason: ClientEnd['reason'], error?: unknown): Promise<void>; report(problem: NonNullable<View['problem']>): void };
function errorCode(error: unknown) {
  return error !== null && (typeof error === 'object' || typeof error === 'function') && 'code' in error ? error.code : undefined;
}
function failure(code: string, message: string, cause?: unknown, details: {requestId?: string; submissionId?: SubmissionId} = {}) {
  return Object.assign(new Error(message, cause === undefined ? undefined : { cause }), { code, ...details });
}
function combined(errors: unknown[], message: string) {
  if (errors.length === 1) return errors[0];
  return new AggregateError(errors, message);
}
function textOf(message: Pick<AssistantMessage, 'content'> | undefined) {
  return (message?.content ?? []).filter(part => part.type === 'text').map(part => part.text).join('');
}
function answerOf(entry: EntryRecord | undefined): Answer {
  const message = entry?.model?.find(message => message.role === 'assistant');
  if (!AssistantEntry.is(entry) || !entry.byTaskId || !message) {
    throw failure('ReconciliationFailed', 'The saved answer or its native task attribution is missing.');
  }
  return { entryId: entry.id, taskId: entry.byTaskId, text: textOf(message) };
}

/**
 * Transfer Storage ownership, including on failed open. Models and Registry stay host-owned.
 * The host Context is borrowed, never a Client prompt context.
 */
export async function openApplication({ models, registry, storage, agent }: ApplicationOptions, context: Context): Promise<Application> {
  const cleanup = withoutAbortSignal(context);
  const environments = new Map<string | undefined, NodeExecutionEnv>();
  let harness: Harness | undefined;
  try {
    harness = await Harness.open(storage, {
      models, registry,
      env: ({ cwd }) => {
        if (!environments.has(cwd)) environments.set(cwd, new NodeExecutionEnv({ cwd: cwd! }));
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

function createApplication(harness: Harness, defaultConversationId: ConversationId, storage: Storage,
  environments: Map<string | undefined, NodeExecutionEnv>, initialInspection: HarnessInspection, cleanup: Context): Application {
  const attachments = new Set<InternalClient>();
  const opening = new Set<Promise<Client>>();
  const recovering = new Set<Promise<void>>();
  const progress = withCancel(cleanup);
  let sealed = false;
  let started = false;
  let closing: Promise<void> | undefined;
  let fatal: unknown;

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
            answerOf(await harness.commit(tx => tx.entry(receipt.answer!), progress.context));
          } else {
            for (const client of attachments) client.report({ code: 'Unanswered', message: `Recovered input ${receipt.id} ended without an answer (${receipt.reason}).` });
          }
        } catch (error) {
          if (!sealed) {
            for (const client of attachments) client.report({
              code: errorCode(error) === 'ReconciliationFailed' ? 'ReconciliationFailed' : 'RecoveryFailed',
              message: 'Saved work could not be reconciled. No input was resubmitted.',
            });
          }
        }
      })();
      recovering.add(recovery);
      void recovery.finally(() => recovering.delete(recovery));
    }
  }

  async function attach(id: ConversationId, observe: (view: View) => void, borrowed: Context): Promise<Client> {
    if (sealed || fatal) throw failure('ApplicationClosed', 'The Application is closed.', fatal);
    if (typeof observe !== 'function') throw new TypeError('An observer function is required.');
    const child = withCancel(borrowed);
    const waits = new Set<ReturnType<typeof withCancel>>();
    const work = new Set<Promise<unknown>>();
    const closed = Promise.withResolvers<ClientEnd>();
    let active = true;
    let watch: ConversationWatch | undefined;
    let lane: Promise<unknown> = Promise.resolve();
    let ending: Promise<void> | undefined;
    let revision = 0;
    let current: ConversationView | undefined;
    let completed: Answer | undefined;
    let startupFloor = 0;
    let problem: View['problem'];
    let conversation: Conversation | undefined;

    function enqueue<T>(operation: () => T | Promise<T>): Promise<T | undefined> {
      const result = lane.then(() => active ? operation() : undefined);
      lane = result.catch(() => {});
      return result;
    }
    function track<T>(promise: Promise<T>): Promise<T> {
      work.add(promise);
      void promise.finally(() => work.delete(promise)).catch(() => {});
      return promise;
    }
    function end(reason: ClientEnd['reason'], error?: unknown): Promise<void> {
      if (ending) return ending;
      active = false; // Seal delivery before cancellation, since native stop does not join callbacks.
      child.context.abortSignal!.removeEventListener('abort', onAbort);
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
    const internal: InternalClient = { end, report(value) {
      if (id !== defaultConversationId) return;
      void enqueue(() => { problem = value; deliver(); }).catch(error => { void end('failed', error); });
    } };
    attachments.add(internal);
    function onAbort() { void end('detached'); }
    child.context.abortSignal!.addEventListener('abort', onAbort, { once: true });

    function deliver(initial = false) {
      if (!active) return;
      // These built-in document kinds are validated and owned by the native Harness.
      const live = current?.docs['pi.live'] as LiveState | undefined;
      const taskId = live?.run?.taskId;
      const message = live?.generation ? live.generation.message : live?.tools
        ? current!.entries.findLast(entry => AssistantEntry.is(entry) && entry.byTaskId === taskId)
          ?.model?.find(message => message.role === 'assistant')
        : undefined;
      const response = taskId && (!completed || taskId > completed.taskId) ? {
        taskId,
        thinking: (message?.content ?? [])
          .filter((part): part is Extract<typeof part, {type: 'thinking'}> => part.type === 'thinking' && !part.redacted && typeof part.thinking === 'string')
          .map(part => part.thinking).join(''),
        text: textOf(message),
        tools: [...(live?.tools ?? []), ...(live?.nestedTools ?? [])].map(slot => ({
          key: `${slot.taskId ?? taskId}:${slot.callId}`, name: slot.name,
          state: slot.status, output: slot.output ?? '',
        })),
      } : undefined;
      const view = {
        initial, revision: ++revision,
        pending: !!live?.run || !!(current?.docs['pi.inbox'] as InboxState | undefined)?.items?.length,
        ...(response ? { response } : {}), ...(completed ? { completed } : {}),
        ...(problem ? { problem } : {}),
      };
      try {
        const returned: unknown = observe(view);
        if (returned !== null && (typeof returned === 'object' || typeof returned === 'function') && 'then' in returned && returned.then) {
          void Promise.resolve(returned).catch(() => {});
          throw new TypeError('Observers must be synchronous.');
        }
      } catch (error) {
        void end('observer_failed', error);
        throw error;
      }
    }

    async function project(frame: ConversationView, initial: boolean) {
      current = frame;
      const pending = !!(frame.docs['pi.live'] as LiveState | undefined)?.run || !!(frame.docs['pi.inbox'] as InboxState | undefined)?.items?.length;
      // A handoff can remove the answer from active context. The frame's history cutoff still excludes future answers.
      const through = frame.entries.reduce((last, entry) => Math.max(last, entry.id), 0);
      let cursor: Cursor | undefined;
      let candidate: Extract<SubmissionRecord, {type: 'input'; status: 'done'}> | undefined;
      let latestInput: Extract<SubmissionRecord, {type: 'input'}> | undefined;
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

    async function submit(input: Input, waitContext: Context): Promise<Result> {
      if (!active || sealed || fatal) throw failure('AttachmentClosed', 'The attachment is closed.', fatal);
      if (!input || typeof input.text !== 'string' || !input.text.trim() ||
          typeof input.requestId !== 'string' || !input.requestId.trim()) {
        throw new TypeError('Nonempty text and requestId are required.');
      }
      if (input.whenBusy !== undefined && !['followUp', 'steer', 'reject'].includes(input.whenBusy)) {
        throw new TypeError('Unknown busy-input policy.');
      }
      waitContext.abortSignal?.throwIfAborted();
      const wait = withCancel(withAbortSignal(child.context.abortSignal!, waitContext));
      waits.add(wait);
      let submission: Submission | undefined;
      try {
        try {
          submission = await conversation!.submit({
            type: 'input', content: input.text, requestId: input.requestId,
            whenBusy: input.whenBusy ?? 'followUp',
          }, wait.context);
        } catch (cause) {
          if (cause instanceof ConversationBusy) throw cause;
          throw failure('AdmissionUncertain', 'Input admission is uncertain. Do not resubmit automatically.', cause,
            { requestId: input.requestId });
        }
        let receipt: SettledSubmissionRecord | undefined;
        try {
          const settled = receipt = await submission.wait(wait.context);
          const result = await enqueue(async () => {
            const answer = settled.status === 'done'
              ? answerOf(await harness.commit(tx => tx.entry(settled.answer!), wait.context)) : undefined;
            if (answer && (!completed || answer.entryId > completed.entryId)) completed = answer;
            if (!answer) problem = { code: 'Unanswered', message: `Input ${settled.id} ended without an answer (${'reason' in settled ? settled.reason : undefined}).` };
            deliver();
            return { receipt: settled, ...(answer ? { answer } : {}) };
          });
          if (!result) throw failure('SubmissionWaitFailed', 'The admitted input wait ended after detach.', undefined,
            { requestId: input.requestId, submissionId: submission.id });
          return result;
        } catch (cause) {
          if (errorCode(cause) === 'ReconciliationFailed' || errorCode(cause) === 'SubmissionWaitFailed' ||
              (receipt && !wait.context.abortSignal!.aborted)) throw cause;
          throw failure('SubmissionWaitFailed', 'The admitted input is no longer being awaited by this Client.', cause,
            { requestId: input.requestId, submissionId: submission.id });
        }
      } finally {
        waits.delete(wait);
        wait.cancel();
      }
    }

    try {
      child.context.abortSignal!.throwIfAborted();
      conversation = await harness.conversation(id, child.context);
      if (!conversation) throw failure('ConversationNotFound', 'The Conversation does not exist.');
      watch = await conversation.watch(child.context);
      const first = watch.value;
      await enqueue(() => project(first, true));
      if (!active || sealed) throw failure('AttachmentClosed', 'The attachment closed while opening.');
      watch.start(frame => enqueue(() => project(frame, false)).catch(error => { void end('failed', error); }));
      void watch.closed.then(outcome => {
        if (!active) return;
        void end(outcome.reason === 'session_closed' ? 'host_closed' : 'failed', 'error' in outcome ? outcome.error : undefined);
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
