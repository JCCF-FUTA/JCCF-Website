/**
 * Importing the opportunities seed file (lib/opportunities/seed.ts) into public.opportunities. Shared by
 * `npx tsx scripts/import-opportunities.ts` and Backoffice → Scholarships → All opportunities → Import, so
 * both follow the same rules:
 * - matched on type + title (any case), so importing the same file twice changes nothing;
 * - new rows go in as DRAFTS (status 'suggested'): nothing is published by an import;
 * - drafts already there take the file's values; published, expired and rejected ones are left alone.
 * No secrets here: the caller passes the database client (the script's service key, or the executive's session).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { EXTRA_FIELDS, SEED_COLUMNS, SEED_FIELDS, seedChanges, seedKey, type SeedRow } from './seed';

export type ImportLine = { action: 'insert' | 'update'; row: SeedRow; changed?: string[] };
export type ImportResult = { inserted: number; updated: number; skipped: number; why: Record<string, number>; lines: ImportLine[]; ready: boolean; error?: string };

export async function importSeed(db: SupabaseClient, rows: SeedRow[], { apply }: { apply: boolean }): Promise<ImportResult> {
  const out: ImportResult = { inserted: 0, updated: 0, skipped: 0, why: {}, lines: [], ready: true };
  const extras = !(await db.from('opportunities').select('documents_required').limit(1)).error;
  const full = await db.from('opportunities').select(`id, type, title, status, ${[...SEED_FIELDS, ...(extras ? EXTRA_FIELDS : [])].join(', ')}`).limit(5000);
  let existing = full.data as Record<string, unknown>[] | null;
  if (full.error) {
    out.ready = false;
    if (apply) { out.error = `Run supabase/migrations/0015_opportunity_watch.sql first (${full.error.message}).`; return out; }
    existing = ((await db.from('opportunities').select('id, type, title, status').limit(5000)).data ?? []) as Record<string, unknown>[];
  }
  const byKey = new Map((existing ?? []).map((e) => [seedKey(String(e.type), String(e.title)), e]));
  const skip = (reason: string) => { out.skipped++; out.why[reason] = (out.why[reason] ?? 0) + 1; };

  for (const row of rows) {
    const was = byKey.get(seedKey(row.type, row.title));
    if (was) {
      if (was.status !== 'suggested') { skip(`already ${was.status === 'approved' ? 'published' : was.status} (left alone)`); continue; }
      const changes = out.ready ? seedChanges(was, row) : {};
      // 0018 columns from the file, when the database has them.
      for (const k of EXTRA_FIELDS) if (k in row && Object.hasOwn(was, k) && norm(was[k]) !== norm((row as Record<string, unknown>)[k])) (changes as Record<string, unknown>)[k] = (row as Record<string, unknown>)[k];
      if (!Object.keys(changes).length) { skip('no change'); continue; }
      if (apply) {
        const { error } = await db.from('opportunities').update({ ...changes, updated_at: new Date().toISOString() }).eq('id', String(was.id));
        if (error) { skip(`error: ${error.message}`); continue; }
      }
      out.updated++;
      out.lines.push({ action: 'update', row, changed: Object.keys(changes) });
      continue;
    }
    if (apply) {
      const insertRow: Record<string, unknown> = { ...row, status: 'suggested', found_at: new Date().toISOString() };
      if (!extras) for (const k of EXTRA_FIELDS) delete insertRow[k];
      const { error } = await db.from('opportunities').insert(insertRow);
      if (error) { skip(error.code === '23505' ? 'same link and title as another opportunity' : `error: ${error.message}`); continue; }
    }
    out.inserted++;
    byKey.set(seedKey(row.type, row.title), { status: 'suggested', ...row });
    out.lines.push({ action: 'insert', row });
  }
  return out;
}

/** Why a row was retired by a replace (so a later replace that has it again can bring it back). */
export const RETIRED = 'Not in the opportunities list';

export type ReplaceLine = { action: 'insert' | 'update' | 'retire' | 'revive' | 'unpublish'; title: string; changed?: string[] };
export type ReplaceResult = { inserted: number; updated: number; unchanged: number; retired: number; lines: ReplaceLine[]; extras: boolean; error?: string };

const norm = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : Array.isArray(v) ? JSON.stringify([...v].sort()) : v == null ? null : typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v) ? v.slice(0, 10) : v);

/**
 * Replace the whole list with a file (non-destructive: nothing is deleted).
 * - Every row in the file is updated to the file's values, or added as a draft. A row matched by its link
 *   rather than its title takes the file's new title.
 * - Every opportunity NOT in the file is retired: status 'rejected', reason RETIRED, not watched. It stays in
 *   the database (and its check history) and can be published again from the backoffice.
 * - Published ones stay published while they still have a link, a summary and a deadline (or rolling);
 *   otherwise they go back to draft. Ones an executive rejected stay rejected; ones a replace retired come back as drafts.
 * The 0018 columns (requirements, watch mode) are set only once that migration is in (`extras`).
 */
export async function replaceAll(db: SupabaseClient, rows: SeedRow[], { apply, reason = RETIRED }: { apply: boolean; reason?: string }): Promise<ReplaceResult> {
  const out: ReplaceResult = { inserted: 0, updated: 0, unchanged: 0, retired: 0, lines: [], extras: false };
  out.extras = !(await db.from('opportunities').select('documents_required').limit(1)).error;
  const fields: string[] = [...SEED_FIELDS, ...(out.extras ? EXTRA_FIELDS : [])];
  const { data, error } = await db.from('opportunities').select(`id, type, title, status, reject_reason, dedupe_key, ${fields.join(', ')}`).limit(5000);
  if (error) { out.error = `The opportunities couldn’t be read (${error.message}). Is migration 0015 in?`; return out; }
  const existing = (data ?? []) as unknown as Record<string, unknown>[];
  const byKey = new Map(existing.map((e) => [seedKey(String(e.type), String(e.title)), e]));
  const byDedupe = new Map(existing.map((e) => [String(e.dedupe_key), e]));
  const matched = new Set<string>();
  const now = new Date().toISOString();

  for (const row of rows) {
    const payload: Record<string, unknown> = Object.fromEntries(fields.map((k) => [k, (row as Record<string, unknown>)[k] ?? (k === 'watch_urls' ? [] : k === 'watch_mode' ? 'official' : null)]));
    const was = byKey.get(seedKey(row.type, row.title)) ?? byDedupe.get(row.dedupe_key);
    if (!was || matched.has(String(was.id))) {
      if (apply) {
        const r = await db.from('opportunities').insert({ ...payload, type: row.type, title: row.title, dedupe_key: row.dedupe_key, status: 'suggested', found_at: now });
        if (r.error) { out.error = `“${row.title}” couldn’t be added: ${r.error.message}`; return out; }
      }
      out.inserted++; out.lines.push({ action: 'insert', title: row.title });
      continue;
    }
    matched.add(String(was.id));
    const changes: Record<string, unknown> = {};
    for (const [k, v] of Object.entries({ ...payload, type: row.type, title: row.title })) if (norm(was[k]) !== norm(v)) changes[k] = v;
    let action: ReplaceLine['action'] = 'update';
    if (was.status === 'rejected' && String(was.reject_reason ?? '').startsWith(RETIRED)) { changes.status = 'suggested'; changes.reject_reason = null; action = 'revive'; }
    if (was.status === 'approved' && !(row.official_url && row.summary && (row.deadline || row.rolling))) { changes.status = 'suggested'; action = 'unpublish'; }
    if (!Object.keys(changes).length) { out.unchanged++; continue; }
    if (apply) {
      let r = await db.from('opportunities').update({ ...changes, dedupe_key: row.dedupe_key, updated_at: now }).eq('id', String(was.id));
      if (r.error?.code === '23505') r = await db.from('opportunities').update({ ...changes, updated_at: now }).eq('id', String(was.id));
      if (r.error) { out.error = `“${row.title}” couldn’t be updated: ${r.error.message}`; return out; }
    }
    out.updated++; out.lines.push({ action, title: row.title, changed: Object.keys(changes) });
  }

  for (const e of existing) {
    if (matched.has(String(e.id)) || e.status === 'rejected') continue;
    if (apply) {
      const r = await db.from('opportunities').update({ status: 'rejected', reject_reason: reason.slice(0, 300), watch_enabled: false, updated_at: now }).eq('id', String(e.id));
      if (r.error) { out.error = `“${e.title}” couldn’t be retired: ${r.error.message}`; return out; }
    }
    out.retired++; out.lines.push({ action: 'retire', title: String(e.title) });
  }
  return out;
}

/** "96 skipped (91 no change; 4 already published (left alone))". */
export const describeImport = (r: ImportResult) =>
  `${r.inserted} added as drafts, ${r.updated} updated, ${r.skipped} skipped${Object.keys(r.why).length ? ` (${Object.entries(r.why).map(([k, v]) => `${v} ${k}`).join('; ')})` : ''}.`;

/** Does this CSV's first row look like the opportunities seed file? (So the Sources import can point it to the right place.) */
export function looksLikeOpportunities(text: string): boolean {
  const head = text.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0].toLowerCase().split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
  return ['type', 'title', 'official_link'].every((c) => head.includes(c)) && head.filter((c) => (SEED_COLUMNS as readonly string[]).includes(c)).length >= 6;
}
