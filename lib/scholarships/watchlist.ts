/**
 * The watchlist: scholarships that come back every year (SCHOLARSHIPS.md). Pure.
 */
import { monthIndex } from './text';

const MONTH_WORD = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/gi;

/**
 * "November-December" → [11, 12]; "June" → [6]; "February-May" → [2, 3, 4, 5]; "November-February" →
 * [11, 12, 1, 2]; "June, July" → [6, 7]; "Flexible" (or anything without a month) → [].
 */
export function parseOpeningMonths(text: string | null | undefined): number[] {
  const s = String(text ?? '');
  const found = [...s.matchAll(MONTH_WORD)].map((m) => ({ month: monthIndex(m[1]), start: m.index ?? 0, end: (m.index ?? 0) + m[0].length }));
  const out = new Set<number>();
  for (let i = 0; i < found.length; i++) {
    const a = found[i];
    const b = found[i + 1];
    if (b && /^\s*(?:-|–|—|to|through|until|till)\s*$/i.test(s.slice(a.end, b.start))) {
      for (let m = a.month, n = 0; n < 12; m = (m % 12) + 1, n++) { out.add(m); if (m === b.month) break; }
      i++;
    } else out.add(a.month);
  }
  return [...out].sort((x, y) => x - y);
}

/** "November-December" → "November–December" (an en dash, as in print). */
export const openingLabel = (text: string | null | undefined) => String(text ?? '').trim().replace(/\s*[-–—]\s*/g, '–');

const GENERIC = new Set(['undergraduate', 'scholarship', 'scholarships', 'national', 'merit', 'university', 'tertiary', 'scheme', 'award', 'awards', 'joint', 'venture', 'science', 'stem', 'in-country', 'annual', 'programme', 'program', 'grant', 'bursary']);
const TOO_COMMON = new Set(['nigeria', 'nigerian', 'federal', 'government', 'foundation', 'future', 'total', 'national']);

/**
 * Names to match found items by, worked out from the watchlist name: the part before the first generic
 * word ("NLNG Undergraduate Scholarship" → "NLNG") and short names in brackets ("SPDC (Shell) …" → "Shell").
 * Executives can change them.
 */
export function deriveAliases(name: string): string[] {
  const out = new Set<string>();
  for (const m of name.matchAll(/\(([^)]{2,24})\)/g)) if (m[1].trim().split(/\s+/).length <= 2) out.add(m[1].trim());
  const words = name.replace(/\([^)]*\)/g, ' ').split(/\s+/).filter(Boolean);
  const core: string[] = [];
  for (const w of words) { if (GENERIC.has(w.toLowerCase())) break; core.push(w); }
  const c = core.join(' ').trim();
  if (c && c.toLowerCase() !== name.toLowerCase().trim()) out.add(c);
  return [...out].filter((a) => a.length >= 3 && !TOO_COMMON.has(a.toLowerCase()));
}

const norm = (s: string) => ` ${s.toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

export type WatchItem = { id: string; name: string; aliases: string[] | null };

/** The watchlist scholarship a found item is about, by its name or any alias (whole words, any case). */
export function matchWatchlist<T extends WatchItem>(text: string, list: T[]): T | null {
  const hay = norm(text);
  let best: { item: T; len: number } | null = null;
  for (const item of list) {
    for (const n of [item.name, ...(item.aliases ?? [])]) {
      const needle = norm(n);
      if (needle.trim().length >= 3 && hay.includes(needle) && (!best || needle.length > best.len)) best = { item, len: needle.length };
    }
  }
  return best?.item ?? null;
}

/** Levels in the CSV: "100L;200L", "Any level", "300L, 400L". */
export function parseLevels(text: string | null | undefined): string[] {
  const s = String(text ?? '');
  if (/\bany\b/i.test(s)) return ['Any'];
  return [...new Set([...s.matchAll(/\b([1-5])00\s?l\b/gi)].map((m) => `${m[1]}00L`))].sort();
}
