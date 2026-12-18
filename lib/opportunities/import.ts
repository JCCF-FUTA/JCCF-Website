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
import { SEED_COLUMNS, SEED_FIELDS, seedChanges, seedKey, type SeedRow } from './seed';

export type ImportLine = { action: 'insert' | 'update'; row: SeedRow; changed?: string[] };
export type ImportResult = { inserted: number; updated: number; skipped: number; why: Record<string, number>; lines: ImportLine[]; ready: boolean; error?: string };

export async function importSeed(db: SupabaseClient, rows: SeedRow[], { apply }: { apply: boolean }): Promise<ImportResult> {
  const out: ImportResult = { inserted: 0, updated: 0, skipped: 0, why: {}, lines: [], ready: true };
  const full = await db.from('opportunities').select(`id, type, title, status, ${SEED_FIELDS.join(', ')}`).limit(5000);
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
      const { error } = await db.from('opportunities').insert({ ...row, status: 'suggested', found_at: new Date().toISOString() });
      if (error) { skip(error.code === '23505' ? 'same link and title as another opportunity' : `error: ${error.message}`); continue; }
    }
    out.inserted++;
    byKey.set(seedKey(row.type, row.title), { status: 'suggested', ...row });
    out.lines.push({ action: 'insert', row });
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
