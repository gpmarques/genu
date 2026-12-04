import { emitKeypressEvents, type Key } from 'node:readline';
import { PassThrough } from 'node:stream';
import { literalMatch, matchLine, singleLine } from './conversations.ts';
import type { WorkspaceHistory } from './history.ts';

declare const Bun: { stringWidth(text: string): number };
export type ResumeChoice = { folder: string; id: number };
type Scope = 'local' | 'all';
type Row = ResumeChoice & WorkspaceHistory['rows'][number];
const clear = '\x1b[H\x1b[2J';
const graphemes = new Intl.Segmenter();

function fit(text: string, width: number, tail = false) {
  if (width <= 0) return '';
  if (Bun.stringWidth(text) <= width) return text;
  const points = Array.from(graphemes.segment(text), ({ segment }) => segment);
  if (tail) points.reverse();
  let size = 1, end = 0;
  for (; end < points.length; end++) {
    size += Bun.stringWidth(points[end]);
    if (size > width) break;
  }
  const kept = points.slice(0, end);
  return tail ? `…${kept.reverse().join('')}` : `${kept.join('')}…`;
}

function fitMatch(match: NonNullable<Row['match']>, width: number) {
  const line = ` ${matchLine(match)}`;
  if (Bun.stringWidth(line) <= width) return line;
  const label = ` ${matchLine({ kind: match.kind, excerpt: '' })}`;
  const room = width - Bun.stringWidth(label);
  const { excerpt, hit: [start, end] } = match;
  const marked = excerpt.slice(start, end);
  const context = room - Bun.stringWidth(marked);
  if (context < 0) return label + fit(marked, room);
  const after = fit(excerpt.slice(end), context);
  const before = fit(excerpt.slice(0, start), context - Bun.stringWidth(after), true);
  return label + before + marked + after;
}

export async function pickChat(load: (scope: Scope) => readonly WorkspaceHistory[],
  { stdin, stdout }: Pick<typeof process, 'stdin' | 'stdout'>, seed?: string): Promise<ResumeChoice | undefined> {
  const rows = (scope: Scope): Row[] => load(scope).flatMap(({ folder, rows }) => rows.map(row => ({ folder, ...row })));
  const local = rows('local');
  let all: Row[] | undefined;
  let scope: Scope = 'local';
  let visible = local, index = 0, filter = '';
  const decoded = new PassThrough(); // Keep readline's key decoder off the stream that the chat will borrow.
  emitKeypressEvents(decoded);
  const outcome = Promise.withResolvers<ResumeChoice | undefined>();
  let done = false, drew = false;
  const priorRaw = Boolean(stdin.isRaw), priorFlowing = stdin.readableFlowing === true;

  function show() {
    const width = Math.max(1, (stdout.columns || 80) - 1);
    const hints = 'Tab: scope | Up/Down: move | Enter: open | Esc/Ctrl+C: cancel';
    const compact = Bun.stringWidth(hints) > width;
    const label = compact ? 'Find: ' : 'Filter: ';
    const header = [compact ? `Scope: ${scope}` : scope === 'all' ? 'All workspaces' : 'Current workspace',
      ...(compact ? ['Tab: scope ↑↓: move', 'Enter: open Esc: cancel'] : [hints]),
      ...(seed === undefined ? [] : [`Search: ${singleLine(seed, 240)}`]),
      label + fit(singleLine(filter), width - label.length, true)];
    // Reserve space for the selected row (and its excerpt) and the cursor.
    const limit = Math.max(1, Math.min(8, (stdout.rows || 24) - header.length - 1));
    const cost = (row: Row) => row.match && limit > 1 ? 2 : 1;
    let start = index, end = index + 1;
    const empty = 'No matching chats. Change the filter, press Tab to switch scope, or press Esc to cancel.';
    let body = [Bun.stringWidth(empty) > width ? 'No matching chats.' : empty];
    if (visible.length) {
      let space = limit - cost(visible[index]);
      while (start > 0 && cost(visible[start - 1]) <= space) space -= cost(visible[--start]);
      while (end < visible.length && cost(visible[end]) <= space) space -= cost(visible[end++]);
      body = visible.slice(start, end).flatMap(({ folder, title, match }, offset) => {
        const label = fit(singleLine(title, 240), Math.floor(width / 2));
        const row = `${start + offset === index ? '›' : ' '} ${label}  ${fit(singleLine(folder), width - Bun.stringWidth(label) - 4, true)}`;
        return match && limit > 1 ? [row, fitMatch(match, width)] : [row];
      });
    }
    drew = true;
    stdout.write(clear + [...header, ...body].map(line => fit(line, width)).join('\n') + '\n');
  }

  function refilter() {
    const previous = visible[index];
    const source = scope === 'local' ? local : (all ?? []);
    const match = literalMatch(filter);
    visible = source.filter(row => match.test(row.title) || match.test(row.folder));
    index = Math.max(0, visible.findIndex(row => row.folder === previous?.folder && row.id === previous.id));
  }

  function finish(choice?: ResumeChoice) {
    if (!done) { done = true; outcome.resolve(choice); }
  }
  function cancel() { finish(); }
  function fail(error: unknown) {
    if (!done) { done = true; outcome.reject(error); }
  }
  function decode(chunk: Buffer | string) { decoded.write(chunk); }
  function keypress(text: string | undefined, key: Key) {
    if (done) return;
    try {
      if (key.name === 'escape' || (key.ctrl && (key.name === 'c' || key.name === 'd'))) return cancel();
      if (key.name === 'return' || key.name === 'enter') {
        const row = visible[index];
        if (row) finish({ folder: row.folder, id: row.id });
        return;
      }
      if (key.name === 'up') index = Math.max(0, index - 1);
      else if (key.name === 'down') index = Math.max(0, Math.min(visible.length - 1, index + 1));
      else {
        if (key.name === 'tab') {
          scope = scope === 'local' ? 'all' : 'local';
          if (scope === 'all') all ??= rows('all');
        } else if (key.name === 'backspace') filter = Array.from(filter).slice(0, -1).join('');
        else if (text && !key.ctrl && !key.meta && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(text) && filter.length < 240) filter += text;
        else return;
        refilter();
      }
      show();
    } catch (error) { fail(error); }
  }

  try {
    decoded.on('keypress', keypress);
    stdin.on('end', cancel).on('close', cancel).on('error', fail);
    stdout.on('error', fail);
    process.on('SIGINT', cancel).on('SIGTERM', cancel).on('SIGHUP', cancel);
    stdin.setRawMode(true);
    show();
    stdin.on('data', decode);
    stdin.resume();
    return await outcome.promise;
  } finally {
    stdin.off('data', decode).off('end', cancel).off('close', cancel).off('error', fail);
    if (!priorFlowing) stdin.pause();
    stdout.off('error', fail);
    process.off('SIGINT', cancel).off('SIGTERM', cancel).off('SIGHUP', cancel);
    decoded.off('keypress', keypress).destroy();
    if (Boolean(stdin.isRaw) !== priorRaw) stdin.setRawMode(priorRaw);
    if (drew) stdout.write(clear);
  }
}
