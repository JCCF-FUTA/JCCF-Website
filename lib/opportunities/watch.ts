/**
 * The "is it open?" watcher (SCHOLARSHIPS.md), run by the daily job (lib/automations/job.ts) and by
 * `npx tsx scripts/watch-opportunities.ts --dry-run`. It reads no secrets and sends nothing: the database
 * client and fetch are passed in, and the daily job sends the executives' digest (./digest.ts).
 *
 * Each run: at most 15 opportunities that are due (next_check_at, never-checked first), at most one per
 * site, 3 at a time, 8 seconds each, within a time budget so the daily job stays inside Vercel's limit.
 * Each check: robots.txt first (cached per site for the run); then GET the page with our own user agent,
 * no cookies, no log-in, If-None-Match / If-Modified-Since when known, at most 3 redirects. The visible
 * text is hashed, and the signal decided by the rules in ./signal.ts. Nothing is ever published by it,
 * and a deadline it finds is only a suggestion.
 */
import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { lagosDayOf, type Day } from '@/lib/automations/dates';
import { robotsAllows } from '@/lib/scholarships/robots';
import { HAND_CHECK_AFTER, nextCheckAt, type Cadence } from './schedule';
import { aroundQuery, classifySignal, visibleText, type Signal } from './signal';
import { withoutDeleted } from '@/lib/soft-delete';

export const WATCH_UA = 'JCCFFUTA-OpportunityWatch/1.0 (+https://www.jccffuta.org)';
const ROBOTS_TOKEN = 'JCCFFUTA-OpportunityWatch';
export const LIMIT = 15;
export const CONCURRENCY = 3;
export const TIMEOUT_MS = 8_000;
const MAX_REDIRECTS = 3;
const MAX_BYTES = 2_000_000;
/** Stop starting new checks after this long, so the whole daily job ends well inside 60 seconds. */
export const BUDGET_MS = 35_000;

export type WatchItem = {
  id: string; title: string; status: string; watch_enabled: boolean; watch_url: string | null; official_url: string | null;
  deadline: string | null; rolling: boolean; usual_window: string | null; last_content_hash: string | null; last_signal: Signal | null;
  fail_count: number | null; last_etag: string | null; last_modified_header: string | null; next_check_at: string | null;
  /** After migration 0018. 'aggregator': watch_url is a listing site, and only the text around watch_query counts. */
  watch_mode?: 'official' | 'aggregator' | null; watch_query?: string | null; opens_on?: string | null;
};
export type CheckResult = {
  id: string; title: string; url: string; http: number | null; signal: Signal; detail: string; deadlineFound: Day | null;
  cohortDetected: boolean;
  hash: string | null; etag: string | null; lastModified: string | null; previousSignal: Signal | null;
  failCount: number; handCheckNow: boolean; cadence: Cadence; nextCheckAt: string;
};

export const WATCH_COLUMNS = 'id, title, status, watch_enabled, watch_url, official_url, deadline, opens_on, rolling, usual_window, last_content_hash, last_signal, fail_count, last_etag, last_modified_header, next_check_at';
/** With migration 0018's columns; the watcher falls back to WATCH_COLUMNS until it's in. */
export const WATCH_COLUMNS_0018 = `${WATCH_COLUMNS}, watch_mode, watch_query`;

const urlOf = (i: Pick<WatchItem, 'watch_url' | 'official_url'>) => i.watch_url || i.official_url || null;
const hostOf = (u: string) => { try { return new URL(u).host.toLowerCase(); } catch { return ''; } };
const d10 = (v: unknown) => (v ? (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10) : null);

/** Due now: watched, with a link, not rejected; never-checked first, then the longest-waiting; one per site. */
export function pickDue<T extends WatchItem>(items: T[], now: Date, limit = LIMIT): T[] {
  const due = items
    .filter((i) => i.watch_enabled && urlOf(i) && i.status !== 'rejected' && (!i.next_check_at || Date.parse(i.next_check_at) <= now.getTime()))
    .sort((a, b) => (a.next_check_at ? Date.parse(a.next_check_at) : 0) - (b.next_check_at ? Date.parse(b.next_check_at) : 0));
  const hosts = new Set<string>();
  const out: T[] = [];
  for (const i of due) {
    const h = hostOf(urlOf(i)!);
    if (!h || hosts.has(h)) continue;
    hosts.add(h);
    out.push(i);
    if (out.length >= limit) break;
  }
  return out;
}

type Fetch = typeof fetch;
const timeout = () => AbortSignal.timeout(TIMEOUT_MS);

/** May we fetch this page? robots.txt once per site per run. Missing (4xx): yes. Unreadable: no, this time. */
/** Why a site couldn't be reached, in plain words. */
function unreachableWhy(e: unknown): string {
  const code = String((e as { cause?: { code?: string } })?.cause?.code ?? '');
  if (e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError')) return 'it took longer than 8 seconds';
  if (e instanceof Error && e.name === 'TooManyRedirects') return 'it redirected more than 3 times';
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'the web address wasn’t found (check the link)';
  if (code.startsWith('ERR_TLS') || code.includes('CERT')) return 'its security certificate doesn’t match the address';
  if (code === 'ECONNREFUSED' || code === 'ECONNRESET') return 'the site refused the connection';
  return 'it couldn’t be reached';
}

async function robotsOk(url: string, f: Fetch, cache: Map<string, string | null | { error: string }>): Promise<boolean | 'unreadable' | { error: string }> {
  const u = new URL(url);
  let txt = cache.get(u.origin);
  if (txt === undefined) {
    try {
      const r = await f(`${u.origin}/robots.txt`, { headers: { 'User-Agent': WATCH_UA, Accept: 'text/plain' }, redirect: 'follow', signal: timeout(), credentials: 'omit' });
      txt = r.status >= 500 ? null : r.status >= 400 ? '' : (await r.text()).slice(0, 500_000);
    } catch (e) {
      // Not robots.txt's fault: the site itself can't be reached (no such address, bad certificate…).
      txt = { error: unreachableWhy(e) };
    }
    cache.set(u.origin, txt);
  }
  if (txt === null) return 'unreadable';
  if (typeof txt === 'object') return txt;
  return robotsAllows(txt, `${u.pathname}${u.search}`, ROBOTS_TOKEN);
}

/** GET with at most 3 redirects, our user agent, no cookies. */
async function getPage(url: string, item: WatchItem, f: Fetch): Promise<{ status: number; body: string; etag: string | null; lastModified: string | null }> {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const headers: Record<string, string> = { 'User-Agent': WATCH_UA, Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'en' };
    if (hop === 0 && item.last_etag) headers['If-None-Match'] = item.last_etag;
    if (hop === 0 && item.last_modified_header) headers['If-Modified-Since'] = item.last_modified_header;
    const res = await f(current, { headers, redirect: 'manual', signal: timeout(), credentials: 'omit' });
    const loc = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && res.status !== 304 && loc) { current = new URL(loc, current).toString(); continue; }
    const buf = new Uint8Array(await res.arrayBuffer());
    return {
      status: res.status, body: new TextDecoder('utf-8', { fatal: false }).decode(buf.byteLength > MAX_BYTES ? buf.slice(0, MAX_BYTES) : buf),
      etag: res.headers.get('etag'), lastModified: res.headers.get('last-modified'),
    };
  }
  throw Object.assign(new Error('More than 3 redirects.'), { name: 'TooManyRedirects' });
}

export async function checkOne(item: WatchItem, { now, fetchImpl, robots }: { now: Date; fetchImpl: Fetch; robots: Map<string, string | null | { error: string }> }): Promise<CheckResult> {
  const today = lagosDayOf(now);
  const url = urlOf(item)!;
  const prevFails = item.fail_count ?? 0;
  const base = { id: item.id, title: item.title, url, previousSignal: item.last_signal };
  const finish = (r: { http: number | null; signal: Signal; detail: string; deadlineFound?: Day | null; opensOnFound?: Day | null; hash?: string | null; etag?: string | null; lastModified?: string | null }): CheckResult => {
    const failCount = r.signal === 'unreachable' ? prevFails + 1 : 0;
    const handCheckNow = r.signal === 'unreachable' && failCount === HAND_CHECK_AFTER;
    const detail = (failCount >= HAND_CHECK_AFTER ? `Unreachable ${failCount} times in a row: check by hand. ${r.detail}` : r.detail).slice(0, 160);
    const next = nextCheckAt({ today, deadline: d10(item.deadline), rolling: item.rolling, usualWindow: item.usual_window, signal: r.signal, failCount });
    return {
      ...base, http: r.http, signal: r.signal, detail, deadlineFound: r.deadlineFound ?? null,
      cohortDetected: item.status === 'watching_next_cohort' && r.signal === 'open' && (
        (!!r.deadlineFound && (!item.deadline || r.deadlineFound > d10(item.deadline)!)) ||
        (!!r.opensOnFound && (!item.opens_on || r.opensOnFound > d10(item.opens_on)!))
      ), hash: r.hash ?? item.last_content_hash,
      etag: r.etag ?? item.last_etag, lastModified: r.lastModified ?? item.last_modified_header, failCount, handCheckNow, cadence: next.cadence, nextCheckAt: next.at,
    };
  };

  let allowed: boolean | 'unreadable' | { error: string };
  try { allowed = await robotsOk(url, fetchImpl, robots); } catch { return finish({ http: null, signal: 'unreachable', detail: 'The link isn’t a valid web address.' }); }
  if (allowed === false) return finish({ http: null, signal: 'unknown', detail: 'robots.txt blocks checking - check by hand' });
  if (allowed === 'unreadable') return finish({ http: null, signal: 'unknown', detail: 'Its robots.txt couldn’t be read, so the page wasn’t checked this time.' });
  if (typeof allowed === 'object') return finish({ http: null, signal: 'unreachable', detail: `Not checked: ${allowed.error}.` });

  try {
    const page = await getPage(url, item, fetchImpl);
    if (page.status === 304) return finish({ http: 304, signal: item.last_signal && item.last_signal !== 'unreachable' ? item.last_signal : 'unknown', detail: 'Not changed since the last check.' });
    if (page.status >= 400) return finish({ http: page.status, signal: 'unreachable', detail: `The site answered with an error (${page.status}).` });
    let text = visibleText(page.body);
    const aggregator = item.watch_mode === 'aggregator' && !!item.watch_query?.trim();
    if (aggregator) {
      text = aroundQuery(text, item.watch_query!);
      if (!text) return finish({ http: page.status, signal: 'unknown', detail: `No post about “${item.watch_query!.trim()}” on this page yet.`, etag: page.etag, lastModified: page.lastModified });
    }
    const hash = createHash('sha256').update(text).digest('hex');
    const v = classifySignal({ text, today, hash, previousHash: item.last_content_hash, minText: aggregator ? 0 : undefined });
    return finish({ http: page.status, signal: v.signal, detail: v.detail, deadlineFound: v.deadlineFound, opensOnFound: v.opensOnFound, hash, etag: page.etag, lastModified: page.lastModified });
  } catch (e) {
    return finish({ http: null, signal: 'unreachable', detail: `Not checked: ${unreachableWhy(e)}.` });
  }
}

export type WatchRun = { results: CheckResult[]; due: number; left: number };

/**
 * Check what's due. `dry`: nothing written. `items`: check these instead of reading the database (the
 * dry-run script's fallback to the seed file before migration 0015 is in).
 */
export async function runWatch(db: SupabaseClient | null, { now = new Date(), limit = LIMIT, dry = false, fetchImpl = fetch, items, budgetMs = BUDGET_MS }: { now?: Date; limit?: number; dry?: boolean; fetchImpl?: Fetch; items?: WatchItem[]; budgetMs?: number } = {}): Promise<WatchRun> {
  let all = items;
  if (!all) {
    if (!db) throw new Error('No database.');
    const read = (cols: string, alive = false) => { const q = db.from('opportunities').select(cols).eq('watch_enabled', true).neq('status', 'rejected'); return (alive ? q.is('deleted_at', null) : q).limit(2000); };
    // Deleted ones (0019) aren't watched; before 0019, 0018 or 0015 the read falls back step by step.
    let { data, error } = await withoutDeleted((alive) => read(WATCH_COLUMNS_0018, alive));
    if (error) ({ data, error } = await read(WATCH_COLUMNS));
    if (error) throw new Error(`Opportunities couldn’t be read (is migration 0015 in?): ${error.message}`);
    all = (data ?? []) as unknown as WatchItem[];
  }
  const due = pickDue(all, now, limit);
  const started = Date.now();
  const robots = new Map<string, string | null | { error: string }>();
  const results: CheckResult[] = [];
  let next = 0;
  const worker = async () => {
    while (next < due.length && Date.now() - started < budgetMs) {
      const item = due[next++];
      results.push(await checkOne(item, { now, fetchImpl, robots }));
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, due.length) }, worker));

  if (!dry && db) {
    for (const r of results) {
      await db.from('opportunities').update({
        last_checked_at: now.toISOString(), last_http_status: r.http, last_content_hash: r.hash, last_signal: r.signal, last_signal_detail: r.detail,
        next_check_at: r.nextCheckAt, fail_count: r.failCount, last_etag: r.etag?.slice(0, 200) ?? null, last_modified_header: r.lastModified?.slice(0, 100) ?? null,
        ...(r.cohortDetected ? { status: 'suggested', cohort_detected_at: now.toISOString() } : {}),
      }).eq('id', r.id);
      await db.from('opportunity_checks').insert({ opportunity_id: r.id, checked_at: now.toISOString(), http_status: r.http, signal: r.signal, detail: r.detail, deadline_found: r.deadlineFound });
    }
  }
  return { results, due: due.length, left: due.length - results.length };
}

/** For the digest: just opened (wasn't open last time), changed, and newly "check by hand". */
export function worthTelling(results: CheckResult[]) {
  return {
    opened: results.filter((r) => r.signal === 'open' && r.previousSignal !== 'open'),
    changed: results.filter((r) => r.signal === 'changed'),
    byHand: results.filter((r) => r.handCheckNow),
    nextCohort: results.filter((r) => r.cohortDetected),
  };
}
