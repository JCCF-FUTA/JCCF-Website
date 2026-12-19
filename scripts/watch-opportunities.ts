/**
 * npx tsx scripts/watch-opportunities.ts --dry-run --limit 5
 *
 * What the "is it open?" watcher would record for the next opportunities due (lib/opportunities/watch.ts):
 * it really fetches the sponsor pages (robots.txt first, our own user agent), but writes nothing to the
 * database and sends no email. The real run is part of the daily job. Always a dry run.
 * Reads opportunities from the database; before migration 0015 is in (or with --from-csv) it reads the seed
 * file instead. Prints titles, links and what was seen: no keys, no addresses.
 */
import { existsSync, readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { parseSeed } from '../lib/opportunities/seed';
import { runWatch, WATCH_UA, type WatchItem } from '../lib/opportunities/watch';

try { process.loadEnvFile('.env.local'); } catch { /* the variables may already be set */ }
const args = process.argv.slice(2);
const limitArg = args.find((a) => a.startsWith('--limit='))?.slice(8) ?? (args.includes('--limit') ? args[args.indexOf('--limit') + 1] : undefined);
const limit = Math.min(15, Math.max(1, Number(limitArg) || 5));
if (!args.includes('--dry-run')) console.log('(Always a dry run: nothing is written or sent.)');

function fromCsv(): WatchItem[] {
  const file = ['data/opportunities-seed.csv', 'jccf-opportunities-seed.csv'].find((f) => existsSync(f));
  if (!file) throw new Error('No seed file found.');
  return parseSeed(readFileSync(file, 'utf8')).rows.map((r, i) => ({
    id: `seed-${i + 2}`, title: r.title, status: 'suggested', watch_enabled: r.watch_enabled, watch_url: r.watch_url, official_url: r.official_url,
    deadline: r.deadline, rolling: r.rolling, usual_window: r.usual_window, last_content_hash: null, last_signal: null, fail_count: 0,
    last_etag: null, last_modified_header: null, next_check_at: null, watch_mode: r.watch_mode ?? null, watch_query: r.watch_query ?? null,
  }));
}

// tsx runs this file as CommonJS (the package isn't "type": "module"), so no top-level await.
async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  const db = url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
  let items: WatchItem[] | undefined;
  let from = 'the database';
  if (args.includes('--from-csv') || !db) { items = fromCsv(); from = 'the seed file'; }
  else {
    const probe = await db.from('opportunities').select('watch_enabled').limit(1);
    const { count } = await db.from('opportunities').select('id', { count: 'exact', head: true }).eq('watch_enabled', true);
    if (probe.error || !count) { items = fromCsv(); from = `the seed file (${probe.error ? 'migration 0015 isn’t in yet' : 'nothing imported yet'})`; }
  }

  console.log(`Watcher dry run: up to ${limit} opportunities from ${from}. User agent: ${WATCH_UA}`);
  const started = Date.now();
  const run = await runWatch(db, { dry: true, limit, items, budgetMs: 120_000 });
  for (const [i, r] of run.results.entries()) {
    console.log(`\n${i + 1}. ${r.title}`);
    console.log(`   ${r.url}`);
    console.log(`   HTTP ${r.http ?? '–'} · signal: ${r.signal.toUpperCase()}${r.deadlineFound ? ` · deadline seen: ${r.deadlineFound}` : ''}`);
    console.log(`   ${r.detail}`);
    console.log(`   Next check: ${r.cadence} (${r.nextCheckAt.slice(0, 10)})${r.handCheckNow ? ' · now “check by hand”' : ''}`);
  }
  console.log(`\n${run.results.length} checked in ${Math.round((Date.now() - started) / 1000)} s. Nothing was written and no email was sent.`);
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
