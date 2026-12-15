/**
 * Reading one source (SCHOLARSHIPS.md). Server side only: the browser never fetches sources, so the site's
 * CSP doesn't list them. Every request: a 10-second timeout, our user agent, robots.txt first, at most
 * 2 MB read. Only titles, links, a short excerpt and dates are kept; never the article.
 */
import { plainText } from './text';
import { BOT_TOKEN, robotsAllows } from './robots';

export const USER_AGENT = `${BOT_TOKEN} (+https://www.jccffuta.org)`;
export const TIMEOUT_MS = 10_000;
const MAX_BYTES = 2_000_000;
const MAX_ITEMS = 60;

export type Raw = { title: string; link: string; text: string };
export type FetchResult = { ok: true; items: Raw[] } | { ok: false; error: string; robots?: boolean };
type Fetch = typeof fetch;

async function get(url: string, f: Fetch, accept: string): Promise<{ status: number; body: string; url: string }> {
  const res = await f(url, { headers: { 'User-Agent': USER_AGENT, Accept: accept }, redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT_MS) });
  const buf = new Uint8Array(await res.arrayBuffer());
  return { status: res.status, body: new TextDecoder('utf-8', { fatal: false }).decode(buf.byteLength > MAX_BYTES ? buf.slice(0, MAX_BYTES) : buf), url: res.url || url };
}

const reason = (e: unknown) => (e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError') ? 'it took longer than 10 seconds' : 'it couldn’t be reached');

/**
 * robots.txt for the source's site. Missing (4xx): allowed. Can't be read (5xx, timeout): not fetched this
 * time, as robots.txt asks. `cache` keeps one answer per site per run.
 */
export async function allowedByRobots(url: string, f: Fetch, cache = new Map<string, string | null>()): Promise<boolean | 'unreadable'> {
  const u = new URL(url);
  let txt = cache.get(u.origin);
  if (txt === undefined) {
    try {
      const r = await get(`${u.origin}/robots.txt`, f, 'text/plain');
      txt = r.status >= 500 ? null : r.status >= 400 ? '' : r.body;
    } catch {
      txt = null;
    }
    cache.set(u.origin, txt);
  }
  if (txt === null) return 'unreadable';
  return robotsAllows(txt, `${u.pathname}${u.search}`);
}

const cdata = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
const tag = (block: string, name: string) => {
  const m = new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, 'i').exec(block);
  return m ? cdata(m[1]) : '';
};
const absolute = (href: string, base: string) => {
  try {
    const u = new URL(plainText(href), base);
    return /^https?:$/.test(u.protocol) ? u.toString() : null;
  } catch {
    return null;
  }
};

/** RSS 2.0 and Atom items: title, link, and the summary text (for filtering and the excerpt only). */
export function parseFeed(xml: string, base: string): Raw[] {
  const blocks = [...xml.matchAll(/<item\b[\s\S]*?<\/item>/gi), ...xml.matchAll(/<entry\b[\s\S]*?<\/entry>/gi)].map((m) => m[0]);
  const out: Raw[] = [];
  for (const b of blocks.slice(0, MAX_ITEMS)) {
    const title = plainText(tag(b, 'title'));
    const href = tag(b, 'link').trim() || /<link\b[^>]*href=["']([^"']+)["']/i.exec(b)?.[1] || tag(b, 'guid');
    const link = href ? absolute(href, base) : null;
    const text = plainText(tag(b, 'description') || tag(b, 'summary') || tag(b, 'content:encoded') || tag(b, 'content'));
    if (title && link) out.push({ title, link, text });
  }
  return out;
}

/** A web page's links (their words) and headings without a link. */
export function parsePage(html: string, base: string): Raw[] {
  const body = html.replace(/<(script|style|noscript|template|svg|nav|footer)\b[\s\S]*?<\/\1\s*>/gi, ' ');
  const out: Raw[] = [];
  const seen = new Set<string>();
  for (const m of body.matchAll(/<a\b[^>]*?href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi)) {
    const link = absolute(m[1] ?? m[2] ?? m[3] ?? '', base);
    const title = plainText(m[4]);
    if (!link || title.length < 12 || link.split('#')[0] === base.split('#')[0] || seen.has(link)) continue;
    seen.add(link);
    out.push({ title, link, text: '' });
    if (out.length >= MAX_ITEMS) return out;
  }
  for (const m of body.matchAll(/<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/gi)) {
    if (/<a\b/i.test(m[1])) continue;
    const title = plainText(m[1]);
    if (title.length >= 12 && out.length < MAX_ITEMS) out.push({ title, link: base, text: '' });
  }
  return out;
}

export async function fetchSource(source: { url: string; kind: 'rss' | 'page' }, f: Fetch = fetch, robots = new Map<string, string | null>()): Promise<FetchResult> {
  let ok: boolean | 'unreadable';
  try { ok = await allowedByRobots(source.url, f, robots); } catch { return { ok: false, error: 'The link isn’t a valid web address.' }; }
  if (ok === 'unreadable') return { ok: false, robots: true, error: 'Its robots.txt couldn’t be read, so it wasn’t checked this time.' };
  if (!ok) return { ok: false, robots: true, error: 'Its robots.txt asks bots not to read this page, so it isn’t checked.' };
  try {
    const r = await get(source.url, f, source.kind === 'rss' ? 'application/rss+xml, application/atom+xml, application/xml, text/xml' : 'text/html');
    if (r.status >= 400) return { ok: false, error: `The site answered with an error (${r.status}).` };
    return { ok: true, items: source.kind === 'rss' ? parseFeed(r.body, r.url) : parsePage(r.body, r.url) };
  } catch (e) {
    return { ok: false, error: `Not checked: ${reason(e)}.` };
  }
}
