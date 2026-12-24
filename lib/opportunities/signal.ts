/**
 * "Is it open?": simple rules anyone can check, run on a sponsor page's visible text. Pure.
 * The phrase that decided it goes in last_signal_detail (at most 160 characters, our log only).
 *
 * In this order:
 * 1. a future date near "deadline", "closing date", "closes", "apply by"  → open (the date is a suggestion)
 * 2. "applications are closed", "application period has ended", "no longer accepting" → closed
 * 3. "applications are open", "apply now", "now accepting", "application portal is open",
 *    "submit your application"                                            → open
 * 4. only past dates near those deadline words                            → closed
 * 5. the word "closed"                                                    → closed
 * 6. the page changed since last time, with none of the above             → changed
 * 7. otherwise                                                            → unknown
 * A page with almost no text (a JavaScript-only site) is "unreachable": it can't be read this way.
 */
import { findDates, plainText } from '@/lib/scholarships/text';
import type { Day } from '@/lib/automations/dates';

export type Signal = 'open' | 'closed' | 'changed' | 'unreachable' | 'unknown';
export type Verdict = { signal: Signal; detail: string; deadlineFound: Day | null; opensOnFound: Day | null };

export const MIN_TEXT = 200;
const STRONG_CLOSED = /\b(applications?\s+(?:are|is)\s+(?:now\s+)?closed|application\s+(?:period|window)\s+(?:has\s+)?(?:ended|closed)|no\s+longer\s+accepting(?:\s+applications)?)\b/i;
const OPEN = /\b(applications?\s+(?:are|is)\s+(?:now\s+)?open|apply\s+now|now\s+accepting(?:\s+applications)?|application\s+portal\s+is\s+(?:now\s+)?open|submit\s+your\s+application)\b/i;
const CLOSED_WORD = /\bclosed\b/i;
const DEADLINE_WORD = /\b(deadline|closing\s+date|closes|apply\s+by)\b/gi;
const OPEN_DATE_WORD = /\b(?:opens?\s+(?:on|from)|opening\s+date|applications?\s+open(?:s)?\s+(?:on|from))\b/gi;

/** Visible text of a page: no scripts, styles, navigation, header or footer. */
export function visibleText(html: string): string {
  return plainText(html.replace(/<(nav|footer|header|aside|form|button|select)\b[\s\S]*?<\/\1\s*>/gi, ' '));
}

/** The words around a match, trimmed to 160 characters. */
function around(text: string, at: number, len: number): string {
  const from = Math.max(0, at - 50);
  const s = text.slice(from, Math.min(text.length, at + len + 80)).trim();
  return `${from > 0 ? '…' : ''}${s}`.slice(0, 159) + (s.length > 159 ? '…' : '');
}

/** Dates within 80 characters after a deadline word. */
export function deadlineDates(text: string): { date: Day; at: number; word: string }[] {
  const dates = findDates(text);
  const out: { date: Day; at: number; word: string }[] = [];
  for (const k of text.matchAll(DEADLINE_WORD)) {
    const at = k.index ?? 0;
    for (const d of dates) if (d.at >= at && d.at - at <= 80 && !out.some((x) => x.date === d.date)) out.push({ date: d.date, at, word: k[0] });
  }
  return out;
}

function nearbyDate(text: string, words: RegExp): Day | null {
  const dates = findDates(text);
  for (const match of text.matchAll(words)) {
    const at = match.index ?? 0;
    const found = dates.find((d) => d.at >= at && d.at - at <= 80);
    if (found) return found.date;
  }
  return null;
}

export function classifySignal({ text, today, hash, previousHash, minText = MIN_TEXT }: { text: string; today: Day; hash: string; previousHash?: string | null; minText?: number }): Verdict {
  if (text.length < minText) return { signal: 'unreachable', detail: 'The page has almost no text (it may need JavaScript). Check by hand.', deadlineFound: null, opensOnFound: null };
  const near = deadlineDates(text);
  const opensOnFound = nearbyDate(text, OPEN_DATE_WORD);
  const future = near.filter((d) => d.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0];
  if (future) return { signal: 'open', detail: around(text, future.at, 40), deadlineFound: future.date, opensOnFound };
  if (opensOnFound && opensOnFound >= today) return { signal: 'open', detail: `Next opening date: ${opensOnFound}.`, deadlineFound: null, opensOnFound };
  const strong = STRONG_CLOSED.exec(text);
  if (strong) return { signal: 'closed', detail: around(text, strong.index, strong[0].length), deadlineFound: null, opensOnFound };
  const open = OPEN.exec(text);
  if (open) return { signal: 'open', detail: around(text, open.index, open[0].length), deadlineFound: null, opensOnFound };
  if (near.length) return { signal: 'closed', detail: around(text, near[0].at, 40), deadlineFound: null, opensOnFound };
  const closed = CLOSED_WORD.exec(text);
  if (closed) return { signal: 'closed', detail: around(text, closed.index, closed[0].length), deadlineFound: null, opensOnFound };
  if (previousHash && previousHash !== hash) return { signal: 'changed', detail: 'The page changed since the last check, with no clear “open” or “closed” words.', deadlineFound: null, opensOnFound };
  return { signal: 'unknown', detail: previousHash ? 'No change since the last check.' : 'First check: no clear “open” or “closed” words.', deadlineFound: null, opensOnFound };
}

/**
 * On a scholarship aggregator (a search or listing page about many awards), only the text around the
 * award's name counts: the whole phrase if it appears, else its first word (usually the sponsor). Each
 * mention gives 300 characters before and 600 after; overlapping windows are merged, at most 4,000
 * characters in all. Empty when the award isn't mentioned.
 */
export function aroundQuery(text: string, query: string): string {
  const q = query.replace(/\s+/g, ' ').trim();
  if (!q) return '';
  const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const first = q.split(' ')[0];
  let hits = [...text.matchAll(new RegExp(esc(q).replace(/ /g, '\\s+'), 'gi'))];
  if (!hits.length && first.length >= 3) hits = [...text.matchAll(new RegExp(`\\b${esc(first)}\\b`, 'gi'))];
  const spans: [number, number][] = [];
  for (const h of hits) {
    const a = Math.max(0, (h.index ?? 0) - 300), b = Math.min(text.length, (h.index ?? 0) + h[0].length + 600);
    const last = spans.at(-1);
    if (last && a <= last[1]) last[1] = Math.max(last[1], b); else spans.push([a, b]);
  }
  return spans.map(([a, b]) => text.slice(a, b).trim()).join(' … ').slice(0, 4000);
}
