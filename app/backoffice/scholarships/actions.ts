'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { lagosDayOf } from '@/lib/automations/dates';
import { cloudinaryConfig, signParams } from '@/lib/cloudinary';
import { checkOpportunity, formInput, manualKey, parseSourcesCsv, parseWatchlistCsv } from '@/lib/scholarships/admin';
import { describeImport, importSeed, looksLikeOpportunities } from '@/lib/opportunities/import';
import { parseSeed } from '@/lib/opportunities/seed';
import { checkSources, type SourceReport } from '@/lib/scholarships/run';
import { deriveAliases, parseLevels, parseOpeningMonths } from '@/lib/scholarships/watchlist';
import { getAdmin } from '../guard';

/**
 * /backoffice/scholarships actions, with the executive's own session (RLS: is_executive()). Every change
 * refreshes the public page.
 */
const page = (q: string) => redirect(`/backoffice/scholarships${q}`);
const fail = (tab: string, message: string) => page(`?tab=${tab}&error=${encodeURIComponent(message)}`);
const done = (q: string) => {
  revalidatePath('/backoffice/scholarships');
  revalidatePath('/scholarships');
  revalidatePath('/sitemap.xml');
  page(q);
};
const now = () => new Date().toISOString();
const id = (form: FormData) => String(form.get('id') ?? '').trim();
const isUuid = (s: string) => /^[0-9a-f-]{36}$/i.test(s);

async function admin() {
  const a = await getAdmin();
  if (!a?.sb) page('?error=' + encodeURIComponent('Sign in, and run migration 0014 first.'));
  return a!;
}

export type FormState = { errors: string[]; sameSite: boolean; past: boolean } | null;

/** Approve a suggestion, add one by hand, or save changes to a live one. */
export async function saveOpportunity(_prev: FormState, form: FormData): Promise<FormState> {
  const a = await admin();
  const checked = checkOpportunity(formInput(form), lagosDayOf());
  if (!checked.row) return { errors: checked.errors, sameSite: checked.sameSiteWarning, past: checked.pastWarning };
  const row = { ...checked.row, status: 'approved', updated_at: now() };
  const existing = id(form);
  const watch = String(form.get('watchlist_id') ?? '');
  let error: { message: string; code?: string } | null = null;
  if (existing && isUuid(existing)) {
    const { data: was } = await a.sb!.from('opportunities').select('status, approved_at').eq('id', existing).maybeSingle();
    const first = !(was as { approved_at?: string | null } | null)?.approved_at;
    ({ error } = await a.sb!.from('opportunities').update({ ...row, ...(first ? { approved_by: a.email, approved_at: now() } : {}) }).eq('id', existing));
  } else {
    ({ error } = await a.sb!.from('opportunities').insert({
      ...row, found_at_url: null, watchlist_id: isUuid(watch) ? watch : null, approved_by: a.email, approved_at: now(), dedupe_key: manualKey(checked.row),
    }));
  }
  if (error) return { errors: [error.code === '23505' ? 'This opportunity is already on the list (same official link and title).' : error.message], sameSite: false, past: false };
  done(`?tab=live&saved=${existing ? 'approved' : 'added'}`);
  return null;
}

export async function rejectOpportunity(form: FormData) {
  const a = await admin();
  const reason = String(form.get('reason') ?? '').trim().slice(0, 300) || null;
  const { error } = await a.sb!.from('opportunities').update({ status: 'rejected', reject_reason: reason, updated_at: now() }).eq('id', id(form)).eq('status', 'suggested');
  if (error) return fail('review', error.message);
  done('?tab=review&saved=rejected');
}

export async function bulkReject(form: FormData) {
  const a = await admin();
  const ids = form.getAll('ids').map(String).filter(isUuid);
  if (!ids.length) return fail('review', 'Tick the suggestions to reject first.');
  const reason = String(form.get('reason') ?? '').trim().slice(0, 300) || null;
  const { error } = await a.sb!.from('opportunities').update({ status: 'rejected', reject_reason: reason, updated_at: now() }).in('id', ids).eq('status', 'suggested');
  if (error) return fail('review', error.message);
  done(`?tab=review&saved=rejected&n=${ids.length}`);
}

export async function expireOpportunity(form: FormData) {
  const a = await admin();
  const { error } = await a.sb!.from('opportunities').update({ status: 'expired', updated_at: now() }).eq('id', id(form)).eq('status', 'approved');
  if (error) return fail('live', error.message);
  done('?tab=expired&saved=expired');
}

/** Remove: deleted for good. Its dedupe key goes with it, so the finder could suggest it again later. */
export async function removeOpportunity(form: FormData) {
  const a = await admin();
  const back = String(form.get('back') ?? 'live');
  const { error } = await a.sb!.from('opportunities').delete().eq('id', id(form));
  if (error) return fail(back, error.message);
  done(`?tab=${back}&saved=removed`);
}

// ───── Sources ─────

export async function saveSource(form: FormData) {
  const a = await admin();
  const name = String(form.get('name') ?? '').trim().slice(0, 120);
  const url = String(form.get('url') ?? '').trim();
  if (!name || !/^https?:\/\/\S+$/.test(url)) return fail('sources', 'A source needs a name and a web address starting with https://.');
  const every = Math.min(30, Math.max(1, Number(form.get('check_every_days')) || 1));
  const row = { name, url: url.slice(0, 500), kind: form.get('kind') === 'rss' ? 'rss' : 'page', check_every_days: every, notes: String(form.get('notes') ?? '').trim().slice(0, 1000) || null, updated_at: now() };
  const existing = id(form);
  const { error } = existing ? await a.sb!.from('scholarship_sources').update(row).eq('id', existing) : await a.sb!.from('scholarship_sources').insert({ ...row, active: true });
  if (error) return fail('sources', error.code === '23505' ? 'That web address is already a source.' : error.message);
  done(`?tab=sources&saved=${existing ? 'source-updated' : 'source-added'}`);
}

export async function setSourceActive(form: FormData) {
  const a = await admin();
  const on = form.get('active') === 'true';
  const { error } = await a.sb!.from('scholarship_sources').update({ active: on, updated_at: now() }).eq('id', id(form));
  if (error) return fail('sources', error.message);
  done(`?tab=sources&saved=${on ? 'source-on' : 'source-off'}`);
}

export async function deleteSource(form: FormData) {
  const a = await admin();
  const { error } = await a.sb!.from('scholarship_sources').delete().eq('id', id(form));
  if (error) return fail('sources', error.message);
  done('?tab=sources&saved=source-deleted');
}

export async function importSources(form: FormData) {
  const a = await admin();
  const file = form.get('file');
  if (!(file instanceof File) || !file.size) return fail('sources', 'Choose a CSV file first.');
  if (file.size > 1_000_000) return fail('sources', 'That file is too big (1 MB at most).');
  const text = await file.text();
  // The opportunities file has its own import, under All opportunities.
  if (looksLikeOpportunities(text)) return fail('all', 'That’s the opportunities file, not a list of sources. Import it here, under “Import opportunities”.');
  const { rows, errors } = parseSourcesCsv(text);
  if (!rows.length) return fail('sources', errors.join(' ') || 'No sources found in the file.');
  const { error } = await a.sb!.from('scholarship_sources').upsert(rows.map((r) => ({ ...r, updated_at: now() })), { onConflict: 'url' });
  if (error) return fail('sources', error.message);
  done(`?tab=sources&saved=imported&n=${rows.length}${errors.length ? `&note=${encodeURIComponent(errors.slice(0, 5).join(' '))}` : ''}`);
}

/** "Test this source now": what it would find today, without saving anything or changing when it was last checked. */
export async function testSource(_prev: SourceReport | { error: string } | null, form: FormData): Promise<SourceReport | { error: string } | null> {
  const a = await getAdmin();
  if (!a?.sb) return { error: 'Sign in first.' };
  try {
    const [r] = await checkSources(a.sb, { only: id(form), dry: true });
    return r ?? { error: 'That source wasn’t found.' };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

// ───── Watchlist ─────

export async function saveWatch(form: FormData) {
  const a = await admin();
  const g = (k: string) => String(form.get(k) ?? '').trim();
  const name = g('name').slice(0, 200);
  if (!name) return fail('watchlist', 'Give the scholarship a name.');
  const official = g('official_url');
  if (official && !/^https?:\/\/\S+$/.test(official)) return fail('watchlist', 'The official link should start with https://.');
  const aliases = g('aliases') ? g('aliases').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 12) : deriveAliases(name);
  const row = {
    name, aliases, fields: g('fields').slice(0, 200) || null, levels: parseLevels(g('levels')), min_cgpa: g('min_cgpa').slice(0, 120) || null,
    usual_opening: g('usual_opening').slice(0, 60) || null, opening_months: parseOpeningMonths(g('usual_opening')), amount: g('amount').slice(0, 200) || null,
    other_requirements: g('other_requirements').slice(0, 500) || null, official_url: official || null, source: g('source').slice(0, 200) || null, updated_at: now(),
  };
  const existing = id(form);
  const { error } = existing ? await a.sb!.from('scholarship_watchlist').update(row).eq('id', existing) : await a.sb!.from('scholarship_watchlist').insert(row);
  if (error) return fail('watchlist', error.code === '23505' ? 'A scholarship with that name is already on the watchlist.' : error.message);
  done(`?tab=watchlist&saved=${existing ? 'watch-updated' : 'watch-added'}`);
}

export async function deleteWatch(form: FormData) {
  const a = await admin();
  const { error } = await a.sb!.from('scholarship_watchlist').delete().eq('id', id(form));
  if (error) return fail('watchlist', error.message);
  done('?tab=watchlist&saved=watch-deleted');
}

/** Import the watchlist CSV. Names already there are updated (their aliases and official link are kept). */
export async function importWatchlist(form: FormData) {
  const a = await admin();
  const file = form.get('file');
  if (!(file instanceof File) || !file.size) return fail('watchlist', 'Choose a CSV file first.');
  if (file.size > 1_000_000) return fail('watchlist', 'That file is too big (1 MB at most).');
  const { rows, errors } = parseWatchlistCsv(await file.text());
  if (!rows.length) return fail('watchlist', errors.join(' ') || 'No scholarships found in the file.');
  const { data: have } = await a.sb!.from('scholarship_watchlist').select('id, name, aliases');
  const byName = new Map(((have ?? []) as { id: string; name: string; aliases: string[] }[]).map((w) => [w.name.trim().toLowerCase(), w]));
  let added = 0;
  let updated = 0;
  for (const r of rows) {
    const was = byName.get(r.name.trim().toLowerCase());
    const { aliases, ...rest } = r;
    const { error } = was
      ? await a.sb!.from('scholarship_watchlist').update({ ...rest, aliases: was.aliases?.length ? was.aliases : aliases, updated_at: now() }).eq('id', was.id)
      : await a.sb!.from('scholarship_watchlist').insert({ ...rest, aliases });
    if (error) return fail('watchlist', `Stopped at “${r.name}”: ${error.message}`);
    if (was) updated++; else added++;
  }
  done(`?tab=watchlist&saved=imported&added=${added}&updated=${updated}${errors.length ? `&note=${encodeURIComponent(errors.slice(0, 5).join(' '))}` : ''}`);
}

// ───── The starter list PDF ─────

/** Upload Dr Macaulay's PDF to Cloudinary (folder jccf/scholarships), or save a link, or take it off. */
export async function saveStarterPdf(form: FormData) {
  const a = await admin();
  let url: string | null = String(form.get('url') ?? '').trim() || null;
  const file = form.get('file');
  if (form.get('remove') === '1') url = null;
  else if (file instanceof File && file.size) {
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) return fail('watchlist', 'Choose a PDF file.');
    if (file.size > 3_900_000) return fail('watchlist', 'The PDF is too big to upload here (4 MB at most). Upload it to Cloudinary yourself and paste its link.');
    const cfg = cloudinaryConfig();
    if (!cfg) return fail('watchlist', 'Cloudinary isn’t set up (NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET). Paste a link instead.');
    const params = { folder: 'jccf/scholarships', public_id: 'macaulay-starter-list', overwrite: 'true', timestamp: String(Math.floor(Date.now() / 1000)) };
    const body = new FormData();
    for (const [k, v] of Object.entries({ ...params, api_key: cfg.apiKey, signature: signParams(params, cfg.secret) })) body.append(k, v);
    body.append('file', file);
    // "image" keeps a PDF viewable in the browser; Cloudinary must allow PDF delivery (Settings → Security).
    const res = await fetch(`https://api.cloudinary.com/v1_1/${cfg.cloudName}/image/upload`, { method: 'POST', body, cache: 'no-store' }).catch(() => null);
    const out = (await res?.json().catch(() => null)) as { secure_url?: string; error?: { message?: string } } | null;
    if (!res?.ok || !out?.secure_url) return fail('watchlist', `Cloudinary didn’t take the file${out?.error?.message ? `: ${out.error.message}` : '.'}`);
    url = out.secure_url;
  }
  if (url && !/^https:\/\/\S+$/.test(url)) return fail('watchlist', 'The link should start with https://.');
  const { error } = await a.sb!.from('scholarship_settings').update({ starter_pdf_url: url, updated_by: a.email, updated_at: now() }).eq('id', true);
  if (error) return fail('watchlist', error.message);
  done(`?tab=watchlist&saved=${url ? 'pdf' : 'pdf-removed'}`);
}

// ───── The watcher ─────

/** Use the deadline the watcher saw on the official page (it never copies it over by itself). */
export async function applyFoundDeadline(form: FormData) {
  const a = await admin();
  const date = String(form.get('date') ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail('all', 'That isn’t a date.');
  const { error } = await a.sb!.from('opportunities').update({ deadline: date, rolling: false, updated_at: now() }).eq('id', id(form));
  if (error) return fail('all', error.message);
  done(`?tab=all&saved=deadline-used&open=${id(form)}#opp-${id(form)}`);
}

/** Which page the watcher checks, and whether it checks it at all. Checked again in the next morning run. */
export async function setWatch(form: FormData) {
  const a = await admin();
  const url = String(form.get('watch_url') ?? '').trim();
  if (url && !/^https?:\/\/\S+$/.test(url)) return fail('all', 'The page to watch should start with https://.');
  const { error } = await a.sb!.from('opportunities').update({
    watch_url: url || null, watch_enabled: form.get('watch_enabled') === 'on', next_check_at: null, fail_count: 0, last_etag: null, last_modified_header: null, updated_at: now(),
  }).eq('id', id(form));
  if (error) return fail('all', error.message);
  done(`?tab=all&saved=watch-saved&open=${id(form)}#opp-${id(form)}`);
}

/**
 * Import the opportunities file (type, title, sponsor, official_link, …, checked): the same rules as
 * `npx tsx scripts/import-opportunities.ts --apply`. Everything new goes in as a draft; nothing is published.
 */
export async function importOpportunities(form: FormData) {
  const a = await admin();
  const file = form.get('file');
  if (!(file instanceof File) || !file.size) return fail('all', 'Choose the CSV file first.');
  if (file.size > 2_000_000) return fail('all', 'That file is too big (2 MB at most).');
  const { rows, problems } = parseSeed(await file.text());
  if (!rows.length) return fail('all', problems.join(' ') || 'No opportunities found in the file.');
  const r = await importSeed(a.sb!, rows, { apply: true });
  if (r.error) return fail('all', r.error);
  const note = [describeImport(r), problems.length ? `${problems.length} row${problems.length === 1 ? '' : 's'} couldn’t be read: ${problems.slice(0, 3).join(' ')}` : ''].filter(Boolean).join(' ');
  done(`?tab=all&saved=opps-imported&note=${encodeURIComponent(note)}`);
}
