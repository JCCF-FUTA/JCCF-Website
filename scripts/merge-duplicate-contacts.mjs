/**
 * npm run merge:duplicates            → dry run: shows what would change, changes nothing
 * npm run merge:duplicates -- --apply → moves the copies to Recently deleted
 *
 * Finds people in contacts who are a leftover copy of someone else: no email, no phone and on no list, with
 * the same birthday as exactly one other person and the same name, or two name words in common
 * ("Orijagbemila E. Oluwatukesi" and "Orijagbemila Oluwatukesi Eliezer"). They came from an import that
 * couldn't match people without an email (fixed in lib/lists/import.ts).
 *
 * For each copy: anything the kept person is missing (title, notes, fellowship) is copied across, then the
 * copy goes to Recently deleted, where it can be restored for 30 days. Nobody with an email, a phone or a
 * place on a list is ever touched, and a copy that could be more than one person is left alone and listed.
 * Safe to run again. Prints names and birthdays only (already shown in the backoffice), never emails or phones.
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY (from .env.local if present).
 */
import { createClient } from '@supabase/supabase-js';
import { looksAlike } from '../lib/contacts/import.ts';

const apply = process.argv.includes('--apply');
const ACTOR = 'Duplicate clean-up';
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !secret) {
  console.error('[duplicates] Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY. Nothing was changed.');
  process.exit(1);
}
const db = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });

async function all(query) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await query().range(from, from + 999);
    if (error) { console.error(`[duplicates] Couldn’t read: ${error.message}. Nothing was changed.`); process.exit(1); }
    out.push(...data);
    if (data.length < 1000) return out;
  }
}

const people = await all(() => db.from('contacts').select('id, full_name, title, email, phone, fellowship, notes, birthday_day, birthday_month').is('deleted_at', null).order('id'));
const entries = await all(() => db.from('contact_list_members').select('contact_id').is('deleted_at', null).order('id'));
const listed = new Set(entries.map((e) => e.contact_id));

const blank = (v) => v == null || String(v).trim() === '';
const isCopy = (p) => blank(p.email) && blank(p.phone) && !listed.has(p.id) && p.birthday_day;
const date = (p) => `${p.birthday_day}/${p.birthday_month}`;

const merges = [];
const unsure = [];
for (const copy of people.filter(isCopy)) {
  const keep = people.filter((o) => o.id !== copy.id && !isCopy(o) && looksAlike(copy, o));
  if (keep.length === 1) merges.push({ copy, keep: keep[0] });
  else if (keep.length > 1) unsure.push({ copy, keep });
}
const left = people.filter(isCopy).length - merges.length - unsure.length;

console.log(`[duplicates] ${people.length} people in contacts. ${merges.length} leftover ${merges.length === 1 ? 'copy' : 'copies'} to move to Recently deleted:`);
for (const { copy, keep } of merges) console.log(`  ${copy.full_name} (${date(copy)}) → copy of ${keep.full_name}`);
for (const { copy, keep } of unsure) console.log(`  LEFT ALONE: ${copy.full_name} (${date(copy)}) could be ${keep.map((k) => k.full_name).join(' or ')}`);
if (left) console.log(`[duplicates] ${left} other ${left === 1 ? 'person has' : 'people have'} no email, phone or list but no likely match: left alone.`);

if (!apply) {
  console.log(merges.length ? '\n[duplicates] Dry run: nothing was changed. Add --apply to do it.' : '\n[duplicates] Nothing to do.');
  process.exit(0);
}

let done = 0;
for (const { copy, keep } of merges) {
  // Details only the copy has go to the person kept (never over something they already have).
  const fill = {};
  for (const k of ['title', 'fellowship', 'notes']) if (blank(keep[k]) && !blank(copy[k])) fill[k] = copy[k];
  if (Object.keys(fill).length) {
    const { error } = await db.from('contacts').update(fill).eq('id', keep.id);
    if (error) { console.error(`  ${copy.full_name}: couldn’t update ${keep.full_name} (${error.message}). Skipped.`); continue; }
  }
  const at = new Date().toISOString();
  const { data, error } = await db.from('contacts').update({ deleted_at: at, deleted_by: ACTOR })
    .eq('id', copy.id).is('deleted_at', null).is('email', null).select('id');
  if (error) { console.error(`  ${copy.full_name}: couldn’t move to Recently deleted (${error.message}).`); continue; }
  if (!data?.length) continue; // Changed since it was read: left alone.
  await db.from('audit_log').insert({
    actor: ACTOR, action: 'deleted', contact_id: copy.id,
    summary: `Deleted ${copy.full_name}: a leftover copy of ${keep.full_name} (same birthday; no email, phone or list)`,
    before: { full_name: copy.full_name, birthday: date(copy) }, after: { kept: keep.full_name, filled_in: Object.keys(fill) },
  });
  done += 1;
}
console.log(`\n[duplicates] Moved ${done} of ${merges.length} to Recently deleted. Restore any from the backoffice within 30 days.`);
