import type { Draft } from './content';

type Node = { type?: string; text?: string; content?: Node[] };

/** True when the message body has anything in it: some text, or a block such as an image or card. */
export function bodyHasContent(doc: unknown): boolean {
  const walk = (n: Node | undefined): boolean => {
    if (!n || typeof n !== 'object') return false;
    if (n.type === 'text') return !!n.text?.trim();
    if (n.type && !['doc', 'paragraph', 'hardBreak', 'heading'].includes(n.type)) return true;
    return Array.isArray(n.content) && n.content.some(walk);
  };
  return walk(doc as Node);
}

/**
 * Worth saving: a subject or a body has been typed. "New message" saves nothing until then, so opening
 * the editor and leaving creates no row (Group 9 A1).
 */
export const hasWords = (d: Pick<Draft, 'subject' | 'content'>) => !!d.subject.trim() || bodyHasContent(d.content?.doc);

/**
 * A saved draft with no subject and no body: the nightly clean-up soft-deletes these after 24 hours.
 * Careful on purpose: a headline, an announcement title or an attached file also count as content.
 */
export function isEmptyDraft(row: { subject?: string | null; content?: unknown }): boolean {
  const c = (row.content ?? {}) as { doc?: unknown; hero?: { headline?: string }; announcement?: { title?: string }; files?: unknown[] };
  return !String(row.subject ?? '').trim() && !bodyHasContent(c.doc) && !c.hero?.headline?.trim() && !c.announcement?.title?.trim() && !(Array.isArray(c.files) && c.files.length);
}
