import { realpath, stat } from 'node:fs/promises';
import { withCancel, withAbortSignal, withoutAbortSignal, awaitWithContext } from '@earendil-works/chord/context';
import { Harness, AgentDoc, AssistantEntry, ConversationBusy, defineDoc, GenerationTask, LiveDoc, ROOT_CONVERSATION_ID,
  ToolResultEntry, ToolTask } from '@earendil-works/pi-durable';
import { NodeExecutionEnv } from '@earendil-works/pi-durable/env/node';
import { CONVERSATION_METADATA_KIND, SAVED_CHAT_UNAVAILABLE, assistantText, conversationTitle, isConversationMetadata, object, safeText, validId,
  type ConversationMetadata } from './conversations.ts';

import type { Context } from '@earendil-works/chord';
import type { Models, ToolResultMessage } from '@earendil-works/pi-ai';
import type { CodemodeNestedCall } from '@earendil-works/pi-durable/codemode';
import type { AgentChange, Registry, Storage, InputSubmissionDraft, SettledSubmissionRecord,
  ConversationId, EntryId, TaskId, SubmissionId, ToolSlot, NestedToolSlot, ConversationView, ConversationWatch,
  Conversation, ConversationRecord, LiveState, InboxState, EntryRecord, HarnessInspection, Cursor, Submission, SubmissionRecord, Tx,
} from '@earendil-works/pi-durable';

type InstalledSelection = { folder: string; id?: number };
export type StartupWarningKey = Readonly<{ conversationId: ConversationId; firstInput: SubmissionId }>;
export type ApplicationOptions = { models: Models; registry: Registry; storage: Storage; agent: AgentChange;
  installed?: InstalledSelection; onStartupInterruption?: (key: StartupWarningKey) => void };
export type Input = { text: string; requestId: string } & Pick<InputSubmissionDraft, 'whenBusy'>;
export type Answer = { entryId: EntryId; taskId: TaskId; text: string };
export type Result = { receipt: SettledSubmissionRecord; answer?: Answer };
export type ToolActivity = { key: string; name: string; state: ToolSlot['status']; output: string };
type CodemodeStep = Omit<ToolActivity, 'state'> & { state: ToolSlot['status'] | CodemodeNestedCall['status'] };
type CodemodeActivity = { key: string; code?: string; steps: CodemodeStep[];
  result?: { entryId: EntryId; text: string; isError: boolean } };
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
  'ConversationAttached' | 'ConversationOpening' | 'WorkPending' | 'TitleChanged' | 'ModelUnavailable' | 'SavedChatUnavailable' |
  'WorkingDirectoryUnavailable' | 'WorkspaceMismatch' | 'ExtensionUnavailable' | 'ToolUnavailable' | 'MetadataInvalid' |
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
type ChatLocation = { cwd: string; model: { provider: string; modelId: string } };
export type View = {
  conversation: ConversationInfo;
  location?: ChatLocation;
  initial: boolean; revision: number; pending: boolean;
  response?: { taskId: TaskId; thinking: string; text: string; tools: readonly ToolActivity[] };
  codemode?: readonly CodemodeActivity[];
  recoveredInterruption?: SubmissionId;
  blockingCompactions?: readonly TaskId[];
  completed?: Answer; problem?: { code: string; message: string; startupInput?: SubmissionId };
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
type InternalClient = {
  id: ConversationId; borrowedLifetimeContext: Context; scope: Context;
  phase: 'staging' | 'active' | 'sealed' | 'ended'; client: Client;
  activate(): Promise<void>; seal(): void; retitle(title: string): void;
  end(reason: ClientEnd['reason'], error?: unknown): Promise<void>;
  report(problem: NonNullable<View['problem']>): void;
};
const metadataDefaults = (): ConversationMetadata => ({ selectedId: ROOT_CONVERSATION_ID, items: {} });
const ConversationMetadataDoc = defineDoc({ kind: CONVERSATION_METADATA_KIND, version: 1, scope: 'session', initial: metadataDefaults });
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
function member(rows: readonly ConversationRecord[], saved: ConversationMetadata, id: number): ConversationRecord {
  if (!validId(id)) throw new ManagedFailure('InvalidInput', 'Use a positive safe integer Conversation ID.');
  const record = rows.find(row => row.id === id);
  if (!record) throw new ManagedFailure('ConversationNotFound', 'The Conversation does not exist.');
  if (record.owner) throw new ManagedFailure('ConversationOwned', 'Task-owned Conversations cannot be managed here.');
  if (saved.items[String(id)]?.deleted) throw new ManagedFailure('ConversationDeleted', 'The Conversation is logically deleted. Its history remains saved.');
  return record;
}
function workspaceMismatch() {
  return new ManagedFailure('WorkspaceMismatch', 'This store contains a chat or unfinished work with a different or unknown workspace folder. Genu did not run it. See Saved work in the Genu README.');
}
async function validateWorkspace(folder: string, cwd: string | undefined) {
  if (cwd === folder) {
    try { if (await realpath(cwd) === folder && (await stat(cwd)).isDirectory()) return; }
    catch { /* A missing or unreadable folder is not a usable workspace. */ }
  }
  throw workspaceMismatch();
}
async function validateConversation(harness: Harness, id: ConversationId, models: Models, registry: Registry, context: Context,
  installed?: InstalledSelection) {
  const conversation = await harness.conversation(id, context);
  if (!conversation) throw new ManagedFailure('ConversationNotFound', 'The saved Conversation does not exist.');
  const saved = await harness.snapshot(AgentDoc, id, context);
  if (installed) await validateWorkspace(installed.folder, saved?.cwd);
  const resolved = await conversation.agent(context);
  if (!resolved.model || !models.getModel(resolved.model.provider, resolved.model.modelId)) {
    if (installed) throw new ManagedFailure('ModelUnavailable', 'The saved model is not configured. Keep its provider and model IDs. Run genu --help for model setup.');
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
  if (!resolved.cwd || (!installed && !(await stat(resolved.cwd)).isDirectory())) {
    throw new ManagedFailure('WorkingDirectoryUnavailable', `Conversation ${id}: the saved working directory is unavailable.`);
  }
  context.abortSignal?.throwIfAborted();
  return { conversation, location: { cwd: resolved.cwd, model: resolved.model } satisfies ChatLocation };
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
export function applicationDiagnostic(error: unknown, installed = false): string | undefined {
  if (isManagementFailure(error) && (!installed || ['WorkspaceMismatch', 'ModelUnavailable', 'SavedChatUnavailable'].includes(error.code))) return error.message;
}
function combined(errors: unknown[], message: string) {
  if (errors.length === 1) return errors[0];
  return new AggregateError(errors, message);
}
function codemodeResult(entry: EntryRecord | undefined, parent: EntryRecord | undefined) {
  if (!ToolResultEntry.is(entry)) return;
  const message = entry.model?.[0];
  if (message?.role !== 'toolResult' || message.toolName !== 'codemode') return;
  // The generation writes rejections for unoffered calls. Tool tasks write their own failures.
  if (AssistantEntry.is(parent) && parent.byTaskId !== undefined && entry.byTaskId === parent.byTaskId &&
      entry.data.diagnostics.some(({ code }) => code === 'tool_unavailable')) return;
  return message;
}
function setCodemodeResult(activity: CodemodeActivity, entryId: EntryId, result: ToolResultMessage) {
  activity.result = { entryId, isError: result.isError, text: result.content.flatMap(part => part.type === 'text' ? [part.text] : []).join('\n') };
  // Unlike live done slots, these rows already state an outcome. Their VM IDs match native nested call IDs.
  if (!object(result.details) || !Array.isArray(result.details.calls)) return;
  for (const row of result.details.calls as unknown[]) {
    if (!object(row) || typeof row.id !== 'number' || !validId(row.id) || typeof row.name !== 'string' || !row.name ||
        (row.status !== 'ok' && row.status !== 'error' && row.status !== 'cancelled')) continue;
    activity.steps.push({ key: `${result.toolCallId}/c${row.id}`, name: row.name, state: row.status, output: '' });
  }
}
async function scanEntryRange(tx: Pick<Tx, 'scanEntries'>, id: ConversationId, minEntryId: EntryId, maxEntryId: EntryId) {
  const entries: EntryRecord[] = [];
  let cursor: Cursor | undefined;
  do {
    const page = await tx.scanEntries({ conversationId: id, minEntryId, maxEntryId, order: 'ascending' }, 256, cursor);
    entries.push(...page.items); cursor = page.next;
  } while (cursor);
  return entries;
}
type StartupRun = {
  conversationId: ConversationId;
  firstInput: SubmissionId;
  inputs: ReadonlySet<SubmissionId>;
  firstPlacement: EntryId;
  pausedTail: EntryId;
  confirmed: boolean;
  round?: { generation: TaskId; assistant: EntryId; unresolved: Set<TaskId> };
};
type StoredTask = NonNullable<Awaited<ReturnType<Storage['task']>>>;

function interruptedResultId(writer: StoredTask) {
  const outcome = writer.state.outcome;
  if (outcome?.status !== 'failed' && outcome?.status !== 'aborted') return;
  const link = outcome.result;
  if (object(link) && (link.kind === 'model' || (writer.version === 1 && link.kind === undefined)) && validId(link.entryId)) {
    return link.entryId as EntryId;
  }
}
function hasInterruption(entry: EntryRecord) {
  return ToolResultEntry.is(entry) && Array.isArray(entry.data?.diagnostics) &&
    entry.data.diagnostics.some(diagnostic => object(diagnostic) && diagnostic.code === 'interrupted');
}
async function matchesInterruption(storage: Storage, run: StartupRun, writer: StoredTask, result: EntryRecord, context: Context) {
  if (result.conversationId !== run.conversationId || writer.conversationId !== run.conversationId ||
      writer.kind !== ToolTask.definition.name || writer.id !== result.byTaskId || writer.owner === undefined ||
      interruptedResultId(writer) !== result.id || !hasInterruption(result)) return false;
  const input = writer.input;
  if (!object(input) || (input.kind !== 'model' && !(writer.version === 1 && input.kind === undefined)) ||
      !validId(input.assistant) || typeof input.callId !== 'string' ||
      input.assistant <= run.firstPlacement || input.assistant >= result.id) return false;
  const assistant = (await storage.entry(input.assistant as EntryId, context))?.entry;
  const message = assistant?.model?.[0], reply = result.model?.[0];
  if (!AssistantEntry.is(assistant) || assistant.conversationId !== run.conversationId || assistant.byTaskId !== writer.owner ||
      message?.role !== 'assistant' || reply?.role !== 'toolResult' || !reply.isError || reply.toolCallId !== input.callId ||
      !message.content.some(part => part.type === 'toolCall' && part.id === input.callId && part.name === reply.toolName)) return false;
  const generation = await storage.task(writer.owner, context);
  return generation?.kind === GenerationTask.definition.name && generation.conversationId === run.conversationId;
}
async function optionalEvidence<T>(read: () => Promise<T>): Promise<T | undefined> {
  try { return await read(); } catch { return undefined; }
}
async function captureStartupRuns(harness: Harness, storage: Storage, inspection: HarnessInspection, confirm: (run: StartupRun) => void, context: Context) {
  type PlacedInput = Extract<SubmissionRecord, { type: 'input'; status: 'placed' }>;
  const placed = new Map<ConversationId, PlacedInput[]>();
  for (const receipt of inspection.submissions) {
    if (receipt.type !== 'input' || receipt.status !== 'placed') continue;
    const group = placed.get(receipt.conversationId);
    if (group) group.push(receipt); else placed.set(receipt.conversationId, [receipt]);
  }
  const runs = new Map<ConversationId, StartupRun>();
  for (const [id, receipts] of placed) {
    const live = await harness.snapshot(LiveDoc, id, context).catch(() => undefined);
    if (!live?.run) continue;
    const { taskId, inputs } = live.run;
    const matching = receipts.filter(receipt => inputs.includes(receipt.id)).sort((a, b) => a.entry - b.entry);
    const first = matching[0];
    if (!first) continue;
    // Keep the Session's ordering, but bypass its fatal storage guard for warning-only history reads.
    await harness.commit(async () => {
      const tail = (await storage.scanEntries({ conversationId: id, order: 'descending' }, 1, undefined, context)).items[0];
      if (!tail || tail.id < first.entry) return;
      const run: StartupRun = { conversationId: id, firstInput: first.id, inputs: new Set(matching.map(({ id }) => id)),
        firstPlacement: first.entry, pausedTail: tail.id, confirmed: false };
      runs.set(id, run);
      const generation = await optionalEvidence(() => storage.task(taskId, context));
      const checkpoint = generation?.state.checkpoint;
      if (generation?.kind === GenerationTask.definition.name && generation.conversationId === id &&
          object(checkpoint) && checkpoint.phase === 'tools' && validId(checkpoint.assistant) &&
          Array.isArray(checkpoint.tools) && checkpoint.tools.every(validId)) {
        run.round = { generation: taskId, assistant: checkpoint.assistant as EntryId, unresolved: new Set(checkpoint.tools as TaskId[]) };
      }
      const history: Pick<Tx, 'scanEntries'> = {
        scanEntries: (query, limit, cursor) => storage.scanEntries(query, limit, cursor, context),
      };
      for (const entry of await scanEntryRange(history, id, first.entry, tail.id)) {
        const writerId = entry.byTaskId;
        if (entry.conversationId !== id || writerId === undefined || !hasInterruption(entry)) continue;
        const writer = await optionalEvidence(() => storage.task(writerId, context));
        if (writer && await optionalEvidence(() => matchesInterruption(storage, run, writer, entry, context))) {
          confirm(run);
          break;
        }
      }
    }, context).catch(() => {});
  }
  context.abortSignal?.throwIfAborted();
  return runs;
}
function codemodeOf(entries: readonly EntryRecord[], live: LiveState | undefined, assistant: EntryRecord | undefined, after: number, through: number) {
  const scripts = new Map<string, CodemodeActivity>();
  const parents = new Map<TaskId, CodemodeActivity>();
  const categorized = new Set<ToolSlot | NestedToolSlot>();
  const liveKeys = new Set<string>();
  function script(entry: EntryRecord | undefined, callId: string) {
    if (!entry) return;
    const key = `${entry.id}:${callId}`;
    const existing = scripts.get(key);
    if (existing) return existing;
    const message = entry.model?.find(message => message.role === 'assistant');
    const call = message?.content.find(part => part.type === 'toolCall' && part.name === 'codemode' && part.id === callId);
    if (call?.type !== 'toolCall') return;
    const code: unknown = call.arguments?.code;
    const activity: CodemodeActivity = { key, code: typeof code === 'string' ? code : undefined, steps: [] };
    scripts.set(key, activity);
    return activity;
  }
  if (through > after) {
    // A coalesced frame can lose the live round. Pair its saved results in entry order.
    for (const entry of entries) {
      if (entry.id <= after || !ToolResultEntry.is(entry)) continue;
      const parent = entries.findLast(candidate => candidate.id < entry.id && AssistantEntry.is(candidate));
      const result = codemodeResult(entry, parent);
      if (!result) continue;
      const activity = script(parent, result.toolCallId);
      if (activity) setCodemodeResult(activity, entry.id, result);
    }
  }
  for (const slot of live?.tools ?? []) {
    // Durable marks unoffered calls done without creating a tool task.
    if (slot.name !== 'codemode' || (slot.status === 'done' && slot.taskId === undefined)) continue;
    const activity = script(assistant, slot.callId);
    if (!activity) continue;
    categorized.add(slot);
    liveKeys.add(activity.key);
    if (slot.taskId !== undefined) parents.set(slot.taskId, activity);
    if (slot.entry !== undefined && !activity.result) {
      const result = codemodeResult(entries.find(entry => entry.id === slot.entry), assistant);
      if (result?.toolCallId === slot.callId) setCodemodeResult(activity, slot.entry, result);
    }
  }
  for (const slot of live?.nestedTools ?? []) {
    const activity = parents.get(slot.parentTaskId);
    if (!activity) continue;
    categorized.add(slot);
    activity.steps.push({ key: slot.callId, name: slot.name,
      state: slot.summary ? (slot.summary.isError ? 'error' : 'ok') : slot.status, output: slot.output ?? '' });
  }
  return { scripts: [...scripts.values()], categorized, liveKeys };
}
function answerOf(entry: EntryRecord | undefined): Answer {
  const message = entry?.model?.find(message => message.role === 'assistant');
  if (!AssistantEntry.is(entry) || !entry.byTaskId || !message) {
    throw failure('ReconciliationFailed', 'The saved answer or its native task attribution is missing.');
  }
  return { entryId: entry.id, taskId: entry.byTaskId, text: assistantText(message.content) };
}

/**
 * Transfer Storage ownership, including on failed open. Models and Registry stay host-owned.
 * The host Context is borrowed, never a Client prompt context.
 */
export async function openApplication({ models, registry, storage, agent, installed, onStartupInterruption }: ApplicationOptions, context: Context): Promise<Application> {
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
    const initialInspection = await harness.inspect(context);
    const persisted = await savedMetadata(harness, context);
    const saved = persisted ?? metadataDefaults();
    let rows = await records(harness, context);
    // Inspect the store while paused, using each work item's own Conversation (not its visible owner).
    const work = new Set([...initialInspection.tasks.map(task => task.record.conversationId),
      ...initialInspection.submissions.map(record => record.conversationId)]);
    if (installed) agent = { ...agent, cwd: installed.folder };
    const chosen = installed?.id;
    if (chosen === undefined && !persisted && !rows.some(row => row.id === ROOT_CONVERSATION_ID)) {
      if (installed) {
        if (rows.length || work.size) throw workspaceMismatch();
        await validateWorkspace(installed.folder, installed.folder);
      }
      await harness.root(context, { agent });
      rows = await records(harness, context);
    }
    let selected: ConversationRecord;
    try { selected = member(rows, saved, chosen ?? saved.selectedId); }
    catch (cause) {
      if (chosen === undefined) throw cause;
      throw new ManagedFailure('SavedChatUnavailable', SAVED_CHAT_UNAVAILABLE, cause);
    }
    const validation = new Set([selected.id, ...work]);
    for (const id of validation) {
      const ancestor = visibleAncestor(rows, id);
      if (saved.items[String(ancestor.id)]?.deleted) {
        throw new ManagedFailure('ConversationDeleted', `Conversation ${id}: saved work belongs to a logically deleted Conversation.`);
      }
      await validateConversation(harness, id, models, registry, context, installed);
    }
    if (chosen !== undefined && chosen !== saved.selectedId) {
      await harness.commit(async tx => { const doc = await tx.doc(ConversationMetadataDoc); doc.selectedId = chosen; }, context);
    }
    function confirm(run: StartupRun) {
      run.confirmed = true;
      if (run.conversationId === selected.id) onStartupInterruption?.({ conversationId: run.conversationId, firstInput: run.firstInput });
    }
    const startupRuns = await captureStartupRuns(harness, storage, initialInspection, confirm, context);
    return createApplication(harness, selected.id, storage, environments, initialInspection, startupRuns, confirm, models, registry, agent, cleanup, installed);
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
  environments: Map<string | undefined, NodeExecutionEnv>, initialInspection: HarnessInspection, startupRuns: Map<ConversationId, StartupRun>,
  confirm: (run: StartupRun) => void, models: Models, registry: Registry, agent: AgentChange, cleanup: Context, installed?: InstalledSelection): Application {
  const attachments = new Set<InternalClient>();
  const opening = new Set<Promise<unknown>>();
  const recovering = new Set<Promise<void>>();
  const admissions = new Set<Promise<unknown>>();
  const pins = new Map<ConversationId, number>();
  const problems = new Map<ConversationId, ConversationProblem & NonNullable<View['problem']>>();
  const fatalNotification = Promise.withResolvers<ManagementFailure>();
  const codemodeInstalled = () => registry.snapshot().tools().some(({ tool }) => tool.name === 'codemode');
  let admission: Promise<unknown> = Promise.resolve();
  let mutationInFlight: MutationState | undefined;

  function trackJob<T>(promise: Promise<T>, collection = opening): Promise<T> {
    collection.add(promise);
    void promise.finally(() => collection.delete(promise)).catch(() => {});
    return promise;
  }
  function withAdmission<T>(context: Context, operation: () => Promise<T>): Promise<T> {
    const raw = admission.then(() => {
      if (sealed || fatal) throw new ManagedFailure('ApplicationClosed', 'The Application is closed.', fatal);
      context.abortSignal?.throwIfAborted();
      return operation();
    });
    admission = raw.catch(() => {});
    return trackJob(raw, admissions);
  }
  function pin(id: ConversationId) { pins.set(id, (pins.get(id) ?? 0) + 1); }
  function unpin(id: ConversationId) {
    const count = pins.get(id)! - 1;
    if (count) pins.set(id, count); else pins.delete(id);
  }
  function notifyFatal(error: unknown, state: MutationState = { mutation: 'none' }) {
    if (fatal) return;
    const problem = new ManagedFailure('HostFailed', 'Application ownership failed. Stop and reopen the saved store.', error, state);
    fatal = problem;
    fatalNotification.resolve(problem);
    for (const client of attachments) void client.end('failed', error);
  }
  function report(id: ConversationId, value: NonNullable<View['problem']>) {
    problems.set(id, { conversationId: id, ...value });
    for (const client of attachments) if (client.id === id) client.report(value);
  }
  for (const task of initialInspection.tasks) {
    if (task.state.kind === 'blocked') report(task.record.conversationId, { code: 'BlockedWork', message: 'Saved work cannot run with the installed registry.' });
  }
  const progress = withCancel(cleanup);
  let sealed = false;
  let started = false;
  let closing: Promise<void> | undefined;
  let fatal: unknown;

  // Reports alone are not fatal. The native Session/watch termination is authoritative.
  void harness.closed.then(end => {
    if (end.reason === 'failed') {
      notifyFatal(end.error, mutationInFlight);
    }
  });

  async function reconcileStartupRound(run: StartupRun, context: Context) {
    const round = run.round;
    if (run.confirmed || !round?.unresolved.size) return;
    // Share decisions on the Session line without putting optional evidence through its storage guard.
    await harness.commit(async () => {
      if (run.confirmed) return;
      for (const id of round.unresolved) {
        const writer = await optionalEvidence(() => storage.task(id, context));
        if (writer && !writer.state.outcome) continue;
        const resultId = writer && interruptedResultId(writer);
        if (writer && resultId !== undefined && resultId > run.pausedTail && writer.owner === round.generation &&
            object(writer.input) && writer.input.assistant === round.assistant) {
          const result = (await optionalEvidence(() => storage.entry(resultId, context)))?.entry;
          if (result && await optionalEvidence(() => matchesInterruption(storage, run, writer, result, context))) {
            confirm(run);
            break;
          }
        }
        round.unresolved.delete(id);
      }
    }, context).catch(() => {});
  }

  function startProgress() {
    harness.resume();
    for (const record of initialInspection.submissions) {
      const recovery = (async () => {
        const candidate = startupRuns.get(record.conversationId);
        const run = candidate?.inputs.has(record.id) ? candidate : undefined;
        const startupInput = run?.firstInput;
        try {
          let receipt: SettledSubmissionRecord;
          try {
            const submission = await harness.submission(record.id, progress.context);
            if (!submission) throw failure('RecoveryFailed', 'The saved input receipt is missing.');
            receipt = await submission.wait(progress.context);
          } finally {
            if (run) await reconcileStartupRound(run, progress.context);
          }
          if (receipt.status === 'done') {
            if (receipt.type === 'input') answerOf(await harness.commit(tx => tx.entry(receipt.answer!), progress.context));
            problems.delete(record.conversationId);
          } else {
            report(record.conversationId, { code: 'Unanswered', message: `Recovered input ${receipt.id} ended without an answer (${receipt.reason}).`, startupInput });
          }
        } catch (error) {
          if (!sealed) {
            report(record.conversationId, {
              code: errorCode(error) === 'ReconciliationFailed' ? 'ReconciliationFailed' : 'RecoveryFailed',
              message: 'Saved work could not be reconciled. No input was resubmitted.', startupInput,
            });
          }
        }
      })();
      recovering.add(recovery);
      void recovery.finally(() => recovering.delete(recovery));
    }
  }

  function requireSource(source: InternalClient) {
    if (source.phase !== 'active' || source.scope.abortSignal?.aborted) throw new ManagedFailure('ClientClosed', 'The Client is closed.');
  }
  function deleteRefusal(source: InternalClient, id: ConversationId, startupId: number, inspection?: HarnessInspection): DeleteRefusal | null {
    if (id === source.id) return 'current';
    if (id === startupId) return 'startup_selected';
    if ([...attachments].some(client => client.id === id && client.phase !== 'staging')) return 'attached';
    if (pins.has(id)) return 'opening';
    return inspection && (inspection.tasks.length || inspection.submissions.length) ? 'work_pending' : null;
  }
  async function list(source: InternalClient, context: Context): Promise<readonly ConversationSummary[]> {
    try {
      return await awaitWithContext(withAdmission(context, async () => {
        requireSource(source);
        const saved = await metadata(harness, context);
        const rows = await records(harness, context);
        const inspection = await harness.inspect(context);
        const currentProblems = new Map(problems);
        for (const task of inspection.tasks) if (task.state.kind === 'blocked') currentProblems.set(task.record.conversationId, {
          conversationId: task.record.conversationId, code: 'BlockedWork', message: 'Saved work cannot run with the installed registry.',
        });
        return rows.filter(row => !row.owner && !saved.items[String(row.id)]?.deleted).map(row => ({
          id: row.id, title: conversationTitle(saved, row.id), current: row.id === source.id,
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
    if (source.phase !== 'active' || source.scope.abortSignal?.aborted) return Promise.reject(new ManagedFailure('ClientClosed', 'The Client is closed.'));
    const state: MutationState = { mutation: 'none' };
    const operation = withAbortSignal(source.scope.abortSignal!, context);
    const job = trackJob(withAdmission(operation, async () => {
      requireSource(source);
      if (typeof change.title !== 'string' || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(change.title)) {
        throw new ManagedFailure('InvalidInput', 'Use a nonempty single-line title without control characters.');
      }
      const title = change.kind === 'rename' ? change.title.trim() : change.title;
      if (!safeText(title)) throw new ManagedFailure('InvalidInput', 'Use a nonempty single-line title.');
      const saved = await metadata(harness, operation);
      const row = member(await records(harness, operation), saved, change.id);
      const previous = conversationTitle(saved, row.id);
      if (change.kind === 'delete') {
        if (previous !== title) throw new ManagedFailure('TitleChanged', 'The Conversation title changed. List it and confirm again.');
        const early = deleteRefusal(source, row.id, saved.selectedId);
        const codes = { current: 'CurrentConversation', startup_selected: 'StartupSelected', attached: 'ConversationAttached',
          opening: 'ConversationOpening', work_pending: 'WorkPending' } satisfies Record<DeleteRefusal, ManagementErrorCode>;
        if (early) throw new ManagedFailure(codes[early], 'The Conversation cannot be logically deleted while it is current, selected, attached, or opening.');
        // Fixed built-ins/CodingTools, one healthy owner, no escaped native handles or registry mutation.
        // Arbitrary custom post-terminal work invalidates this predicate; this is not universal native quiescence.
        const inspection = await harness.inspect(operation);
        if (inspection.tasks.length || inspection.submissions.length) {
          throw new ManagedFailure('WorkPending', 'Saved work is unfinished in this store. No Conversation was logically deleted.');
        }
      }
      requireSource(source);
      operation.abortSignal?.throwIfAborted();
      if (change.kind === 'delete' || previous !== title) {
        state.mutation = 'uncertain'; mutationInFlight = state;
        try {
          await harness.commit(async tx => {
            const doc = await tx.doc(ConversationMetadataDoc);
            const key = String(row.id);
            doc.items[key] ??= { title: previous, deleted: false };
            if (change.kind === 'delete') doc.items[key].deleted = true;
            else doc.items[key].title = title;
          }, withoutAbortSignal(operation));
          state.mutation = 'committed';
        } catch (cause) {
          notifyFatal(cause, state);
          throw new ManagedFailure('HostFailed', 'Conversation metadata settlement is uncertain. Stop and reopen the saved store.', cause, state);
        } finally { mutationInFlight = undefined; }
      }
      if (change.kind === 'rename') {
        for (const client of attachments) if (client.id === row.id) client.retitle(title);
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
    let selected = false;
    const job = trackJob((async () => {
      try {
        if (typeof observe !== 'function') throw new ManagedFailure('InvalidInput', 'An observer function is required.');
        target = await withAdmission(operation.context, async () => {
          requireSource(source);
          const saved = await metadata(harness, operation.context);
          if (id !== undefined) {
            const row = member(await records(harness, operation.context), saved, id);
            pin(row.id); return row.id;
          }
          if (title !== undefined && (typeof title !== 'string' || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(title))) {
            throw new ManagedFailure('InvalidInput', 'Use a single-line title without control characters.');
          }
          const name = title?.trim() || 'Untitled';
          if (!safeText(name)) throw new ManagedFailure('InvalidInput', 'Use a single-line title without control characters.');
          operation.context.abortSignal?.throwIfAborted();
          state.mutation = 'uncertain';
          mutationInFlight = state;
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
          state.mutation = 'committed'; state.createdId = created.id;
          pin(created.id); return created.id;
        });
        candidate = await prepareClient(target, observe, source.borrowedLifetimeContext, operation.context);
        await withAdmission(operation.context, async () => {
          requireSource(source);
          if (candidate!.phase !== 'staging' || candidate!.scope.abortSignal?.aborted || !pins.has(target!)) {
            throw new ManagedFailure('ClientClosed', 'The candidate Client closed before selection.');
          }
          const saved = await metadata(harness, operation.context);
          member(await records(harness, operation.context), saved, target!);
          candidate!.retitle(conversationTitle(saved, target!));
          operation.context.abortSignal?.throwIfAborted();
          if (saved.selectedId !== target) {
            state.mutation = 'uncertain'; state.selection = { state: 'uncertain', conversationId: target! };
            mutationInFlight = state;
            try {
              await harness.commit(async tx => { const doc = await tx.doc(ConversationMetadataDoc); doc.selectedId = target!; }, withoutAbortSignal(operation.context));
            } catch (cause) {
              notifyFatal(cause, state);
              throw new ManagedFailure('SelectionUncertain', 'Startup selection settlement is uncertain. Stop and reopen the saved store.', cause, state);
            }
          }
          mutationInFlight = undefined;
          defaultConversationId = target!;
          state.mutation = 'committed'; state.selection = { state: 'committed', conversationId: target! };
          selected = true;
          source.seal();
        });
        // The lane owns only admission. Joining source waits here cannot block other Clients.
        try { await source.end('detached'); }
        catch (cause) { notifyFatal(cause, state); throw new ManagedFailure('HostFailed', 'Selection committed, but the previous Client could not close.', cause, state); }
        if (sealed || candidate.scope.abortSignal?.aborted) throw new ManagedFailure('Cancelled', 'Selection committed, but the replacement lifetime ended.', undefined, state);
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
        if (source.phase !== 'active' && !context.abortSignal?.aborted && !selected && !sealed && !fatal) {
          throw new ManagedFailure('ClientClosed', 'The source Client is closed.', cause, state);
        }
        if (operation.context.abortSignal?.aborted || sealed) throw new ManagedFailure('Cancelled', 'Conversation opening was cancelled.', cause, state);
        if (selected && !observerFailed) notifyFatal(cause, state);
        if (errorCode(cause) === 'ENOENT' || errorCode(cause) === 'ENOTDIR') {
          throw new ManagedFailure('WorkingDirectoryUnavailable', 'The saved working directory is unavailable.', cause, state);
        }
        throw new ManagedFailure('HostFailed', selected ? 'Selection committed, but handover failed.' : 'The Conversation could not be opened.', cause, state);
      } finally {
        if (target !== undefined) unpin(target);
        operation.cancel();
      }
    })());
    return awaitWithContext(job, context).catch(cause => {
      if (context.abortSignal?.aborted) throw new ManagedFailure('Cancelled', 'Conversation opening wait was cancelled.', cause, state);
      throw cause;
    });
  }

  async function prepareClient(id: ConversationId, observe: (view: View) => void, borrowed: Context, operationContext: Context): Promise<InternalClient> {
    if (sealed || fatal) throw failure('ApplicationClosed', 'The Application is closed.', fatal);
    if (typeof observe !== 'function') throw new TypeError('An observer function is required.');
    const child = withCancel(borrowed);
    const waits = new Set<ReturnType<typeof withCancel>>();
    const work = new Set<Promise<unknown>>();
    const closed = Promise.withResolvers<ClientEnd>();
    let active = true;
    let visible = false;
    const stage = withCancel(operationContext.abortSignal ? withAbortSignal(operationContext.abortSignal, child.context) : child.context);
    let watch: ConversationWatch | undefined;
    let lane: Promise<unknown> = Promise.resolve();
    let ending: Promise<void> | undefined;
    let revision = 0;
    let current: ConversationView | undefined;
    type WaitCandidate = { firstInput: SubmissionId; ids: readonly TaskId[] };
    let stagedCompactions: WaitCandidate | undefined;
    let currentThrough = 0;
    let codemodeFloor = 0;
    let codemodeHead: EntryId | undefined;
    let codemodeParent: EntryRecord | undefined;
    const reconciledScripts = new Map<string, EntryId>();
    let completed: Answer | undefined;
    let startupFloor = 0;
    let problem: View['problem'] = problems.get(id);
    let conversation: Conversation | undefined;
    let titleForClient = 'Untitled';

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
      internal.phase = 'ended';
      child.context.abortSignal!.removeEventListener('abort', onAbort);
      child.cancel();
      for (const wait of waits) wait.cancel();
      const stopped = Promise.resolve().then(() => watch?.stop());
      ending = (async () => {
        const errors: unknown[] = [];
        try { await stopped; } catch (error) { errors.push(error); }
        await Promise.allSettled([...work]);
        await lane;
        current = undefined;
        codemodeParent = undefined;
        reconciledScripts.clear();
        completed = undefined;
        watch = undefined;
        conversation = undefined;
        attachments.delete(internal);
        closed.resolve({ reason, ...(error === undefined ? {} : { error }) });
        if (errors.length) throw combined(errors, 'Client cleanup failed.');
      })();
      void ending.catch(() => {});
      return ending;
    }
    const internal: InternalClient = {
      id, borrowedLifetimeContext: borrowed, scope: child.context, phase: 'staging',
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
        await enqueue(async () => {
          if (internal.phase !== 'staging' || sealed) throw new ManagedFailure('ClientClosed', 'The candidate Client is closed.');
          const waitCandidate = stagedCompactions;
          stagedCompactions = undefined;
          visible = true; internal.phase = 'active';
          await deliver(true, [], waitCandidate);
        });
        if (!active) throw new ManagedFailure('ClientClosed', 'The candidate Client ended before activation.');
        if (!started) { started = true; startProgress(); }
      },
      seal() { active = false; visible = false; internal.phase = 'sealed'; },
      retitle(title) { titleForClient = title; },
      end, report(value) {
        void enqueue(() => { problem = value; return deliver(); }).catch(error => { void end('failed', error); });
      },
    };
    attachments.add(internal);
    function onAbort() { void end('detached'); }
    child.context.abortSignal!.addEventListener('abort', onAbort, { once: true });
    function onStageAbort() { void end('detached'); }
    stage.context.abortSignal!.addEventListener('abort', onStageAbort, { once: true });

    let location: ChatLocation | undefined;
    async function deliver(initial = false, savedScripts: readonly CodemodeActivity[] = [], waitCandidate?: WaitCandidate) {
      if (!active || !visible) return;
      // These built-in document kinds are validated and owned by the native Harness.
      const live = current?.docs['pi.live'] as LiveState | undefined;
      const taskId = live?.run?.taskId;
      const assistant = live?.tools ? current!.entries.findLast(entry => AssistantEntry.is(entry) && entry.byTaskId === taskId) : undefined;
      const message = live?.generation ? live.generation.message : assistant?.model?.find(message => message.role === 'assistant');
      let codemode: ReturnType<typeof codemodeOf> | undefined;
      if (codemodeInstalled()) {
        let entries = current?.entries ?? [];
        const marker = entries[0];
        if (marker?.head !== undefined) {
          // Durable puts the new marker first, but its target, not its own ID, is the start of the retained suffix.
          const cut = marker.head;
          if (marker.id !== codemodeHead && cut > codemodeFloor + 1) {
            const from = (codemodeFloor + 1) as EntryId, to = (cut - 1) as EntryId;
            const missed = await harness.commit(tx => scanEntryRange(tx, id, from, to), child.context);
            if (!active || !visible) return;
            entries = [...missed, ...entries];
          }
          // The last assistant can precede the floor while its result arrives after the cut.
          if (codemodeParent && codemodeParent.id < cut) entries = [codemodeParent, ...entries];
        }
        codemodeHead = marker?.head === undefined ? undefined : marker.id;
        codemodeParent = entries.findLast(AssistantEntry.is);
        const parent = assistant ?? (live?.tools && codemodeParent?.byTaskId === taskId ? codemodeParent : undefined);
        codemode = codemodeOf(entries, live, parent, codemodeFloor, currentThrough);
      }
      codemodeFloor = Math.max(codemodeFloor, currentThrough);
      const scripts = savedScripts.filter(({ key }) => !reconciledScripts.has(key));
      for (const { key, result } of scripts) if (result) reconciledScripts.set(key, result.entryId);
      for (const script of codemode?.scripts ?? []) if (!reconciledScripts.has(script.key)) scripts.push(script);
      // Once the ordered watch reaches a result and leaves its live round, that identity cannot recur.
      for (const [key, entryId] of reconciledScripts) {
        if (entryId <= codemodeFloor && !codemode?.liveKeys.has(key)) reconciledScripts.delete(key);
      }
      const response = taskId && (!completed || taskId > completed.taskId) ? {
        taskId,
        thinking: (message?.content ?? [])
          .filter((part): part is Extract<typeof part, {type: 'thinking'}> => part.type === 'thinking' && !part.redacted && typeof part.thinking === 'string')
          .map(part => part.thinking).join(''),
        text: assistantText(message?.content ?? []),
        tools: [...(live?.tools ?? []), ...(live?.nestedTools ?? [])].filter(slot => !codemode?.categorized.has(slot)).map(slot => ({
          key: `${slot.taskId ?? taskId}:${slot.callId}`, name: slot.name,
          state: slot.status, output: slot.output ?? '',
        })),
      } : undefined;
      let blockingCompactions: readonly TaskId[] | undefined;
      if (waitCandidate?.ids.length) {
        // Settlement can overtake a watch frame even after its placed receipt was read.
        const latest = await harness.snapshot(LiveDoc, id, child.context).catch(() => undefined);
        if (!active || !visible) return;
        if (latest?.run?.inputs[0] === waitCandidate.firstInput) {
          blockingCompactions = waitCandidate.ids.filter(taskId => latest.compactions?.some(wait => wait.blocking && wait.taskId === taskId));
        }
      }
      const recovery = startupRuns.get(id);
      const view = {
        conversation: { id, title: titleForClient },
        ...(location ? { location } : {}),
        initial, revision: ++revision,
        pending: !!live?.run || !!(current?.docs['pi.inbox'] as InboxState | undefined)?.items?.length,
        ...(response ? { response } : {}), ...(completed ? { completed } : {}),
        ...(scripts.length ? { codemode: scripts } : {}),
        ...(recovery?.confirmed ? { recoveredInterruption: recovery.firstInput } : {}),
        ...(blockingCompactions?.length ? { blockingCompactions } : {}),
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
      const live = frame.docs['pi.live'] as LiveState | undefined;
      const pending = !!live?.run || !!(frame.docs['pi.inbox'] as InboxState | undefined)?.items?.length;
      const waitIds = live?.run && live.compactions?.filter(wait => wait.blocking).map(wait => wait.taskId);
      const firstInput = waitIds?.length ? live?.run?.inputs[0] : undefined;
      // A handoff can remove the answer from active context. The frame's history cutoff still excludes future answers.
      const through = currentThrough = frame.entries.reduce((last, entry) => Math.max(last, entry.id), 0);
      if (initial) {
        codemodeFloor = through; // Old results stay hidden unless their round is still live.
        if (codemodeInstalled()) codemodeParent = frame.entries.findLast(AssistantEntry.is);
      }
      let cursor: Cursor | undefined;
      let candidate: Extract<SubmissionRecord, {type: 'input'; status: 'done'}> | undefined;
      let latestInput: Extract<SubmissionRecord, {type: 'input'}> | undefined;
      let stillPlaced = false, startupSettled = false;
      const startup = startupRuns.get(id);
      do {
        const page = await storage.scanSubmissions({ conversationId: id }, 256, cursor, child.context);
        for (const receipt of page.items) {
          if (receipt.type !== 'input') continue;
          if (receipt.id === firstInput && receipt.status === 'placed') stillPlaced = true;
          if (startup?.inputs.has(receipt.id) && (receipt.status === 'done' || receipt.status === 'unanswered')) startupSettled = true;
          if (!latestInput || receipt.id > latestInput.id) latestInput = receipt;
          if (receipt.status === 'done' &&
              receipt.answer <= through &&
              (!candidate || receipt.answer > candidate.answer)) candidate = receipt;
        }
        cursor = page.next;
      } while (cursor);
      if (started && startup?.round && !startup.confirmed) {
        const { generation, unresolved } = startup.round;
        if (startupSettled || live?.run?.taskId !== generation || !live.tools ||
            live.tools.some(slot => slot.entry !== undefined && slot.taskId !== undefined && unresolved.has(slot.taskId))) {
          await reconcileStartupRound(startup, child.context);
        }
      }
      if (initial && pending) startupFloor = candidate?.answer ?? 0;
      if (latestInput?.status === 'unanswered' && !pending) {
        problem = { code: 'Unanswered', message: `Input ${latestInput.id} ended without an answer (${latestInput.reason}).`,
          startupInput: startup?.inputs.has(latestInput.id) ? startup.firstInput : undefined };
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
      const waitCandidate = stillPlaced && firstInput !== undefined && waitIds?.length ? { firstInput, ids: waitIds } : undefined;
      if (visible) await deliver(initial, [], waitCandidate);
      else if (internal.phase === 'staging') stagedCompactions = waitCandidate;
    }

    async function submit(input: Input, waitContext: Context): Promise<Result> {
      if (!active || internal.phase !== 'active' || sealed || fatal) throw failure('AttachmentClosed', 'The attachment is closed.', fatal);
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
          const native = conversation!;
          const raw = withAdmission(wait.context, async () => {
            requireSource(internal);
            const saved = await metadata(harness, withoutAbortSignal(wait.context));
            member(await records(harness, withoutAbortSignal(wait.context)), saved, id);
            requireSource(internal);
            return native.submit({
              type: 'input', content: input.text, requestId: input.requestId,
              whenBusy: input.whenBusy ?? 'followUp',
            }, withoutAbortSignal(wait.context));
          });
          submission = await awaitWithContext(raw, wait.context);
        } catch (cause) {
          if (cause instanceof ConversationBusy) throw cause;
          throw failure('AdmissionUncertain', 'Input admission is uncertain. Do not resubmit automatically.', cause,
            { requestId: input.requestId });
        }
        let receipt: SettledSubmissionRecord | undefined;
        try {
          const settled = receipt = await submission.wait(wait.context);
          const result = await enqueue(async () => {
            const { answer, scripts } = settled.status === 'done' ? await harness.commit(async tx => {
              const answer = answerOf(await tx.entry(settled.answer!));
              const after = Math.max(settled.entry, codemodeFloor);
              if (settled.type !== 'input' || after >= answer.entryId || !codemodeInstalled()) return { answer };
              const entries = await scanEntryRange(tx, id, settled.entry, answer.entryId);
              return { answer, scripts: codemodeOf(entries, undefined, undefined, after, answer.entryId).scripts };
            }, wait.context) : {};
            if (answer && (!completed || answer.entryId > completed.entryId)) completed = answer;
            if (!answer) problem = { code: 'Unanswered', message: `Input ${settled.id} ended without an answer (${'reason' in settled ? settled.reason : undefined}).` };
            await deliver(false, scripts);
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
      stage.context.abortSignal!.throwIfAborted();
      const checked = await validateConversation(harness, id, models, registry, stage.context, installed);
      conversation = checked.conversation;
      if (installed) location = checked.location;
      titleForClient = conversationTitle(await metadata(harness, stage.context), id);
      const acquired = await conversation.watch(child.context);
      if (!active) { await acquired.stop(); throw new ManagedFailure('ClientClosed', 'The candidate closed during acquisition.'); }
      watch = acquired;
      const first = watch.value;
      await enqueue(() => project(first, true));
      stage.context.abortSignal!.throwIfAborted();
      if (!active || sealed) throw failure('AttachmentClosed', 'The attachment closed while opening.');
      watch.start(frame => enqueue(() => project(frame, false)).catch(error => { void end('failed', error); }));
      void watch.closed.then(outcome => {
        if (!active) return;
        void end(outcome.reason === 'session_closed' ? 'host_closed' : 'failed', 'error' in outcome ? outcome.error : undefined);
      });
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
    get defaultConversationId() { return defaultConversationId; },
    failure: fatalNotification.promise,
    attach(id, observe, context) {
      return trackJob((async () => {
        let candidate: InternalClient | undefined;
        const target = await withAdmission(context, async () => {
          const row = member(await records(harness, context), await metadata(harness, context), id);
          pin(row.id); return row.id;
        });
        try {
          candidate = await prepareClient(target, observe, context, context);
          await candidate.activate();
          return candidate.client;
        } catch (error) { if (candidate) await candidate.end('failed', error); throw error; }
        finally { unpin(target); }
      })());
    },
    close(_context) {
      if (closing) return closing;
      sealed = true;
      progress.cancel();
      const ends = [...attachments].map(client => client.end('host_closed'));
      // Begin native shutdown before joining any work that can need it to finish.
      const nativeClose = harness.close(cleanup);
      void nativeClose.catch(() => {});
      closing = (async () => {
        const errors: unknown[] = [];
        const joined = await Promise.allSettled(ends);
        for (const end of joined) if (end.status === 'rejected') errors.push(end.reason);
        await Promise.allSettled([...opening, ...admissions, ...recovering]);
        try { await nativeClose; } catch (error) { errors.push(error); }
        for (const env of environments.values()) {
          try { await env.cleanup(cleanup); } catch (error) { errors.push(error); }
        }
        environments.clear();
        startupRuns.clear();
        if (errors.length) throw combined(errors, 'Application cleanup failed.');
      })();
      return closing;
    },
  };
}
