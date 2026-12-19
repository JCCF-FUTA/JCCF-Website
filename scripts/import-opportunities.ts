/**
 * npx tsx scripts/import-opportunities.ts            → dry run: shows what would change, writes nothing
 * npx tsx scripts/import-opportunities.ts --apply    → writes
 * npx tsx scripts/import-opportunities.ts --replace [--apply]  → replace the whole list with the file:
 *   rows not in the file are retired (hidden, not watched, kept in the database: nothing is deleted)
 * Add --file=path/to.csv for another file (default: data/opportunities-seed.csv, else jccf-opportunities-seed.csv).
 *
 * Imports the opportunities seed file into public.opportunities (needs migration 0015). The same rules as
 * Backoffice → Scholarships → All opportunities → Import (lib/opportunities/import.ts):
 * - matched on type + title (any case), so running it twice changes nothing;
 * - every new row goes in as a DRAFT (status 'suggested'): nothing from the file is published;
 * - "open to FUTA: No" rows are reference only: hidden and never watched;
 * - drafts already there get the file's values; published, expired or rejected ones are left alone.
 * Prints counts and titles only. Uses NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY (or
 * SUPABASE_SERVICE_ROLE_KEY) from .env.local, which is never committed.
 */
import { existsSync, readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { importSeed, replaceAll } from '../lib/opportunities/import';
import { parseSeed } from '../lib/opportunities/seed';

try { process.loadEnvFile('.env.local'); } catch { /* the variables may already be set */ }
const apply = process.argv.includes('--apply');
const replace = process.argv.includes('--replace');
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
  if (replace) {
    const r = await replaceAll(db, rows, { apply });
    if (r.error) { console.error(`[import] ${r.error}`); process.exit(1); }
    if (!r.extras) console.log('  (Migration 0018 isn’t in yet: requirements and watch mode are left out. Run it, then run this again.)');
    for (const l of r.lines) console.log(`  ${l.action.padEnd(9)} ${l.title}${l.changed ? ` (${l.changed.join(', ')})` : ''}`);
    console.log(`[import] ${apply ? 'Done' : 'Would do'}: ${r.inserted} added as drafts, ${r.updated} updated, ${r.unchanged} unchanged, ${r.retired} retired (hidden, kept).`);
    if (!apply) console.log('[import] Dry run only. Run again with --apply to write.');
    return;
  }
  const r = await importSeed(db, rows, { apply });
  if (r.error) { console.error(`[import] ${r.error}`); process.exit(1); }
  if (!r.ready) console.log('  (Migration 0015 isn’t in yet, so drafts already there can’t be compared.)');
  for (const l of r.lines) {
    console.log(l.action === 'update'
      ? `  update  ${l.row.title} (${(l.changed ?? []).join(', ')})`
      : `  insert  [${l.row.type}] ${l.row.title}${l.row.open_to_futa === 'No' ? '  (not open to FUTA: hidden, not watched)' : !l.row.official_url ? '  (needs a link: not watched yet)' : ''}`);
  }
  const counts = r;
  const why = r.why;
  console.log(`[import] ${apply ? 'Done' : 'Would do'}: ${counts.inserted} inserted, ${counts.updated} updated, ${counts.skipped} skipped${Object.keys(why).length ? ` (${Object.entries(why).map(([k, v]) => `${v} ${k}`).join('; ')})` : ''}.`);
  if (!apply) console.log('[import] Dry run only. Run again with --apply to write. Everything goes in as a draft.');
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
