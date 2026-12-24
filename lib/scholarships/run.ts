import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { executiveAccounts } from '@/lib/email';
import { sendNotification } from '@/lib/notify';
import { SITE } from '@/lib/site';
import { lagosDayOf, monthName, type Day } from '@/lib/automations/dates';
import { fetchSource } from './fetch';
import { classify, type OpportunityType } from './filter';
import { dedupeKey, excerpt, findDates, findDeadline, normaliseTitle } from './text';
import { deriveAliases, matchWatchlist, openingLabel, type WatchItem } from './watchlist';
import { withoutDeleted } from '@/lib/soft-delete';

/**
 * The scholarship finder, run by the daily job (lib/automations/job.ts) and by "Test this source now" in the
 * backoffice (dry: nothing saved). Never started from the public site.
 *
 * Each run: at most MAX_SOURCES_PER_RUN sources that are due, the longest-unchecked first (so they take
 * turns), checked side by side so the job stays well inside Vercel's time limit. What looks relevant is
 * saved as a suggestion (title, link, a ≤200-character excerpt for the executives, dates seen); watchlist
 * matches are marked. The same opportunity is never suggested twice (dedupe_key, and the same title).
 */
export const MAX_SOURCES_PER_RUN = 5;

export type Source = { id: string; name: string; url: string; kind: 'rss' | 'page'; active: boolean; check_every_days: number; last_checked_at: string | null };
export type Candidate = { title: string; link: string; excerpt: string; dates: string[]; deadline: string | null; type: OpportunityType; watch: string | null; status: 'new' | 'watch' | 'known' | 'skipped'; why?: string };
export type SourceReport = { id: string; name: string; ok: boolean; result: string; newCount: number; knownCount: number; skippedCount: number; candidates: Candidate[] };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Sources due now, the longest-unchecked first. */
export function dueSources(sources: Source[], now: Date, limit = MAX_SOURCES_PER_RUN): Source[] {
  return sources
    .filter((s) => s.active && (!s.last_checked_at || now.getTime() - new Date(s.last_checked_at).getTime() >= s.check_every_days * 86_400_000 - 3_600_000))
    .sort((a, b) => (a.last_checked_at ? Date.parse(a.last_checked_at) : 0) - (b.last_checked_at ? Date.parse(b.last_checked_at) : 0))
    .slice(0, limit);
}

export async function checkSources(db: SupabaseClient, { now = new Date(), only, dry = false, fetchImpl = fetch, limit = MAX_SOURCES_PER_RUN }: { now?: Date; only?: string; dry?: boolean; fetchImpl?: typeof fetch; limit?: number } = {}): Promise<SourceReport[]> {
  const { data: rows, error } = await withoutDeleted((alive) => { const q = db.from('scholarship_sources').select('id, name, url, kind, active, check_every_days, last_checked_at'); return alive ? q.is('deleted_at', null) : q; });
  if (error) throw new Error(`Sources couldn’t be read: ${error.message}`);
  const all = (rows ?? []) as Source[];
  const picked = only ? all.filter((s) => s.id === only) : dueSources(all, now, limit);
  if (!picked.length) return [];

  const { data: watch } = await withoutDeleted((alive) => { const q = db.from('scholarship_watchlist').select('id, name, aliases'); return alive ? q.is('deleted_at', null) : q; });
  const watchlist = (watch ?? []) as WatchItem[];
  const known = new Set<string>();
  const knownTitles = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data } = await db.from('opportunities').select('dedupe_key, title').order('found_at').range(from, from + 999);
    for (const r of (data ?? []) as { dedupe_key: string; title: string }[]) { known.add(r.dedupe_key); knownTitles.add(normaliseTitle(r.title)); }
    if (!data || data.length < 1000) break;
  }

  const robots = new Map<string, string | null>();
  const reports = await Promise.all(picked.map(async (s): Promise<SourceReport> => {
    const res = await fetchSource(s, fetchImpl, robots);
    if (!res.ok) return { id: s.id, name: s.name, ok: false, result: res.error, newCount: 0, knownCount: 0, skippedCount: 0, candidates: [] };
    const candidates: Candidate[] = [];
    for (const item of res.items) {
      const verdict = classify(item.title, item.text);
      const both = `${item.title} ${item.text}`;
      const dates = findDates(both).map((d) => d.date);
      const hasLink = /^https?:\/\/\S+$/i.test(item.link);
      const c: Candidate = { title: item.title.slice(0, 200), link: hasLink ? item.link : '', excerpt: excerpt(item.text || item.title), dates, deadline: findDeadline(both), type: verdict.type, watch: matchWatchlist(both, watchlist)?.id ?? null, status: hasLink ? 'new' : 'watch' };
      if (!verdict.keep) { candidates.push({ ...c, status: 'skipped', why: verdict.reason }); continue; }
      const key = dedupeKey(c.title, c.link);
      if (known.has(key) || knownTitles.has(normaliseTitle(c.title))) { candidates.push({ ...c, status: 'known' }); continue; }
      known.add(key);
      knownTitles.add(normaliseTitle(c.title));
      candidates.push(c);
    }
    const fresh = candidates.filter((c) => c.status === 'new');
    const watchOnly = candidates.filter((c) => c.status === 'watch');
    let savedLinked = fresh.length;
    let savedWatch = watchOnly.length;
    if (!dry && watchOnly.length) {
      let addedWatch = 0;
      for (const c of watchOnly) {
        if (c.watch) continue;
        const { data: exists } = await db.from('scholarship_watchlist').select('id').ilike('name', c.title).maybeSingle();
        if (exists) continue;
        const { error: watchError } = await db.from('scholarship_watchlist').insert({ name: c.title, aliases: deriveAliases(c.title), source: s.name });
        if (watchError && watchError.code !== '23505') return { id: s.id, name: s.name, ok: false, result: `Found ${plural(watchOnly.length, 'name-only scheme')} but couldn’t add it to the watchlist: ${watchError.message}`, newCount: 0, knownCount: 0, skippedCount: 0, candidates };
        if (!watchError) addedWatch++;
      }
      savedWatch = addedWatch;
    }
    if (!dry && fresh.length) {
      const { data, error: insError } = await db.from('opportunities').upsert(fresh.map((c) => ({
        type: c.type, title: c.title, found_at_url: c.link, excerpt: c.excerpt || null, dates_found: c.dates.join(', ').slice(0, 200) || null,
        deadline: c.deadline, status: 'suggested', watchlist_id: c.watch, source_id: s.id, found_at: now.toISOString(), dedupe_key: dedupeKey(c.title, c.link),
      })), { onConflict: 'dedupe_key', ignoreDuplicates: true }).select('id');
      if (insError) return { id: s.id, name: s.name, ok: false, result: `Found ${plural(fresh.length, 'new item')} but couldn’t save them: ${insError.message}`, newCount: 0, knownCount: 0, skippedCount: 0, candidates };
      savedLinked = (data ?? []).length;
    }
    const saved = savedLinked + savedWatch;
    const knownCount = candidates.filter((c) => c.status === 'known').length + (fresh.length - savedLinked);
    const skippedCount = candidates.filter((c) => c.status === 'skipped').length;
    const matches = fresh.filter((c) => c.watch).length;
    const result = res.items.length
      ? `Found ${saved} new, ${knownCount} already known${skippedCount ? `, ${skippedCount} not relevant` : ''}${matches ? ` (${plural(matches, 'watchlist match', 'watchlist matches')})` : ''}.`
      : 'Read it, but found no links or items.';
    return { id: s.id, name: s.name, ok: true, result, newCount: saved, knownCount, skippedCount, candidates };
  }));

  if (!dry) {
    for (const r of reports) {
      await db.from('scholarship_sources').update({ last_checked_at: now.toISOString(), last_result: r.result.slice(0, 500), updated_at: now.toISOString() }).eq('id', r.id);
    }
  }
  return reports;
}

/** A published opportunity expires the day after its deadline (Lagos time). Rolling ones never expire by themselves. */
export async function expireOpportunities(db: SupabaseClient, today: Day): Promise<number> {
  const { data, error } = await db.from('opportunities').update({ status: 'watching_next_cohort', watch_enabled: true, updated_at: new Date().toISOString() }).eq('status', 'approved').eq('rolling', false).lt('deadline', today).select('id');
  if (error) throw new Error(`Couldn’t mark closed opportunities as expired: ${error.message}`);
  return (data ?? []).length;
}

export type WatchRow = { id: string; name: string; usual_opening: string | null; opening_months: number[] | null; official_url: string | null };

/** Watchlist scholarships that usually open in `month` (1–12). */
export const opensIn = <T extends Pick<WatchRow, 'opening_months'>>(list: T[], month: number) => list.filter((w) => (w.opening_months ?? []).includes(month));

/**
 * On the 1st and the 15th: tell the executives which watchlist scholarships usually open this month, each
 * with an "Add it now" link that fills in the form. Once per day (scholarship_settings.last_nudge_on).
 */
export async function nudgeWatchlist(db: SupabaseClient, today: Day, { dry = false } = {}): Promise<number> {
  const day = Number(today.slice(8, 10));
  if (day !== 1 && day !== 15) return 0;
  const { data: settings } = await db.from('scholarship_settings').select('last_nudge_on').eq('id', true).maybeSingle();
  if (String((settings as { last_nudge_on?: string | Date | null } | null)?.last_nudge_on ?? '').slice(0, 10) === today) return 0;
  const { data } = await withoutDeleted((alive) => { const q = db.from('scholarship_watchlist').select('id, name, usual_opening, opening_months, official_url'); return (alive ? q.is('deleted_at', null) : q).order('name'); });
  const due = opensIn((data ?? []) as WatchRow[], Number(today.slice(5, 7)));
  if (!due.length || dry) return due.length;
  const execs = (await executiveAccounts()).valid;
  const month = monthName(today);
  const lines = due.map((w) => `• ${w.name} usually opens in ${openingLabel(w.usual_opening) || month}. Check the official site${w.official_url ? ` (${w.official_url})` : ''} and add it if it’s open.\n  Add it now: ${SITE.url}/backoffice/scholarships?tab=add&watch=${w.id}`);
  const res = await sendNotification({
    kind: 'scholarship_nudge', to: execs,
    subject: `${plural(due.length, 'scholarship')} usually ${due.length === 1 ? 'opens' : 'open'} in ${month}`,
    text: `These scholarships on the watchlist usually open around now:\n\n${lines.join('\n\n')}\n\nThe watchlist: ${SITE.url}/backoffice/scholarships?tab=watchlist\n`,
  });
  if (res.ok) await db.from('scholarship_settings').update({ last_nudge_on: today }).eq('id', true);
  return res.ok ? due.length : 0;
}

export type ScholarshipStep = { expired: number; checked: number; found: number; nudged: number; results: string[]; errors: string[] };

/** The scholarships part of the daily job. Errors are collected, never thrown. */
export async function scholarshipsStep(db: SupabaseClient, now = new Date(), fetchImpl: typeof fetch = fetch): Promise<ScholarshipStep> {
  const today = lagosDayOf(now);
  const out: ScholarshipStep = { expired: 0, checked: 0, found: 0, nudged: 0, results: [], errors: [] };
  const step = async (name: string, work: () => Promise<void>) => { try { await work(); } catch (e) { out.errors.push(`Scholarships (${name}): ${e instanceof Error ? e.message : e}`); } };
  await step('expiry', async () => { out.expired = await expireOpportunities(db, today); });
  await step('sources', async () => {
    const reports = await checkSources(db, { now, fetchImpl });
    out.checked = reports.length;
    out.found = reports.reduce((n, r) => n + r.newCount, 0);
    out.results = reports.map((r) => `${r.name}: ${r.result}`);
  });
  await step('watchlist reminder', async () => { out.nudged = await nudgeWatchlist(db, today); });
  return out;
}

