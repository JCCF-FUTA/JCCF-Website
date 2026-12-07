/**
 * npm run copy:presidents            → dry run: shows what would be copied, changes nothing
 * npm run copy:presidents -- --apply → copies
 *
 * One-time move of the old "Fellowship presidents" audience into the Committee of Presidents contact
 * list (migration 0006). For each fellowship in Sanity with a president's email (presidentEmail), the
 * president is added to contacts (or found there by email) and put on Committee of Presidents as
 * "President", current, with the fellowship's name. Safe to run again: nobody is added twice.
 *
 *   --use-fellowship-email   also use the fellowship's contact email when there's no presidentEmail
 *                            (it reaches the fellowship's leadership, not always the president)
 *
 * Sanity is only read; its data is left as it is. Prints counts and fellowship names, never addresses.
 * Needs NEXT_PUBLIC_SANITY_PROJECT_ID, NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY (from .env.local
 * if present). Run migration 0006 first.
 */
import { createClient as sanityClient } from '@sanity/client';
import { createClient } from '@supabase/supabase-js';

const apply = process.argv.includes('--apply');
const fallback = process.argv.includes('--use-fellowship-email');
const EMAIL = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const clean = (e) => String(e ?? '').replace(/[\s​-‍⁠﻿ ]/g, '').replace(/^mailto:/i, '').replace(/\.+$/, '').toLowerCase();

const env = (k) => process.env[k];
const missing = ['NEXT_PUBLIC_SANITY_PROJECT_ID', 'NEXT_PUBLIC_SUPABASE_URL'].filter((k) => !env(k));
const secret = env('SUPABASE_SECRET_KEY') || env('SUPABASE_SERVICE_ROLE_KEY');
if (!secret) missing.push('SUPABASE_SECRET_KEY');
if (missing.length) {
  console.error(`[presidents] Needs ${missing.join(', ')}. Nothing was changed.`);
  process.exit(1);
}

// 1. Read the presidents from Sanity (published fellowships only).
const sanity = sanityClient({
  projectId: env('NEXT_PUBLIC_SANITY_PROJECT_ID'),
  dataset: env('NEXT_PUBLIC_SANITY_DATASET') || 'production',
  apiVersion: '2025-10-01',
  token: env('SANITY_API_WRITE_TOKEN') || env('SANITY_API_READ_TOKEN') || undefined,
  useCdn: false,
});
const fellowships = await sanity.fetch(`*[_type == "fellowship" && !(_id in path("drafts.**"))] | order(name asc) { name, shortName, presidentName, presidentEmail, email }`);

const people = [];
const noEmail = [];
for (const f of fellowships) {
  const own = clean(f.presidentEmail);
  const email = EMAIL.test(own) ? own : fallback && EMAIL.test(clean(f.email)) ? clean(f.email) : '';
  const fellowship = f.shortName || f.name;
  if (!email) { noEmail.push(fellowship); continue; }
  people.push({ email, fellowship, full_name: (f.presidentName || '').trim() || `President, ${fellowship}`, source: own === email ? 'presidentEmail' : 'fellowship email' });
}
const unique = [...new Map(people.map((p) => [p.email, p])).values()];
console.log(`[presidents] ${fellowships.length} fellowships in Sanity. ${unique.length} with a ${fallback ? 'president’s or fellowship' : 'president’s'} email; ${noEmail.length} without.`);
if (!fallback && !unique.length) console.log('[presidents] No fellowship has a presidentEmail. To use the fellowships’ contact emails instead, add --use-fellowship-email.');

// 2. Match against contacts and the list.
const db = createClient(env('NEXT_PUBLIC_SUPABASE_URL'), secret, { auth: { persistSession: false, autoRefreshToken: false } });
const { data: list, error: listError } = await db.from('contact_lists').select('id, name').eq('slug', 'committee-of-presidents').maybeSingle();
if (listError || !list) {
  console.error(`[presidents] The Committee of Presidents list isn’t there (${listError?.code ?? 'missing'}). Run migration 0006 first. Nothing was changed.`);
  process.exit(1);
}
const known = new Map();
for (let from = 0; ; from += 1000) {
  const { data, error } = await db.from('contacts').select('id, email').not('email', 'is', null).order('id').range(from, from + 999);
  if (error) { console.error(`[presidents] Couldn’t read contacts: ${error.message}`); process.exit(1); }
  for (const c of data) known.set(String(c.email).toLowerCase(), c.id);
  if (data.length < 1000) break;
}
const { data: entries } = await db.from('contact_list_members').select('contact_id, position, session').eq('list_id', list.id);
const onList = new Set((entries ?? []).filter((e) => e.position === 'President' && e.session == null).map((e) => e.contact_id));

const toCreate = unique.filter((p) => !known.has(p.email));
const toAdd = unique.filter((p) => !known.has(p.email) || !onList.has(known.get(p.email)));
for (const p of unique) {
  const status = !known.has(p.email) ? 'new contact, added to the list' : onList.has(known.get(p.email)) ? 'already on the list' : 'in contacts, added to the list';
  console.log(`  ${p.fellowship}: ${status}${p.source === 'fellowship email' ? ' (fellowship email)' : ''}`);
}
console.log(`[presidents] ${toCreate.length} new contacts, ${toAdd.length} to add to “${list.name}”.`);
if (!apply) {
  console.log('[presidents] Dry run: nothing was changed. Run again with --apply to copy.');
  process.exit(0);
}

// 3. Write.
if (toCreate.length) {
  const { data, error } = await db.from('contacts').insert(toCreate.map((p) => ({ full_name: p.full_name, email: p.email, fellowship: p.fellowship }))).select('id, email');
  if (error) { console.error(`[presidents] Couldn’t add contacts: ${error.message}`); process.exit(1); }
  for (const c of data) known.set(String(c.email).toLowerCase(), c.id);
}
if (toAdd.length) {
  const { error } = await db.from('contact_list_members').insert(toAdd.map((p) => ({ contact_id: known.get(p.email), list_id: list.id, position: 'President', is_current: true })));
  if (error) { console.error(`[presidents] Couldn’t add them to the list: ${error.message}`); process.exit(1); }
}
console.log(`[presidents] Done: ${toCreate.length} contacts created, ${toAdd.length} added to “${list.name}”. Sanity was not changed.`);
