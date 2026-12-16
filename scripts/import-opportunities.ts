/**
 * npx tsx scripts/import-opportunities.ts            → dry run: shows what would change, writes nothing
 * npx tsx scripts/import-opportunities.ts --apply    → writes
 * Add --file=path/to.csv for another file (default: data/opportunities-seed.csv, else jccf-opportunities-seed.csv).
 *
 * Imports the opportunities seed file into public.opportunities (needs migration 0015):
 * - matched on type + title (any case), so running it twice changes nothing;
 * - every new row goes in as a DRAFT (status 'suggested'): nothing from the file is published;
 * - "open to FUTA: No" rows are reference only: hidden and never watched;
 * - drafts already there get the file's values; published, expired or rejected ones are left alone.
 * Prints counts and titles only. Uses NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY (or
 * SUPABASE_SERVICE_ROLE_KEY) from .env.local, which is never committed.
 */
import { existsSync, readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { parseSeed, SEED_FIELDS, seedChanges, seedKey } from '../lib/opportunities/seed';

try { process.loadEnvFile('.env.local'); } catch { /* the variables may already be set */ }
const apply = process.argv.includes('--apply');
const fileArg = process.argv.find((a) => a.startsWith('--file='))?.slice(7);
const file = fileArg ?? ['data/opportunities-seed.csv', 'jccf-opportunities-seed.csv'].find((f) => existsSync(f));
if (!file || !existsSync(file)) { console.error('[import] No seed file: put it at data/opportunities-seed.csv or pass --file=…'); process.exit(1); }
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) { console.error('[import] Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY (in .env.local).'); process.exit(1); }

const { rows, problems } = parseSeed(readFileSync(file, 'utf8'));
console.log(`[import] ${file}: ${rows.length} rows${problems.length ? `, ${problems.length} unreadable` : ''}.${apply ? '' : ' Dry run: nothing will be written.'}`);
for (const p of problems) console.log(`  ! ${p}`);

// tsx runs this file as CommonJS (the package isn't "type": "module"), so no top-level await.
async function main() {
  const db = createClient(url, key, { auth: { persistSession: false } });
  const full = await db.from('opportunities').select(`id, type, title, status, ${SEED_FIELDS.join(', ')}`).limit(5000);
  let existing = full.data as Record<string, unknown>[] | null;
  const ready = !full.error;
  if (!ready) {
    if (apply) { console.error(`[import] Run supabase/migrations/0015_opportunity_watch.sql first (${full.error!.message}).`); process.exit(1); }
    console.log(`  (Migration 0015 isn’t in yet, so drafts already there can’t be compared: ${full.error!.message})`);
    existing = ((await db.from('opportunities').select('id, type, title, status').limit(5000)).data ?? []) as Record<string, unknown>[];
  }
  const byKey = new Map((existing ?? []).map((e) => [seedKey(String(e.type), String(e.title)), e]));

  const counts = { inserted: 0, updated: 0, skipped: 0 };
  const why: Record<string, number> = {};
  const skip = (reason: string) => { counts.skipped++; why[reason] = (why[reason] ?? 0) + 1; };
  for (const row of rows) {
    const was = byKey.get(seedKey(row.type, row.title));
    if (was) {
      if (was.status !== 'suggested') { skip(`already ${was.status === 'approved' ? 'published' : was.status} (left alone)`); continue; }
      const changes = ready ? seedChanges(was, row) : {};
      if (!Object.keys(changes).length) { skip('no change'); continue; }
      if (apply) {
        const { error } = await db.from('opportunities').update({ ...changes, updated_at: new Date().toISOString() }).eq('id', String(was.id));
        if (error) { skip(`error: ${error.message}`); continue; }
      }
      counts.updated++;
      console.log(`  update  ${row.title} (${Object.keys(changes).join(', ')})`);
      continue;
    }
    if (apply) {
      const { error } = await db.from('opportunities').insert({ ...row, status: 'suggested', found_at: new Date().toISOString() });
      if (error) { skip(error.code === '23505' ? 'same link and title as another opportunity' : `error: ${error.message}`); continue; }
    }
    counts.inserted++;
    console.log(`  insert  [${row.type}] ${row.title}${row.open_to_futa === 'No' ? '  (not open to FUTA: hidden, not watched)' : !row.official_url ? '  (needs a link: not watched yet)' : ''}`);
  }
  console.log(`[import] ${apply ? 'Done' : 'Would do'}: ${counts.inserted} inserted, ${counts.updated} updated, ${counts.skipped} skipped${Object.keys(why).length ? ` (${Object.entries(why).map(([k, v]) => `${v} ${k}`).join('; ')})` : ''}.`);
  if (!apply) console.log('[import] Dry run only. Run again with --apply to write. Everything goes in as a draft.');
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
