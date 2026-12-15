/**
 * Text helpers for found opportunities (SCHOLARSHIPS.md). Pure. Fetched text is untrusted: it is turned
 * into plain text here and never rendered as HTML anywhere.
 */

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', hellip: '…', naira: '₦' };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 31 && n < 0x110000 && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : ' ';
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** HTML or feed text → one line of plain text: no tags, scripts, styles, comments or control characters. */
export function plainText(html: string): string {
  const noCdata = html.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  const stripped = noCdata
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|template|svg|iframe)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<[^>]*>/g, ' ');
  // Decoding can produce "<" again (&lt;script&gt;): strip once more after decoding.
  return decodeEntities(stripped).replace(/<[^>]*>/g, ' ').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\ufeff]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** At most `max` characters, cut at a word, with "…" when shortened. For the executives' eyes only. */
export function excerpt(text: string, max = 200): string {
  const t = text.trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const at = cut.lastIndexOf(' ');
  return `${(at > max * 0.6 ? cut.slice(0, at) : cut).replace(/[\s,.;:–—-]+$/, '')}…`;
}

const TRACKING = /^(utm_[a-z]+|fbclid|gclid|mc_[a-z]+|ref|source|amp)$/i;

/** A link reduced to what identifies the page: no scheme, www., tracking parameters, fragment or trailing slash. */
export function normaliseUrl(raw: string | null | undefined): string {
  if (!raw) return '';
  try {
    const u = new URL(raw.trim());
    const params = [...u.searchParams.entries()].filter(([k]) => !TRACKING.test(k)).sort(([a], [b]) => a.localeCompare(b));
    const query = params.length ? `?${params.map(([k, v]) => `${k}=${v}`).join('&')}` : '';
    const path = decodeURIComponent(u.pathname).replace(/\/(index\.(html?|php))?$/i, '').replace(/\/+$/, '');
    return `${u.hostname.toLowerCase().replace(/^www\./, '')}${path}${query}`.toLowerCase();
  } catch {
    return raw.trim().toLowerCase();
  }
}

/** A title reduced to its words: lower case, no punctuation or extra spaces. Years stay (a new edition is new). */
export const normaliseTitle = (t: string) => plainText(t).toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** The same opportunity is never suggested twice: its link plus its title. */
export const dedupeKey = (title: string, url: string | null | undefined) => `${normaliseUrl(url)}|${normaliseTitle(title)}`.slice(0, 800);

/** The site a link is on (www. and sub-domains of the same name ignored), to spot an "official" link that is really the blog. */
export function siteOf(raw: string | null | undefined): string {
  try {
    const host = new URL(String(raw)).hostname.toLowerCase().replace(/^www\./, '');
    const parts = host.split('.');
    // example.com.ng / example.co.uk → keep three parts; otherwise the last two.
    const keep = parts.length > 2 && /^(com|co|org|edu|gov|ac|net)$/.test(parts[parts.length - 2]) ? 3 : 2;
    return parts.slice(-keep).join('.');
  } catch {
    return '';
  }
}
export const sameSite = (a: string | null | undefined, b: string | null | undefined) => !!a && !!b && siteOf(a) !== '' && siteOf(a) === siteOf(b);

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
export const monthIndex = (word: string) => MONTHS.findIndex((m) => m.startsWith(word.toLowerCase().slice(0, 3))) + 1;

const iso = (y: number, m: number, d: number) => {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d && y >= 2000 && y <= 2100 ? dt.toISOString().slice(0, 10) : null;
};

/** Dates written in the text ("31 December 2026", "December 31, 2026", "2026-12-31", "31/12/2026"), in order. */
export function findDates(text: string): { date: string; at: number }[] {
  const out: { date: string; at: number }[] = [];
  const push = (d: string | null, at: number) => { if (d && !out.some((x) => x.date === d)) out.push({ date: d, at }); };
  for (const m of text.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+of)?\\s+${MONTH_RE}\\.?,?\\s+(\\d{4})\\b`, 'gi'))) push(iso(+m[3], monthIndex(m[2]), +m[1]), m.index ?? 0);
  for (const m of text.matchAll(new RegExp(`\\b${MONTH_RE}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, 'gi'))) push(iso(+m[3], monthIndex(m[1]), +m[2]), m.index ?? 0);
  for (const m of text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) push(iso(+m[1], +m[2], +m[3]), m.index ?? 0);
  // Nigerian style: day first.
  for (const m of text.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g)) push(iso(+m[3], +m[2], +m[1]), m.index ?? 0);
  return out.sort((a, b) => a.at - b.at);
}

/** A deadline, if the text names one: the first date after "deadline", "closing date", "apply by" and the like. */
export function findDeadline(text: string): string | null {
  const dates = findDates(text);
  const kw = /\b(deadline|closing date|closes?|apply (?:by|before)|on or before|last date|ends?)\b/gi;
  for (const k of text.matchAll(kw)) {
    const after = dates.find((d) => d.at >= (k.index ?? 0) && d.at - (k.index ?? 0) < 80);
    if (after) return after.date;
  }
  return null;
}
