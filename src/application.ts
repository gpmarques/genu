import { stat } from 'node:fs/promises';
import { withCancel, withAbortSignal, withoutAbortSignal, awaitWithContext } from '@earendil-works/chord/context';
import { Harness, AgentDoc, AssistantEntry, ConversationBusy, defineDoc, ROOT_CONVERSATION_ID } from '@earendil-works/pi-durable';
import { NodeExecutionEnv } from '@earendil-works/pi-durable/env/node';

import type { Context } from '@earendil-works/chord';
import type { AssistantMessage, Models } from '@earendil-works/pi-ai';
import type { AgentChange, Registry, Storage, InputSubmissionDraft, SettledSubmissionRecord,
  ConversationId, EntryId, TaskId, SubmissionId, ToolSlot, ConversationView, ConversationWatch,
  Conversation, ConversationRecord, LiveState, InboxState, EntryRecord, HarnessInspection, Cursor, Submission, SubmissionRecord,
} from '@earendil-works/pi-durable';

export type ApplicationOptions = { models: Models; registry: Registry; storage: Storage; agent: AgentChange };
export type Input = { text: string; requestId: string } & Pick<InputSubmissionDraft, 'whenBusy'>;
export type Answer = { entryId: EntryId; taskId: TaskId; text: string };
export type Result = { receipt: SettledSubmissionRecord; answer?: Answer };
export type ToolActivity = { key: string; name: string; state: ToolSlot['status']; output: string };
export type ConversationInfo = { id: ConversationId; title: string };
export type ConversationProblem = { conversationId: ConversationId; code: string; message: string };
export type DeleteRefusal = 'current' | 'startup_selected' | 'attached' | 'opening' | 'work_pending';
export type DeleteConfirmation = { id: number; title: string };
export type ConversationSummary = ConversationInfo & {
  current: boolean; deleteRefusal: DeleteRefusal | null; problems: readonly ConversationProblem[];
};
export type SelectionOutcome = { state: 'unchanged' } |
  { state: 'committed'; conversationId: ConversationId } | { state: 'uncertain'; conversationId: ConversationId };
export type ManagementErrorCode = 'InvalidInput' | 'ConversationNotFound' | 'ConversationDeleted' |
  'ConversationOwned' | 'ClientClosed' | 'ApplicationClosed' | 'CurrentConversation' | 'StartupSelected' |
  'ConversationAttached' | 'ConversationOpening' | 'WorkPending' | 'TitleChanged' | 'ModelUnavailable' |
  'WorkingDirectoryUnavailable' | 'ExtensionUnavailable' | 'ToolUnavailable' | 'MetadataInvalid' |
  'Cancelled' | 'SelectionUncertain' | 'HostFailed';
export type ManagementFailure = Error & {
  readonly code: ManagementErrorCode; readonly mutation: 'none' | 'committed' | 'uncertain';
  readonly selection?: SelectionOutcome; readonly createdId?: ConversationId;
};
type MutationState = { mutation: ManagementFailure['mutation']; selection?: SelectionOutcome; createdId?: ConversationId };
class ManagedFailure extends Error implements ManagementFailure {
  readonly mutation: ManagementFailure['mutation'];
  readonly selection?: SelectionOutcome;
  readonly createdId?: ConversationId;
  constructor(readonly code: ManagementErrorCode, message: string, cause?: unknown, state: MutationState = { mutation: 'none' }) {
    super(message, cause === undefined ? undefined : { cause });
    this.mutation = state.mutation; this.selection = state.selection; this.createdId = state.createdId;
  }
}
export function isManagementFailure(value: unknown): value is ManagementFailure { return value instanceof ManagedFailure; }
export type View = {
  conversation: ConversationInfo;
  initial: boolean; revision: number; pending: boolean;
  response?: { taskId: TaskId; thinking: string; text: string; tools: readonly ToolActivity[] };
  completed?: Answer; problem?: { code: string; message: string };
};
export type ClientEnd = { reason: 'detached' | 'observer_failed' | 'host_closed' | 'failed'; error?: unknown };
export interface Client {
  readonly conversationId: ConversationId; readonly closed: Promise<ClientEnd>;
  list(context: Context): Promise<readonly ConversationSummary[]>;
  create(title: string | undefined, observe: (view: View) => void, context: Context): Promise<Client>;
  open(id: number, observe: (view: View) => void, context: Context): Promise<Client>;
  rename(id: number, title: string, context: Context): Promise<ConversationInfo>;
  delete(confirmation: DeleteConfirmation, context: Context): Promise<ConversationInfo>;
  submit(input: Input, context: Context): Promise<Result>;
  detach(): Promise<void>;
}
export interface Application {
  readonly defaultConversationId: ConversationId;
  readonly failure: Promise<ManagementFailure>;
  attach(id: ConversationId, observe: (view: View) => void, context: Context): Promise<Client>;
  close(context: Context): Promise<void>;
}
type DispatchPhase = 'paused' | 'running';
type ApplicationRun = { phase: DispatchPhase } | { phase: 'closing'; beforeClose: DispatchPhase };
type ClientPhase = 'preparing' | 'staged' | 'visible' | 'sealed' | 'ending';
type SubmitProgress = { phase: 'admitting' } | { phase: 'waiting'; submission: Submission } |
  { phase: 'reconciling'; submission: Submission; receipt: SettledSubmissionRecord };
type InternalClient = {
  id: ConversationId; borrowedLifetimeContext: Context; scope: Context;
  readonly phase: ClientPhase; client: Client;
  activate(): Promise<void>; seal(): void; retitle(title: string): void;
  end(reason: ClientEnd['reason'], error?: unknown): Promise<void>;
  report(problem: NonNullable<View['problem']>): void;
};
type ConversationMetadata = { selectedId: number; items: Record<string, { title: string; deleted: boolean }> };
const metadataDefaults = (): ConversationMetadata => ({ selectedId: ROOT_CONVERSATION_ID, items: {} });
const ConversationMetadataDoc = defineDoc({ kind: 'genu.conversations', version: 1, scope: 'session', initial: metadataDefaults });
function object(value: unknown): value is Record<string, unknown> { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function safeText(value: string) { return value.length > 0 && value.trim() === value && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value); }
function validId(value: number) { return Number.isSafeInteger(value) && value > 0; }
function isConversationMetadata(value: unknown): value is ConversationMetadata {
  return object(value) && Object.keys(value).length === 2 && typeof value.selectedId === 'number' && validId(value.selectedId) &&
    object(value.items) && Object.entries(value.items).every(([key, item]) => /^[1-9][0-9]*$/.test(key) &&
      validId(Number(key)) && String(Number(key)) === key && object(item) && Object.keys(item).length === 2 &&
      typeof item.title === 'string' && safeText(item.title) && typeof item.deleted === 'boolean');
}
async function savedMetadata(harness: Harness, context: Context): Promise<ConversationMetadata | undefined> {
  try {
    const saved = await harness.snapshot(ConversationMetadataDoc, context);
    if (saved === undefined) return undefined;
    if (!isConversationMetadata(saved)) throw new Error('Invalid metadata shape.');
    return saved;
  } catch (cause) { throw new ManagedFailure('MetadataInvalid', 'Saved Conversation metadata is invalid.', cause); }
}
async function metadata(harness: Harness, context: Context): Promise<ConversationMetadata> {
  return (await savedMetadata(harness, context)) ?? metadataDefaults();
}
async function records(harness: Harness, context: Context) {
  return harness.commit(async tx => {
    const rows: ConversationRecord[] = [];
    let cursor: Cursor | undefined;
    do {
      const page = await tx.scanConversations({}, 256, cursor);
      rows.push(...page.items); cursor = page.next;
    } while (cursor);
    return rows;
  }, context);
}
function membership(row: ConversationRecord, saved: ConversationMetadata): 'available' | 'owned' | 'deleted' {
  if (row.owner) return 'owned';
  return saved.items[String(row.id)]?.deleted ? 'deleted' : 'available';
}
function member(rows: readonly ConversationRecord[], saved: ConversationMetadata, id: number): ConversationRecord {
  if (!validId(id)) throw new ManagedFailure('InvalidInput', 'Use a positive safe integer Conversation ID.');
  const record = rows.find(row => row.id === id);
  if (!record) throw new ManagedFailure('ConversationNotFound', 'The Conversation does not exist.');
  const status = membership(record, saved);
  if (status === 'owned') throw new ManagedFailure('ConversationOwned', 'Task-owned Conversations cannot be managed here.');
  if (status === 'deleted') throw new ManagedFailure('ConversationDeleted', 'The Conversation is logically deleted. Its history remains saved.');
  return record;
}
async function validateConversation(harness: Harness, id: ConversationId, models: Models, registry: Registry, context: Context) {
  const conversation = await harness.conversation(id, context);
  if (!conversation) throw new ManagedFailure('ConversationNotFound', 'The saved Conversation does not exist.');
  const saved = await harness.snapshot(AgentDoc, id, context);
  const resolved = await conversation.agent(context);
  if (!resolved.model || !models.getModel(resolved.model.provider, resolved.model.modelId)) {
    const model = resolved.model;
    const safe = model && [model.provider, model.modelId].every(value => typeof value === 'string' && safeText(value));
    const detail = safe ? `Saved model ${model.provider}/${model.modelId} is not configured.` : 'The saved model reference is unavailable.';
    throw new ManagedFailure('ModelUnavailable', `Conversation ${id}: ${detail} Saved model unchanged; no replacement selected. Saved history retained.`);
  }
  const selection = saved?.extensions;
  for (const name of Array.isArray(selection) ? selection : selection?.add ?? []) {
    if (!registry.snapshot().extension(name)) throw new ManagedFailure('ExtensionUnavailable', `Conversation ${id}: a saved extension is not installed.`);
  }
  for (const name of [...(Array.isArray(saved?.tools) ? saved.tools : []),
    ...(Array.isArray(saved?.modelTools) ? saved.modelTools : saved?.modelTools?.add ?? [])]) {
    if (!registry.snapshot().tools().some(item => item.tool.name === name)) {
      throw new ManagedFailure('ToolUnavailable', `Conversation ${id}: a saved tool is not installed.`);
    }
  }
  // Keep native filesystem error identity on startup; management wraps it at its own boundary.
  if (!resolved.cwd || !(await stat(resolved.cwd)).isDirectory()) {
    throw new ManagedFailure('WorkingDirectoryUnavailable', `Conversation ${id}: the saved working directory is unavailable.`);
  }
  context.abortSignal?.throwIfAborted();
  return conversation;
}
function visibleAncestor(rows: readonly ConversationRecord[], id: ConversationId): ConversationRecord {
  const seen = new Set<ConversationId>();
  let row = rows.find(row => row.id === id);
  while (row?.owner) {
    if (seen.has(row.id)) throw new ManagedFailure('MetadataInvalid', 'Saved Conversation ownership is invalid.');
    seen.add(row.id); const owner = row.owner.conversationId;
    row = rows.find(row => row.id === owner);
  }
  if (!row) throw new ManagedFailure('ConversationNotFound', 'A saved work owner is missing.');
  return row;
}
function errorCode(error: unknown) {
  return error !== null && (typeof error === 'object' || typeof error === 'function') && 'code' in error ? error.code : undefined;
}
function failure(code: string, message: string, cause?: unknown, details: {requestId?: string; submissionId?: SubmissionId} = {}) {
  return Object.assign(new Error(message, cause === undefined ? undefined : { cause }), { code, ...details });
}
/** Only this Module's authentic management failure can supply a Host diagnostic. */
export function applicationDiagnostic(error: unknown): string | undefined {
  return isManagementFailure(error) ? error.message : undefined;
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
  let owner: { kind: 'storage' } | { kind: 'harness'; harness: Harness } = { kind: 'storage' };
  try {
    const harness = await Harness.open(storage, {
      models, registry,
      env: ({ cwd }) => {
        if (!environments.has(cwd)) environments.set(cwd, new NodeExecutionEnv({ cwd: cwd! }));
        return environments.get(cwd);
      },
    }, context);
    owner = { kind: 'harness', harness };
    const initialInspection = await harness.inspect(context);
    const persisted = await savedMetadata(harness, context);
    const saved = persisted ?? metadataDefaults();
    let rows = await records(harness, context);
    if (!persisted && !rows.some(row => row.id === ROOT_CONVERSATION_ID)) {
      await harness.root(context, { agent });
      rows = await records(harness, context);
    }
    const selected = member(rows, saved, saved.selectedId);
    const validation = new Set([selected.id, ...initialInspection.tasks.map(task => task.record.conversationId),
      ...initialInspection.submissions.map(record => record.conversationId)]);
    for (const id of validation) {
      const ancestor = visibleAncestor(rows, id);
      if (membership(ancestor, saved) === 'deleted') {
        throw new ManagedFailure('ConversationDeleted', `Conversation ${id}: saved work belongs to a logically deleted Conversation.`);
      }
      await validateConversation(harness, id, models, registry, context);
    }
    return createApplication(harness, selected.id, storage, environments, initialInspection, models, registry, agent, cleanup);
  } catch (primary) {
    const errors = [primary];
    try {
      if (owner.kind === 'harness') await owner.harness.close(cleanup);
      else await storage.close(cleanup); // Selected native stores have repeat-safe close, including failed open.
    } catch (error) { errors.push(error); }
    for (const env of environments.values()) {
      try { await env.cleanup(cleanup); } catch (error) { errors.push(error); }
    }
    throw combined(errors, 'Application opening and cleanup failed.');
  }
}

function createApplication(harness: Harness, startupSelection: ConversationId, storage: Storage,
  environments: Map<string | undefined, NodeExecutionEnv>, initialInspection: HarnessInspection,
  models: Models, registry: Registry, agent: AgentChange, cleanup: Context): Application {
  const resources = {
    clients: new Set<InternalClient>(),
    opening: new Set<Promise<unknown>>(),
    recovering: new Set<Promise<void>>(),
    environments,
  };
  const admission = {
    tail: Promise.resolve<unknown>(undefined),
    jobs: new Set<Promise<unknown>>(),
    pins: new Map<ConversationId, number>(),
  };
  const problems = new Map<ConversationId, ConversationProblem>();
  const fatalNotification = Promise.withResolvers<ManagementFailure>();
  let run: ApplicationRun = { phase: 'paused' };
  let closing: Promise<void> | undefined;
  // A native or write failure can still arrive during close.
  let fatal: ManagementFailure | undefined;
  let mutationInFlight: MutationState | undefined;

  function isClosing() { return run.phase === 'closing'; }
  function trackJob<T>(promise: Promise<T>, collection = resources.opening): Promise<T> {
    collection.add(promise);
    void promise.finally(() => collection.delete(promise)).catch(() => {});
    return promise;
  }
  function admitRaw<T>(context: Context, operation: () => Promise<T>): Promise<T> {
    const raw = admission.tail.then(() => {
      if (isClosing() || fatal) throw new ManagedFailure('ApplicationClosed', 'The Application is closed.', fatal);
      context.abortSignal?.throwIfAborted();
      return operation();
    });
    // A cancelled caller wait never advances the raw queue.
    admission.tail = raw.catch(() => {});
    return trackJob(raw, admission.jobs);
  }
  function reserveTarget(id: ConversationId) { admission.pins.set(id, (admission.pins.get(id) ?? 0) + 1); }
  function releaseTarget(id: ConversationId) {
    const count = admission.pins.get(id)! - 1;
    if (count) admission.pins.set(id, count); else admission.pins.delete(id);
  }
  function beginWrite(state: MutationState, selecting?: ConversationId) {
    state.mutation = 'uncertain';
    if (selecting !== undefined) state.selection = { state: 'uncertain', conversationId: selecting };
    mutationInFlight = state;
  }
  function commitWrite(state: MutationState, outcome?: { createdId: ConversationId } | { selectedId: ConversationId }) {
    state.mutation = 'committed';
    if (!outcome) return;
    if ('createdId' in outcome) state.createdId = outcome.createdId;
    else {
      startupSelection = outcome.selectedId;
      state.selection = { state: 'committed', conversationId: outcome.selectedId };
    }
  }
  function notifyFatal(error: unknown, state: MutationState = { mutation: 'none' }) {
    if (fatal) return;
    const problem = new ManagedFailure('HostFailed', 'Application ownership failed. Stop and reopen the saved store.', error, state);
    fatal = problem;
    fatalNotification.resolve(problem);
    for (const client of resources.clients) void client.end('failed', error);
  }
  function report(id: ConversationId, value: NonNullable<View['problem']>) {
    problems.set(id, { conversationId: id, ...value });
    for (const client of resources.clients) if (client.id === id) client.report(value);
  }
  for (const task of initialInspection.tasks) {
    if (task.state.kind === 'blocked') report(task.record.conversationId, { code: 'BlockedWork', message: 'Saved work cannot run with the installed registry.' });
  }

  const recoveryScope = withCancel(cleanup);

  // Reports alone are not fatal. The native Session/watch termination is authoritative.
  void harness.closed.then(end => {
    if (end.reason === 'failed') {
      notifyFatal(end.error, mutationInFlight);
    }
  });

  function resumeAfterDelivery() {
    if (run.phase !== 'paused') return;
    run = { phase: 'running' };
    harness.resume();
    // Reopen waits on the original receipts, even outside the selected Conversation.
    for (const record of initialInspection.submissions) {
      const recovery = (async () => {
        try {
          const submission = await harness.submission(record.id, recoveryScope.context);
          if (!submission) throw failure('RecoveryFailed', 'The saved input receipt is missing.');
          const receipt = await submission.wait(recoveryScope.context);
          if (receipt.status === 'done') {
            if (receipt.type === 'input') answerOf(await harness.commit(tx => tx.entry(receipt.answer!), recoveryScope.context));
            problems.delete(record.conversationId);
          } else {
            report(record.conversationId, { code: 'Unanswered', message: `Recovered input ${receipt.id} ended without an answer (${receipt.reason}).` });
          }
        } catch (error) {
          if (!isClosing()) {
            report(record.conversationId, {
              code: errorCode(error) === 'ReconciliationFailed' ? 'ReconciliationFailed' : 'RecoveryFailed',
              message: 'Saved work could not be reconciled. No input was resubmitted.',
            });
          }
        }
      })();
      resources.recovering.add(recovery);
      void recovery.finally(() => resources.recovering.delete(recovery));
    }
  }

  function acceptsCommands(source: InternalClient) {
    return source.phase === 'visible' && !source.scope.abortSignal?.aborted;
  }
  function requireSource(source: InternalClient) {
    if (!acceptsCommands(source)) throw new ManagedFailure('ClientClosed', 'The Client is closed.');
  }
  function unfinishedWork(inspection: HarnessInspection) {
    return inspection.tasks.length > 0 || inspection.submissions.length > 0;
  }
  function deleteRefusal(source: InternalClient, id: ConversationId, startupId: number, inspection?: HarnessInspection): DeleteRefusal | null {
    if (id === source.id) return 'current';
    if (id === startupId) return 'startup_selected';
    // Preparation is protected by its pin. Ending Clients stay attached until their joins finish.
    if ([...resources.clients].some(client => client.id === id && client.phase !== 'preparing' && client.phase !== 'staged')) return 'attached';
    if (admission.pins.has(id)) return 'opening';
    return inspection && unfinishedWork(inspection) ? 'work_pending' : null;
  }
  async function list(source: InternalClient, context: Context): Promise<readonly ConversationSummary[]> {
    try {
      return await awaitWithContext(admitRaw(context, async () => {
        requireSource(source);
        const saved = await metadata(harness, context);
        const rows = await records(harness, context);
        const inspection = await harness.inspect(context);
        const currentProblems = new Map(problems);
        for (const task of inspection.tasks) if (task.state.kind === 'blocked') currentProblems.set(task.record.conversationId, {
          conversationId: task.record.conversationId, code: 'BlockedWork', message: 'Saved work cannot run with the installed registry.',
        });
        return rows.filter(row => membership(row, saved) === 'available').map(row => ({
          id: row.id, title: saved.items[String(row.id)]?.title ?? 'Untitled', current: row.id === source.id,
          deleteRefusal: deleteRefusal(source, row.id, saved.selectedId, inspection),
          problems: [...currentProblems.values()].filter(problem => visibleAncestor(rows, problem.conversationId).id === row.id),
        }));
      }), context);
    } catch (cause) {
      if (isManagementFailure(cause)) throw cause;
      if (context.abortSignal?.aborted) throw new ManagedFailure('Cancelled', 'Conversation listing was cancelled.', cause);
      throw new ManagedFailure('HostFailed', 'Conversations could not be listed.', cause);
    }
  }

  function changeMetadata(source: InternalClient, change: { kind: 'rename' | 'delete'; id: number; title: string }, context: Context): Promise<ConversationInfo> {
    if (!acceptsCommands(source)) return Promise.reject(new ManagedFailure('ClientClosed', 'The Client is closed.'));
    const state: MutationState = { mutation: 'none' };
    const operation = withAbortSignal(source.scope.abortSignal!, context);
    const job = trackJob(admitRaw(operation, async () => {
      requireSource(source);
      if (typeof change.title !== 'string' || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(change.title)) {
        throw new ManagedFailure('InvalidInput', 'Use a nonempty single-line title without control characters.');
      }
      const title = change.kind === 'rename' ? change.title.trim() : change.title;
      if (!safeText(title)) throw new ManagedFailure('InvalidInput', 'Use a nonempty single-line title.');
      const saved = await metadata(harness, operation);
      const row = member(await records(harness, operation), saved, change.id);
      const previous = saved.items[String(row.id)]?.title ?? 'Untitled';
      if (change.kind === 'delete') {
        if (previous !== title) throw new ManagedFailure('TitleChanged', 'The Conversation title changed. List it and confirm again.');
        const early = deleteRefusal(source, row.id, saved.selectedId);
        const codes = { current: 'CurrentConversation', startup_selected: 'StartupSelected', attached: 'ConversationAttached',
          opening: 'ConversationOpening', work_pending: 'WorkPending' } satisfies Record<DeleteRefusal, ManagementErrorCode>;
        if (early) throw new ManagedFailure(codes[early], 'The Conversation cannot be logically deleted while it is current, selected, attached, or opening.');
        // Fixed built-ins/CodingTools, one healthy owner, no escaped native handles or registry mutation.
        // Arbitrary custom post-terminal work invalidates this predicate; this is not universal native quiescence.
        const inspection = await harness.inspect(operation);
        if (unfinishedWork(inspection)) {
          throw new ManagedFailure('WorkPending', 'Saved work is unfinished in this store. No Conversation was logically deleted.');
        }
      }
      requireSource(source);
      operation.abortSignal?.throwIfAborted();
      if (change.kind === 'delete' || previous !== title) {
        beginWrite(state);
        try {
          await harness.commit(async tx => {
            const doc = await tx.doc(ConversationMetadataDoc);
            const key = String(row.id);
            doc.items[key] ??= { title: previous, deleted: false };
            if (change.kind === 'delete') doc.items[key].deleted = true;
            else doc.items[key].title = title;
          }, withoutAbortSignal(operation));
          commitWrite(state);
        } catch (cause) {
          notifyFatal(cause, state);
          throw new ManagedFailure('HostFailed', 'Conversation metadata settlement is uncertain. Stop and reopen the saved store.', cause, state);
        } finally { mutationInFlight = undefined; }
      }
      if (change.kind === 'rename') {
        for (const client of resources.clients) if (client.id === row.id) client.retitle(title);
      }
      return { id: row.id, title };
    }).catch(cause => {
      if (isManagementFailure(cause)) throw new ManagedFailure(cause.code, cause.message, cause.cause, state);
      if (operation.abortSignal?.aborted) throw new ManagedFailure('Cancelled', 'The metadata change was cancelled.', cause, state);
      throw new ManagedFailure('HostFailed', 'Conversation metadata could not be changed.', cause, state);
    }));
    return awaitWithContext(job, operation).catch(cause => {
      if (operation.abortSignal?.aborted) throw new ManagedFailure('Cancelled', 'The metadata wait was cancelled.', cause, state);
      throw cause;
    });
  }

  function manage(source: InternalClient, id: number | undefined, title: string | undefined,
    observe: (view: View) => void, context: Context): Promise<Client> {
    const state: MutationState = { mutation: 'none', selection: { state: 'unchanged' } };
    const operation = withCancel(withAbortSignal(source.scope.abortSignal!, context));
    let candidate: InternalClient | undefined;
    let target: ConversationId | undefined;
    const job = trackJob((async () => {
      try {
        if (typeof observe !== 'function') throw new ManagedFailure('InvalidInput', 'An observer function is required.');
        target = await admitRaw(operation.context, async () => {
          requireSource(source);
          const saved = await metadata(harness, operation.context);
          if (id !== undefined) {
            const row = member(await records(harness, operation.context), saved, id);
            reserveTarget(row.id); return row.id;
          }
          if (title !== undefined && (typeof title !== 'string' || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(title))) {
            throw new ManagedFailure('InvalidInput', 'Use a single-line title without control characters.');
          }
          const name = title?.trim() || 'Untitled';
          if (!safeText(name)) throw new ManagedFailure('InvalidInput', 'Use a single-line title without control characters.');
          operation.context.abortSignal?.throwIfAborted();
          beginWrite(state);
          let created: Conversation;
          try {
            created = await harness.createConversation({ ownership: { kind: 'ownerless' }, agent,
              init: async (tx, createdId) => {
                const doc = await tx.doc(ConversationMetadataDoc);
                doc.items[String(createdId)] = { title: name, deleted: false };
              },
            }, withoutAbortSignal(operation.context));
          } catch (cause) { notifyFatal(cause, state); throw new ManagedFailure('SelectionUncertain', 'Conversation creation settlement is uncertain. Do not retry automatically.', cause, state); }
          mutationInFlight = undefined;
          commitWrite(state, { createdId: created.id });
          reserveTarget(created.id); return created.id;
        });
        candidate = await prepareClient(target, observe, source.borrowedLifetimeContext, operation.context);
        await admitRaw(operation.context, async () => {
          requireSource(source);
          if (candidate!.phase !== 'staged' || candidate!.scope.abortSignal?.aborted || !admission.pins.has(target!)) {
            throw new ManagedFailure('ClientClosed', 'The candidate Client closed before selection.');
          }
          const saved = await metadata(harness, operation.context);
          member(await records(harness, operation.context), saved, target!);
          candidate!.retitle(saved.items[String(target)]?.title ?? 'Untitled');
          operation.context.abortSignal?.throwIfAborted();
          if (saved.selectedId !== target) {
            beginWrite(state, target!);
            try {
              await harness.commit(async tx => { const doc = await tx.doc(ConversationMetadataDoc); doc.selectedId = target!; }, withoutAbortSignal(operation.context));
            } catch (cause) {
              notifyFatal(cause, state);
              throw new ManagedFailure('SelectionUncertain', 'Startup selection settlement is uncertain. Stop and reopen the saved store.', cause, state);
            }
          }
          mutationInFlight = undefined;
          commitWrite(state, { selectedId: target! });
          source.seal();
        });
        // The lane owns only admission. Joining source waits here cannot block other Clients.
        try { await source.end('detached'); }
        catch (cause) { notifyFatal(cause, state); throw new ManagedFailure('HostFailed', 'Selection committed, but the previous Client could not close.', cause, state); }
        if (isClosing() || candidate.scope.abortSignal?.aborted) throw new ManagedFailure('Cancelled', 'Selection committed, but the replacement lifetime ended.', undefined, state);
        await candidate.activate();
        return candidate.client;
      } catch (cause) {
        let observerFailed = false;
        if (candidate) {
          try { await candidate.end('detached'); }
          catch (cleanupError) {
            const errors = combined([cause, cleanupError], 'Conversation opening and cleanup failed.');
            notifyFatal(errors, state);
            throw new ManagedFailure('HostFailed', 'Conversation cleanup failed. Stop and reopen the saved store.', errors, state);
          }
          observerFailed = (await candidate.client.closed).reason === 'observer_failed';
        }
        if (isManagementFailure(cause)) throw new ManagedFailure(cause.code, cause.message, cause.cause, state);
        const selected = state.selection?.state === 'committed';
        if (source.phase !== 'visible' && !context.abortSignal?.aborted && !selected && !isClosing() && !fatal) {
          throw new ManagedFailure('ClientClosed', 'The source Client is closed.', cause, state);
        }
        if (operation.context.abortSignal?.aborted || isClosing()) throw new ManagedFailure('Cancelled', 'Conversation opening was cancelled.', cause, state);
        if (selected && !observerFailed) notifyFatal(cause, state);
        if (errorCode(cause) === 'ENOENT' || errorCode(cause) === 'ENOTDIR') {
          throw new ManagedFailure('WorkingDirectoryUnavailable', 'The saved working directory is unavailable.', cause, state);
        }
        throw new ManagedFailure('HostFailed', selected ? 'Selection committed, but handover failed.' : 'The Conversation could not be opened.', cause, state);
      } finally {
        if (target !== undefined) releaseTarget(target);
        operation.cancel();
      }
    })());
    return awaitWithContext(job, context).catch(cause => {
      if (context.abortSignal?.aborted) throw new ManagedFailure('Cancelled', 'Conversation opening wait was cancelled.', cause, state);
      throw cause;
    });
  }

  async function prepareClient(id: ConversationId, observe: (view: View) => void, borrowed: Context, operationContext: Context): Promise<InternalClient> {
    if (isClosing() || fatal) throw failure('ApplicationClosed', 'The Application is closed.', fatal);
    if (typeof observe !== 'function') throw new TypeError('An observer function is required.');
    const child = withCancel(borrowed);
    const waits = new Set<ReturnType<typeof withCancel>>();
    const work = new Set<Promise<unknown>>();
    const closed = Promise.withResolvers<ClientEnd>();
    let phase: ClientPhase = 'preparing';
    const stage = withCancel(operationContext.abortSignal ? withAbortSignal(operationContext.abortSignal, child.context) : child.context);
    const delivery: { watch?: ConversationWatch; tail: Promise<unknown> } = { tail: Promise.resolve() };
    let ending: Promise<void> | undefined;
    const projection: { frame?: ConversationView; answer?: Answer; problem?: View['problem']; replayFloor: number } = {
      replayFloor: 0, problem: problems.get(id),
    };
    let revision = 0;
    let conversation: Conversation | undefined;
    let titleForClient = 'Untitled';

    function acceptsWatchWork() { return phase !== 'sealed' && phase !== 'ending'; }
    function enqueue<T>(operation: () => T | Promise<T>): Promise<T | undefined> {
      const result = delivery.tail.then(() => acceptsWatchWork() ? operation() : undefined);
      delivery.tail = result.catch(() => {});
      return result;
    }
    function track<T>(promise: Promise<T>): Promise<T> {
      work.add(promise);
      void promise.finally(() => work.delete(promise)).catch(() => {});
      return promise;
    }
    function end(reason: ClientEnd['reason'], error?: unknown): Promise<void> {
      if (ending) return ending;
      phase = 'ending'; // Seal delivery before cancellation, since native stop does not join callbacks.
      child.context.abortSignal!.removeEventListener('abort', onAbort);
      stage.context.abortSignal!.removeEventListener('abort', onStageAbort);
      child.cancel();
      for (const wait of waits) wait.cancel();
      const stopped = Promise.resolve().then(() => delivery.watch?.stop());
      ending = (async () => {
        const errors: unknown[] = [];
        try { await stopped; } catch (error) { errors.push(error); }
        await Promise.allSettled([...work]);
        await delivery.tail;
        projection.frame = undefined;
        projection.answer = undefined;
        delivery.watch = undefined;
        conversation = undefined;
        resources.clients.delete(internal);
        closed.resolve({ reason, ...(error === undefined ? {} : { error }) });
        if (errors.length) throw combined(errors, 'Client cleanup failed.');
      })();
      void ending.catch(() => {});
      return ending;
    }
    const internal: InternalClient = {
      id, borrowedLifetimeContext: borrowed, scope: child.context,
      get phase() { return phase; },
      client: {
        conversationId: id, closed: closed.promise,
        list: context => list(internal, context),
        create: (title, observe, context) => manage(internal, undefined, title, observe, context),
        open: (id, observe, context) => manage(internal, id, undefined, observe, context),
        rename: (id, title, context) => changeMetadata(internal, { kind: 'rename', id, title }, context),
        delete: (confirmation, context) => changeMetadata(internal, { kind: 'delete', id: confirmation?.id, title: confirmation?.title }, context),
        submit: (input, waitContext) => track(submit(input, waitContext)),
        detach: () => end('detached'),
      },
      async activate() {
        await enqueue(() => {
          if (phase !== 'staged' || isClosing()) throw new ManagedFailure('ClientClosed', 'The candidate Client is closed.');
          phase = 'visible';
          deliver(true);
        });
        if (!acceptsWatchWork()) throw new ManagedFailure('ClientClosed', 'The candidate Client ended before activation.');
        resumeAfterDelivery();
      },
      seal() { if (phase === 'visible') phase = 'sealed'; },
      retitle(title) { titleForClient = title; },
      end, report(value) {
        void enqueue(() => { projection.problem = value; deliver(); }).catch(error => { void end('failed', error); });
      },
    };
    resources.clients.add(internal);
    function onAbort() { void end('detached'); }
    child.context.abortSignal!.addEventListener('abort', onAbort, { once: true });
    function onStageAbort() { void end('detached'); }
    stage.context.abortSignal!.addEventListener('abort', onStageAbort, { once: true });

    function deliver(initial = false) {
      if (phase !== 'visible') return;
      const { frame, answer, problem } = projection;
      // These built-in document kinds are validated and owned by the native Harness.
      const live = frame?.docs['pi.live'] as LiveState | undefined;
      const taskId = live?.run?.taskId;
      const message = live?.generation ? live.generation.message : live?.tools
        ? frame!.entries.findLast(entry => AssistantEntry.is(entry) && entry.byTaskId === taskId)
          ?.model?.find(message => message.role === 'assistant')
        : undefined;
      const response = taskId && (!answer || taskId > answer.taskId) ? {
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
        conversation: { id, title: titleForClient },
        initial, revision: ++revision,
        pending: !!live?.run || !!(frame?.docs['pi.inbox'] as InboxState | undefined)?.items?.length,
        ...(response ? { response } : {}), ...(answer ? { completed: answer } : {}),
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

    function isNewAnswer(entryId: EntryId) {
      return !projection.answer || entryId > projection.answer.entryId;
    }
    async function projectFrame(frame: ConversationView, initial: boolean) {
      projection.frame = frame;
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
      if (initial && pending) projection.replayFloor = candidate?.answer ?? 0;
      if (latestInput?.status === 'unanswered' && !pending) {
        projection.problem = { code: 'Unanswered', message: `Input ${latestInput.id} ended without an answer (${latestInput.reason}).` };
      }
      if (candidate && candidate.answer > projection.replayFloor && isNewAnswer(candidate.answer)) {
        projection.answer = answerOf(frame.entries.find(entry => entry.id === candidate.answer) ??
          await harness.commit(tx => tx.entry(candidate.answer), child.context));
      }
      if (initial) {
        const dispatch = run.phase === 'closing' ? run.beforeClose : run.phase;
        const inspection = dispatch === 'running' ? await harness.inspect(child.context) : initialInspection;
        if (inspection.tasks.some(task => task.record.conversationId === id && task.state.kind === 'blocked')) {
          projection.problem = { code: 'BlockedWork', message: 'Saved work cannot run with the installed registry.' };
        }
      }
      deliver(initial);
    }

    async function submit(input: Input, waitContext: Context): Promise<Result> {
      if (phase !== 'visible' || isClosing() || fatal) throw failure('AttachmentClosed', 'The attachment is closed.', fatal);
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
      let progress: SubmitProgress = { phase: 'admitting' };
      try {
        const native = conversation!;
        const raw = admitRaw(wait.context, async () => {
          requireSource(internal);
          const saved = await metadata(harness, withoutAbortSignal(wait.context));
          member(await records(harness, withoutAbortSignal(wait.context)), saved, id);
          requireSource(internal);
          return native.submit({
            type: 'input', content: input.text, requestId: input.requestId,
            whenBusy: input.whenBusy ?? 'followUp',
          }, withoutAbortSignal(wait.context));
        });
        const submission = await awaitWithContext(raw, wait.context);
        progress = { phase: 'waiting', submission };
        const settled = await submission.wait(wait.context);
        progress = { phase: 'reconciling', submission, receipt: settled };
        const result = await enqueue(async () => {
          const answer = settled.status === 'done'
            ? answerOf(await harness.commit(tx => tx.entry(settled.answer!), wait.context)) : undefined;
          if (answer && isNewAnswer(answer.entryId)) projection.answer = answer;
          if (!answer) projection.problem = { code: 'Unanswered', message: `Input ${settled.id} ended without an answer (${'reason' in settled ? settled.reason : undefined}).` };
          deliver();
          return { receipt: settled, ...(answer ? { answer } : {}) };
        });
        if (!result) throw failure('SubmissionWaitFailed', 'The admitted input wait ended after detach.', undefined,
          { requestId: input.requestId, submissionId: submission.id });
        return result;
      } catch (cause) {
        if (progress.phase === 'admitting') {
          if (cause instanceof ConversationBusy) throw cause;
          throw failure('AdmissionUncertain', 'Input admission is uncertain. Do not resubmit automatically.', cause,
            { requestId: input.requestId });
        }
        if (errorCode(cause) === 'ReconciliationFailed' || errorCode(cause) === 'SubmissionWaitFailed' ||
            (progress.phase === 'reconciling' && progress.receipt && !wait.context.abortSignal!.aborted)) throw cause;
        throw failure('SubmissionWaitFailed', 'The admitted input is no longer being awaited by this Client.', cause,
          { requestId: input.requestId, submissionId: progress.submission.id });
      } finally {
        waits.delete(wait);
        wait.cancel();
      }
    }

    try {
      stage.context.abortSignal!.throwIfAborted();
      conversation = await validateConversation(harness, id, models, registry, stage.context);
      titleForClient = (await metadata(harness, stage.context)).items[String(id)]?.title ?? 'Untitled';
      const acquired = await conversation.watch(child.context);
      if (!acceptsWatchWork()) { await acquired.stop(); throw new ManagedFailure('ClientClosed', 'The candidate closed during acquisition.'); }
      delivery.watch = acquired;
      const first = acquired.value;
      await enqueue(() => projectFrame(first, true));
      stage.context.abortSignal!.throwIfAborted();
      if (!acceptsWatchWork() || isClosing()) throw failure('AttachmentClosed', 'The attachment closed while opening.');
      acquired.start(frame => enqueue(() => projectFrame(frame, false)).catch(error => { void end('failed', error); }));
      void acquired.closed.then(outcome => {
        if (!acceptsWatchWork()) return;
        void end(outcome.reason === 'session_closed' ? 'host_closed' : 'failed', 'error' in outcome ? outcome.error : undefined);
      });
      if (phase === 'preparing') phase = 'staged';
      return internal;
    } catch (error) {
      await end('failed', error);
      throw error;
    } finally {
      stage.context.abortSignal!.removeEventListener('abort', onStageAbort);
      stage.cancel();
    }
  }

  return {
    get defaultConversationId() { return startupSelection; },
    failure: fatalNotification.promise,
    attach(id, observe, context) {
      return trackJob((async () => {
        let candidate: InternalClient | undefined;
        const target = await admitRaw(context, async () => {
          const row = member(await records(harness, context), await metadata(harness, context), id);
          reserveTarget(row.id); return row.id;
        });
        try {
          candidate = await prepareClient(target, observe, context, context);
          await candidate.activate();
          return candidate.client;
        } catch (error) { if (candidate) await candidate.end('failed', error); throw error; }
        finally { releaseTarget(target); }
      })());
    },
    close(_context) {
      if (closing) return closing;
      const completion = Promise.withResolvers<void>();
      closing = completion.promise; // Abort listeners can call close synchronously.
      if (run.phase !== 'closing') run = { phase: 'closing', beforeClose: run.phase };
      void (async () => {
        recoveryScope.cancel();
        const ends = [...resources.clients].map(client => client.end('host_closed'));
        // Begin native shutdown before joining any work that can need it to finish.
        const nativeClose = harness.close(cleanup);
        void nativeClose.catch(() => {});
        const errors: unknown[] = [];
        const joined = await Promise.allSettled(ends);
        for (const end of joined) if (end.status === 'rejected') errors.push(end.reason);
        await Promise.allSettled([...resources.opening, ...admission.jobs, ...resources.recovering]);
        try { await nativeClose; } catch (error) { errors.push(error); }
        for (const env of resources.environments.values()) {
          try { await env.cleanup(cleanup); } catch (error) { errors.push(error); }
        }
        resources.environments.clear();
        if (errors.length) throw combined(errors, 'Application cleanup failed.');
      })().then(completion.resolve, completion.reject);
      return closing;
    },
  };
}
