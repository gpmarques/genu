import { Database } from 'bun:sqlite';
import { isAbsolute, resolve } from 'node:path';
import { apply, type Op } from '@earendil-works/chord/delta';
import { CONVERSATION_METADATA_KIND, assistantText, conversationTitle, isConversationMetadata, literalMatch, object,
  singleLine, validId, type SavedMatch } from './conversations.ts';
import { workspaceKey, type StoreRef } from './workspaces.ts';

type LocatedMatch = SavedMatch & { hit: [start: number, end: number] };
export type WorkspaceHistory = { folder: string; rows: { id: number; title: string; match?: LocatedMatch }[] };
class UnsupportedHistory extends Error {}

export function historyDiagnostic(error: unknown) {
  const errno = object(error) && typeof error.errno === 'number' ? error.errno & 0xff : undefined;
  if (error instanceof UnsupportedHistory || errno === 11 || errno === 26) { // SQLITE_CORRUPT or SQLITE_NOTADB
    return 'Genu does not recognize a chat store layout or saved record. Use the Genu version that saved it. No chats were changed.';
  }
  if (errno === 5 || errno === 6) return 'Genu could not read saved chats right now. Try again.'; // SQLITE_BUSY or SQLITE_LOCKED
  return 'Genu could not read saved chats. Make sure that the store is accessible, then try again.';
}

// pi-durable 1.2.0 SQLite layout. Only check the tables and columns this reader uses.
type Column = readonly [name: string, type: 'INTEGER' | 'TEXT', pk?: number, notnull?: number];
const layout: Record<string, readonly Column[]> = {
  durable_schema: [['singleton', 'INTEGER', 1], ['version', 'INTEGER']],
  conversations: [['id', 'INTEGER', 1], ['owner_conversation_id', 'INTEGER'], ['owner_task_id', 'INTEGER'], ['record', 'TEXT']],
  documents: [['id', 'INTEGER', 1], ['kind', 'TEXT'], ['scope_kind', 'TEXT'], ['owner_id', 'INTEGER'],
    ['family', 'INTEGER'], ['key_value', 'TEXT'], ['retired_at', 'INTEGER'], ['record', 'TEXT']],
  document_revisions: [['document_id', 'INTEGER', 1], ['seq', 'INTEGER', 2], ['kind', 'TEXT'],
    ['version', 'INTEGER'], ['content', 'TEXT']],
};
const searchLayout: Record<string, readonly Column[]> = {
  submissions: [['id', 'INTEGER', 1, 0], ['conversation_id', 'INTEGER', 0, 1], ['request_id', 'TEXT', 0, 0],
    ['status', 'TEXT', 0, 1], ['record', 'TEXT', 0, 1]],
  entries: [['id', 'INTEGER', 1, 0], ['conversation_id', 'INTEGER', 0, 1], ['head', 'INTEGER', 0, 0],
    ['commit_seq', 'INTEGER', 0, 1], ['record', 'TEXT', 0, 1]],
};

function checkLayout(db: Database, search: boolean) {
  const tables = db.query<{ name: string; type: string; strict: number }>(
    "SELECT name, type, strict FROM pragma_table_list WHERE schema = 'main'").all();
  const columns = db.query<{ name: string; type: string; pk: number; hidden: number; notnull: number }>(
    `SELECT name, type, pk, hidden, "notnull" FROM pragma_table_xinfo(?, 'main')`);
  for (const [name, expected] of Object.entries(search ? { ...layout, ...searchLayout } : layout)) {
    if (!tables.some(table => table.name === name && table.type === 'table' && table.strict === 1)) throw new UnsupportedHistory();
    const actual = columns.all(name);
    if (!expected.every(([key, type, pk = 0, notnull]) => actual.some(column => column.name === key && column.type === type &&
        column.pk === pk && column.hidden === 0 && (notnull === undefined || column.notnull === notnull)))) throw new UnsupportedHistory();
  }
  const versions = db.query<{ singleton: number; version: number }>('SELECT singleton, version FROM main.durable_schema').all();
  if (versions.length !== 1 || versions[0].singleton !== 1 || versions[0].version !== 1) throw new UnsupportedHistory();
}

function parse(text: string): unknown {
  try { return JSON.parse(text); }
  catch (cause) { throw new UnsupportedHistory(undefined, { cause }); }
}

function readDocument(db: Database, kind: string, scope: 'session' | 'conversation', ownerId: number): unknown {
  const documents = db.query<{ id: number; record: string }>(`SELECT id, record FROM main.documents
    WHERE kind = ? AND scope_kind = ? AND owner_id = ? AND family = 0 AND key_value = ? AND retired_at IS NULL LIMIT 2`)
    .all(JSON.stringify(kind), scope, ownerId, JSON.stringify(''));
  if (documents.length === 0) return undefined;
  const { id, record } = documents[0];
  if (documents.length !== 1 || !validId(id)) throw new UnsupportedHistory();
  const saved = parse(record);
  if (!object(saved) || saved.id !== id || saved.kind !== kind || Object.hasOwn(saved, 'key') ||
      Object.hasOwn(saved, 'retiredAt') || !object(saved.scope) || saved.scope.kind !== scope ||
      (scope === 'conversation' && saved.scope.conversationId !== ownerId)) throw new UnsupportedHistory();
  type Revision = { seq: number; kind: string; version: number; content: string };
  const base = db.query<Revision>(`SELECT seq, kind, version, content FROM main.document_revisions
    WHERE document_id = ? AND kind = 'base' ORDER BY seq DESC LIMIT 1`).get(id);
  if (!base || base.version !== 1 || !validId(base.seq)) throw new UnsupportedHistory();
  let value = parse(base.content);
  const tail = db.query<Revision>(`SELECT seq, kind, version, content FROM main.document_revisions
    WHERE document_id = ? AND seq > ? ORDER BY seq`).all(id, base.seq);
  for (const revision of tail) {
    if (revision.kind !== 'delta' || revision.version !== 1 || !validId(revision.seq)) throw new UnsupportedHistory();
    const ops = parse(revision.content);
    if (!Array.isArray(ops)) throw new UnsupportedHistory();
    try { value = apply(value, ops as Op[]); }
    catch (cause) { throw new UnsupportedHistory(undefined, { cause }); }
  }
  return value;
}

function excerpt({ input, index, 0: needle }: RegExpExecArray): Omit<LocatedMatch, 'kind'> {
  const clean = (part: string) => singleLine(part.replace(/[\p{Zs}\t\n\v\f\r]+/gu, ' '));
  let before = clean(input.slice(0, index)).trimStart();
  let marked = clean(needle);
  let after = clean(input.slice(index + needle.length)).trimEnd();
  if (marked.startsWith(' ')) before = before.trimEnd();
  if (marked.endsWith(' ')) after = after.trimStart();
  if (!before) marked = marked.trimStart();
  if (!after) marked = marked.trimEnd();
  const left = Array.from(before), middle = Array.from(marked), right = Array.from(after);
  if (left.length + middle.length + right.length > 160) {
    const hitSize = Math.min(middle.length, 158);
    const room = 158 - hitSize; // Leave room for both cut marks.
    const leftSize = Math.min(left.length, room, Math.max(48, room - right.length));
    const rightSize = room - leftSize;
    before = (left.length > leftSize ? '…' : '') + left.slice(left.length - leftSize).join('');
    marked = middle.slice(0, hitSize).join('');
    after = right.slice(0, rightSize).join('') + (middle.length > hitSize || right.length > rightSize ? '…' : '');
  }
  return { excerpt: before + marked + after, hit: [before.length, before.length + marked.length] };
}

function readMatches(db: Database, pattern: RegExp) {
  const receipts = db.query<{ id: number; request_id: string | null; status: string; record: string }>(
    `SELECT id, request_id, status, record FROM main.submissions WHERE conversation_id = ? ORDER BY id DESC`);
  const entries = db.query<{ head: number | null; commit_seq: number; record: string }>(
    `SELECT head, commit_seq, record FROM main.entries WHERE id = ? AND conversation_id = ?`);

  function entryText(chat: number, id: number, role: 'user' | 'assistant') {
    const row = entries.get(id, chat);
    const entry = row && parse(row.record);
    // Durable mints the task ID before its transaction can mint an entry ID.
    if (!object(entry) || entry.id !== id || entry.conversationId !== chat || typeof entry.kind !== 'string' ||
        row?.head !== null || !validId(row.commit_seq) || entry.head !== undefined || !Array.isArray(entry.model) || entry.model.length !== 1 ||
        (entry.byTaskId !== undefined && (!validId(entry.byTaskId) || entry.byTaskId >= id))) throw new UnsupportedHistory();
    const [model]: unknown[] = entry.model;
    if (!object(model) || model.role !== role || typeof model.timestamp !== 'number' || !Number.isFinite(model.timestamp)) throw new UnsupportedHistory();
    // Durable supports custom input entries, but only pi.user represents Genu's prompt.
    if (role === 'user' && entry.kind !== 'pi.user' && entry.kind && !entry.kind.startsWith('pi.')) return;
    if (entry.kind !== `pi.${role}`) throw new UnsupportedHistory();
    if (role === 'user' && typeof model.content === 'string') return model.content;
    if (role === 'assistant' && (!validId(entry.byTaskId) ||
        (model.stopReason !== 'stop' && model.stopReason !== 'length' && model.stopReason !== 'toolUse'))) throw new UnsupportedHistory();
    if (!Array.isArray(model.content) || !model.content.every((part: unknown) => object(part) &&
        (part.type === 'text' ? typeof part.text === 'string' : role === 'user' ? part.type === 'image' :
          part.type === 'toolCall' || part.type === 'thinking'))) throw new UnsupportedHistory();
    return assistantText(model.content);
  }

  return (chat: number): LocatedMatch | undefined => {
    // A receipt places its own entry; multiple input receipts can share the same final answer.
    const links = new Map<number, 'entry' | 'answer'>();
    let match: LocatedMatch | undefined;
    for (const { id, request_id, status, record } of receipts.iterate(chat)) {
      const receipt = parse(record);
      if (!validId(id) || !object(receipt) || receipt.id !== id || receipt.conversationId !== chat || receipt.status !== status ||
          (receipt.requestId === undefined ? null : typeof receipt.requestId === 'string' ? JSON.stringify(receipt.requestId) : undefined) !== request_id ||
          (receipt.type !== 'input' && receipt.type !== 'write')) throw new UnsupportedHistory();
      const { entry, answer } = receipt;
      if (status === 'unanswered' ? typeof receipt.reason !== 'string' || (entry !== undefined && !validId(entry)) :
          receipt.reason !== undefined || receipt.detail !== undefined ||
          (status === 'queued' ? entry !== undefined : (status !== 'placed' && status !== 'done') || !validId(entry))) throw new UnsupportedHistory();
      if (validId(entry)) {
        if (links.has(entry)) throw new UnsupportedHistory();
        links.set(entry, 'entry');
      }
      if (receipt.type === 'write') {
        if (answer !== undefined || status === 'placed' || (status === 'unanswered' && entry !== undefined)) throw new UnsupportedHistory();
        continue;
      }
      if (status === 'done' ? !validId(answer) || !validId(entry) || answer <= entry : answer !== undefined) throw new UnsupportedHistory();
      if (validId(answer)) {
        if (links.get(answer) === 'entry') throw new UnsupportedHistory();
        links.set(answer, 'answer');
      }
      const prompt = validId(entry) ? entryText(chat, entry, 'user') : undefined;
      const reply = validId(answer) ? entryText(chat, answer, 'assistant') : undefined;
      if (match) continue;
      const replyMatch = reply !== undefined ? pattern.exec(reply) : null;
      const promptMatch = !replyMatch && prompt !== undefined ? pattern.exec(prompt) : null;
      if (replyMatch) match = { kind: 'reply', ...excerpt(replyMatch) };
      else if (promptMatch) match = { kind: 'prompt', ...excerpt(promptMatch) };
    }
    return match;
  };
}

export function readHistory({ file, key }: StoreRef, text?: string): WorkspaceHistory | undefined {
  const db = new Database(file, { readwrite: true, create: false });
  try {
    db.exec('PRAGMA query_only = ON; PRAGMA busy_timeout = 100; BEGIN DEFERRED');
    const pattern = text === undefined ? undefined : literalMatch(text);
    checkLayout(db, pattern !== undefined);
    const findMatch = pattern && readMatches(db, pattern);
    const saved = readDocument(db, CONVERSATION_METADATA_KIND, 'session', 0);
    if (saved !== undefined && !isConversationMetadata(saved)) throw new UnsupportedHistory();
    const chats = db.query<{ id: number; record: string }>(`SELECT id, record FROM main.conversations
      WHERE owner_conversation_id IS NULL AND owner_task_id IS NULL ORDER BY id DESC`).all();
    let group: WorkspaceHistory | undefined;
    for (const { id, record } of chats) {
      if (!validId(id)) throw new UnsupportedHistory();
      if (saved?.items[String(id)]?.deleted) continue;
      const chat = parse(record);
      if (!object(chat) || chat.id !== id || Object.hasOwn(chat, 'owner')) throw new UnsupportedHistory();
      const agent = readDocument(db, 'pi.agent', 'conversation', id);
      const cwd = object(agent) ? agent.cwd : undefined;
      if (typeof cwd !== 'string' || cwd.includes('\0') || !isAbsolute(cwd) || resolve(cwd) !== cwd ||
          workspaceKey(cwd) !== key || (group && group.folder !== cwd)) throw new UnsupportedHistory();
      group ??= { folder: cwd, rows: [] };
      const title = conversationTitle(saved, id);
      const match = findMatch?.(id);
      if (!pattern || match || pattern.test(title) || pattern.test(cwd)) group.rows.push({ id, title, match });
    }
    return group?.rows.length ? group : undefined;
  } finally {
    db.close(); // End the snapshot before opening another store or rendering.
  }
}
