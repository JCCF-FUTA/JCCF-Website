/**
 * npm run check:contacts-rls
 *
 * Proves the public (anon) key can't read or write the private contact tables from migration 0006.
 * Uses the same key the website ships to browsers (NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY), so this is
 * exactly what anyone on the internet could try.
 *
 * For each table it tries to read rows and to insert one. Both must fail (or read nothing). If
 * SUPABASE_SECRET_KEY is set too, it also counts the real rows with the server key, so "anon saw 0" is
 * shown to mean "hidden", not just "empty". Only counts are printed, never names, emails or birthdays.
 *
 * Exit code 0: all private. Exit code 1: something leaked, or the check couldn't run.
 */
import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const secretKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !anonKey) {
  console.error('[rls] Needs NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Nothing was checked.');
  process.exit(1);
}

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const anon = createClient(url, anonKey, opts);
const server = secretKey ? createClient(url, secretKey, opts) : null;

// A row anon would add if it could. Each insert is expected to be refused; nothing is left behind.
const PROBES = {
  contacts: { full_name: 'RLS probe (delete me)' },
  contact_list_members: { contact_id: '00000000-0000-0000-0000-000000000000', list_id: '00000000-0000-0000-0000-000000000000' },
  import_batches: { filename: 'rls-probe', consent_confirmed: true },
  contact_lists: { slug: 'rls-probe', name: 'RLS probe' },
};

let failed = false;
for (const [table, probe] of Object.entries(PROBES)) {
  const real = server ? await server.from(table).select('id', { count: 'exact' }).limit(1) : null;
  const read = await anon.from(table).select('*').limit(5);
  // PGRST205: the API doesn't know the table, so there's nothing to test yet.
  if (real?.error || read.error?.code === 'PGRST205') {
    console.error(`[rls] ${table}: not found (${(real?.error ?? read.error).code ?? 'error'}). Run migration 0006 first, then check again.`);
    failed = true;
    continue;
  }

  const readOk = !!read.error || (read.data ?? []).length === 0;

  const write = await anon.from(table).insert(probe).select('id');
  const wrote = !write.error && (write.data ?? []).length > 0;
  if (wrote && server) await server.from(table).delete().in('id', write.data.map((r) => r.id)); // clean up a leak

  const rows = real ? `${real.count ?? 0} real row(s)` : 'real rows not counted (no SUPABASE_SECRET_KEY)';
  const readNote = read.error ? `refused (${read.error.code ?? 'error'})` : `${(read.data ?? []).length} row(s)`;
  console.log(`[rls] ${table}: ${rows}; anon read → ${readNote}; anon insert → ${wrote ? 'ACCEPTED' : 'refused'}`);
  if (!readOk) { console.error(`[rls] FAIL: anon can read ${table}.`); failed = true; }
  if (wrote) { console.error(`[rls] FAIL: anon can insert into ${table}.`); failed = true; }
}

console.log(failed ? '[rls] Some checks failed.' : '[rls] OK: anon can’t read or write any contact table.');
process.exit(failed ? 1 : 0);
