export const CONVERSATION_METADATA_KIND = 'genu.conversations';
export const SAVED_CHAT_UNAVAILABLE = 'That saved chat is no longer available. Run genu --resume to choose again.';
export type ConversationMetadata = { selectedId: number; items: Record<string, { title: string; deleted: boolean }> };

export function object(value: unknown): value is Record<string, unknown> { return value !== null && typeof value === 'object' && !Array.isArray(value); }
export function safeText(value: string) { return value.length > 0 && value.trim() === value && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value); }
export function validId(value: unknown): value is number { return typeof value === 'number' && Number.isSafeInteger(value) && value > 0; }
export function isConversationMetadata(value: unknown): value is ConversationMetadata {
  return object(value) && Object.keys(value).length === 2 && validId(value.selectedId) &&
    object(value.items) && Object.entries(value.items).every(([key, item]) => /^[1-9][0-9]*$/.test(key) &&
      validId(Number(key)) && String(Number(key)) === key && object(item) && Object.keys(item).length === 2 &&
      typeof item.title === 'string' && safeText(item.title) && typeof item.deleted === 'boolean');
}
export function conversationTitle(saved: ConversationMetadata | undefined, id: number) {
  return saved?.items[String(id)]?.title ?? 'Untitled';
}

export type SavedMatch = { kind: 'prompt' | 'reply'; excerpt: string };
export function matchLine({ kind, excerpt }: SavedMatch) {
  return `${kind === 'prompt' ? 'Prompt' : 'Reply'}: ${excerpt}`;
}

export function literalMatch(text: string) {
  return new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'iu');
}

export function assistantText(content: readonly unknown[]) {
  return content.flatMap(part => object(part) && part.type === 'text' && typeof part.text === 'string' ? [part.text] : []).join('');
}

export function singleLine(text: string, limit?: number) {
  if (limit !== undefined) {
    const points = Array.from(text);
    if (points.length > limit) text = `${points.slice(0, limit - 1).join('')}…`;
  }
  return text.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu,
    character => `\\u{${character.codePointAt(0)!.toString(16)}}`);
}
