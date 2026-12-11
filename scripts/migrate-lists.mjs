/**
 * npm run migrate:lists            → dry run: shows what would be created, changes nothing
 * npm run migrate:lists -- --apply → writes
 * Add --skip-photos to leave photos in Sanity (they can be added later in the admin).
 *
 * Moves the Leadership data out of Sanity into the contact lists (migration 0009 must be in):
 *  1. Each Sanity "executive generation" becomes a session (generation number, name, session years, theme).
 *     If Sanity has none, the current session the site already uses (29th, 2026/2027) is created.
 *     The current session is only set when there isn't one yet; an existing current session is never changed.
 *  2. Existing list entries with a typed session ("2026/27") and fellowship are linked to the sessions and
 *     fellowships (public.link_member_sessions / link_member_names). Anything unknown is left for
 *     Admin → Contact lists → Needs your attention.
 *  3. Each officer becomes a Household Executive in that session: matched to someone already in contacts by
 *     name (a new contact is created if nobody has that name), office and fellowship matched by name.
 *     A seat that someone else already fills is left alone and reported.
 *  4. Photos are copied from Sanity to Cloudinary (signed upload, folder jccf/leadership).
 *
 * Nothing is deleted, in Supabase or Sanity. Safe to run again: whatever is already there is skipped.
 * Needs NEXT_PUBLIC_SANITY_PROJECT_ID, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY (or
 * SUPABASE_SERVICE_ROLE_KEY) and, for photos, NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and
 * CLOUDINARY_API_SECRET (from .env.local). Prints offices and names only (both public on the site).
 */
import { createClient as sanityClient } from '@sanity/client';
import { createClient } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';
import { FELLOWSHIPS, matchFellowship, matchNamed, nameKey } from '../lib/lists/catalog.ts';
import { normaliseSession } from '../lib/lists/sessions.ts';

export const CURRENT = { number: 29, session: '2026/2027' };
const ACTOR = 'npm run migrate:lists';

/**
 * Which sessions to create. `existing`: sessions already in Supabase. Never changes which one is current;
 * if none is current yet, the Sanity generation marked current (else the newest) becomes current.
 */
export function planSessions(generations, existing) {
  const gens = generations.length ? generations : [{ number: CURRENT.number, session: CURRENT.session, isCurrent: true, members: [], fallback: true }];
  const haveNumber = new Set(existing.map((s) => s.generation_number));
  const haveLabel = new Map(existing.map((s) => [s.label, s.generation_number]));
  const hasCurrent = existing.some((s) => s.is_current);
  const create = [];
  const notes = [];
  for (const g of gens) {
    if (haveNumber.has(g.number)) continue;
    const years = normaliseSession(g.session);
    if (!years) { notes.push(`${g.number}: no session years in Sanity ("${g.session ?? ''}"); add the session in the admin, then run this again.`); continue; }
    if (haveLabel.has(years.label)) { notes.push(`${g.number}: session ${years.label} already belongs to generation ${haveLabel.get(years.label)}; left alone.`); continue; }
    haveLabel.set(years.label, g.number);
    create.push({ generation_number: g.number, generation_name: g.name || null, theme: g.theme || null, start_year: years.start, end_year: years.end, is_current: false, _label: years.label, _fallback: !!g.fallback });
  }
  if (!hasCurrent && create.length) {
    const wanted = gens.find((g) => g.isCurrent)?.number;
    const pick = create.find((c) => c.generation_number === wanted) ?? [...create].sort((a, b) => b.generation_number - a.generation_number)[0];
    pick.is_current = true;
  }
  return { create, notes, gens };
}

/** Someone in contacts with exactly this name (case and spacing ignored): one match, none, or several. */
export function findByName(contacts, fullName) {
  const k = nameKey(fullName);
  const hits = contacts.filter((c) => !c.deleted_at && nameKey(c.full_name) === k);
  return hits.length === 1 ? { one: hits[0] } : hits.length ? { several: hits.length } : { none: true };
}

async function all(q) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await q().range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

/** Upload a photo to Cloudinary from its Sanity URL (signed; the secret stays on this computer). */
async function copyPhoto(url, publicId) {
  const cloud = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  const key = process.env.CLOUDINARY_API_KEY;
  const secret = process.env.CLOUDINARY_API_SECRET;
  if (!cloud || !key || !secret) return null;
  const params = { folder: 'jccf/leadership', overwrite: 'false', public_id: publicId, timestamp: String(Math.floor(Date.now() / 1000)) };
  const signature = createHash('sha1').update(Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join('&') + secret).digest('hex');
  const body = new FormData();
  for (const [k, v] of Object.entries({ ...params, api_key: key, signature, file: url })) body.append(k, v);
  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/image/upload`, { method: 'POST', body });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.secure_url) throw new Error(json.error?.message ?? `Cloudinary answered ${res.status}`);
  return { photo_public_id: json.public_id, photo_url: json.secure_url };
}

async function main() {
  const apply = process.argv.includes('--apply');
  const photos = !process.argv.includes('--skip-photos');
  const env = (k) => process.env[k];
  const missing = ['NEXT_PUBLIC_SUPABASE_URL'].filter((k) => !env(k));
  if (!env('SUPABASE_SECRET_KEY') && !env('SUPABASE_SERVICE_ROLE_KEY')) missing.push('SUPABASE_SECRET_KEY');
  if (missing.length) { console.error(`[lists] Needs ${missing.join(', ')}. Nothing was changed.`); process.exit(1); }

  const db = createClient(env('NEXT_PUBLIC_SUPABASE_URL'), env('SUPABASE_SECRET_KEY') || env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
  if ((await db.from('sessions').select('id').limit(1)).error) {
    console.error('[lists] Migration 0009 isn’t in this Supabase project yet (SETUP.md §4). Nothing was changed.');
    process.exit(1);
  }

  let generations = [];
  let fellowships = FELLOWSHIPS.map((f) => ({ id: f.id, name: f.name, short: f.short }));
  if (env('NEXT_PUBLIC_SANITY_PROJECT_ID')) {
    const sanity = sanityClient({
      projectId: env('NEXT_PUBLIC_SANITY_PROJECT_ID'), dataset: env('NEXT_PUBLIC_SANITY_DATASET') || 'production',
      apiVersion: '2025-10-01', token: env('SANITY_API_WRITE_TOKEN') || env('SANITY_API_READ_TOKEN') || undefined, useCdn: false, perspective: 'published',
    });
    const data = await sanity.fetch(`{
      "generations": *[_type == "executiveGeneration" && defined(number)] | order(number desc){
        number, name, session, theme, "isCurrent": coalesce(isCurrent, false),
        "members": coalesce(members[defined(office) && defined(fullName)]{ office, fullName, fellowship, "photo": photo.asset->url }, []) },
      "fellowships": *[_type == "fellowship" && !(_id in path("drafts.**"))]{ _id, name, shortName }
    }`);
    generations = data.generations ?? [];
    if (data.fellowships?.length) fellowships = data.fellowships.map((f) => ({ id: f._id, name: f.name, short: f.shortName }));
  } else {
    console.log('[lists] Sanity isn’t configured here: only the current session will be created.');
  }

  const [sessions, offices, aliases, lists, contacts] = await Promise.all([
    all(() => db.from('sessions').select('id, generation_number, label, is_current').order('id')),
    all(() => db.from('household_offices').select('id, name, aliases, sort_order').order('sort_order')),
    all(() => db.from('fellowship_aliases').select('alias, fellowship_id, fellowship_name').order('id')),
    all(() => db.from('contact_lists').select('id, slug').order('id')),
    all(() => db.from('contacts').select('id, full_name, deleted_at').order('id')),
  ]);
  const hxList = lists.find((l) => l.slug === 'household-executives');
  const plan = planSessions(generations, sessions);

  console.log(`[lists] ${generations.length} generation${generations.length === 1 ? '' : 's'} in Sanity, ${sessions.length} session${sessions.length === 1 ? '' : 's'} in the lists.${apply ? '' : ' Dry run: nothing will change.'}`);
  for (const c of plan.create) console.log(`  create session: ${c.generation_number} · ${c._label}${c.generation_name ? ` · ${c.generation_name}` : ''}${c.is_current ? ' · current' : ''}${c._fallback ? ' (Sanity has no generations: the site’s current session)' : ''}`);
  for (const n of plan.notes) console.log(`  note: ${n}`);

  let created = sessions;
  if (apply && plan.create.length) {
    const { data, error } = await db.from('sessions').insert(plan.create.map(({ _label, _fallback, ...s }) => s)).select('id, generation_number, label, is_current');
    if (error) throw new Error(`Couldn’t create the sessions: ${error.message}`);
    created = [...sessions, ...(data ?? [])];
  } else {
    created = [...sessions, ...plan.create.map((c) => ({ id: `new-${c.generation_number}`, generation_number: c.generation_number, label: c._label, is_current: c.is_current }))];
  }

  if (apply) {
    const s = await db.rpc('link_member_sessions');
    const n = await db.rpc('link_member_names');
    if (s.error || n.error) throw new Error((s.error ?? n.error).message);
    console.log(`  linked ${s.data} existing entr${s.data === 1 ? 'y' : 'ies'} to their session and ${n.data} to their fellowship, office or unit.`);
  } else {
    console.log('  then: link existing entries to their sessions, fellowships, offices and units (the rest show under Needs your attention).');
  }

  // Officers → Household Executives
  const existingHx = await all(() => db.from('contact_list_members').select('id, contact_id, session_id, office_id, photo_url').eq('list_id', hxList.id).is('deleted_at', null).order('id'));
  const counts = { added: 0, newPeople: 0, already: 0, skipped: 0, photos: 0 };
  for (const g of plan.gens) {
    const session = created.find((s) => s.generation_number === g.number);
    if (!session) continue;
    for (const m of g.members ?? []) {
      const office = matchNamed(m.office, offices);
      if (!office) { console.log(`  skip ${g.number}: ${m.office}: ${m.fullName} (office not recognised; add it in the admin)`); counts.skipped++; continue; }
      const who = findByName(contacts, m.fullName);
      if (who.several) { console.log(`  skip ${g.number}: ${office.name}: ${m.fullName} (${who.several} people in contacts have this name; add them in the admin)`); counts.skipped++; continue; }
      const inSeat = existingHx.find((e) => e.session_id === session.id && e.office_id === office.id);
      if (inSeat && who.one && inSeat.contact_id === who.one.id) { counts.already++; continue; }
      if (inSeat) { console.log(`  skip ${g.number}: ${office.name}: ${m.fullName} (someone else already holds this office in the lists; left alone)`); counts.skipped++; continue; }
      const f = m.fellowship ? matchFellowship(m.fellowship, fellowships, aliases) : null;
      console.log(`  + ${g.number}: ${office.name}: ${m.fullName}${who.none ? ' (new contact)' : ''}${f ? `, ${f.short || f.name}` : m.fellowship ? `, fellowship "${m.fellowship}" not recognised` : ''}${m.photo && photos ? ', photo' : ''}`);
      counts.added++;
      if (who.none) counts.newPeople++;
      if (!apply) { if (m.photo && photos) counts.photos++; continue; }

      let contactId = who.one?.id;
      if (!contactId) {
        const { data, error } = await db.from('contacts').insert({ full_name: m.fullName.trim(), fellowship: m.fellowship ?? null }).select('id').single();
        if (error) throw new Error(`Couldn’t add ${m.fullName}: ${error.message}`);
        contactId = data.id;
        contacts.push({ id: contactId, full_name: m.fullName, deleted_at: null });
      }
      let photo = null;
      if (m.photo && photos) {
        try {
          photo = await copyPhoto(`${m.photo}?w=1200&fm=jpg`, `g${g.number}-${nameKey(office.name).replace(/ /g, '-')}`);
          if (photo) counts.photos++;
        } catch (e) { console.log(`    photo not copied: ${e.message}`); }
      }
      const row = {
        contact_id: contactId, list_id: hxList.id, session_id: session.id, office_id: office.id, position: office.name,
        fellowship_id: f?.id ?? null, fellowship_name: f ? (aliases.find((a) => a.fellowship_id === f.id)?.fellowship_name ?? f.name) : null,
        ...(photo ?? {}),
      };
      const { data: added, error } = await db.from('contact_list_members').insert(row).select('id').single();
      if (error) { console.log(`    not added: ${error.message}`); continue; }
      existingHx.push({ id: added.id, contact_id: contactId, session_id: session.id, office_id: office.id });
      await db.from('audit_log').insert({
        actor: ACTOR, action: 'imported', list_slug: 'household-executives', contact_id: contactId, member_id: added.id,
        summary: `Copied from Sanity: ${m.fullName} (${office.name}, ${session.label})`, after: { full_name: m.fullName, office: office.name, session: session.label },
      });
    }
  }
  console.log(`[lists] Officers: ${counts.added} to add (${counts.newPeople} new to contacts, ${counts.photos} photo${counts.photos === 1 ? '' : 's'}), ${counts.already} already there, ${counts.skipped} skipped.`);
  if (photos && counts.photos && !env('CLOUDINARY_API_SECRET')) console.log('[lists] Cloudinary isn’t configured: photos won’t be copied. Add them in the admin later.');
  if (!apply) console.log('[lists] Dry run only. Run again with --apply to write.');
}

if (process.argv[1]?.endsWith('migrate-lists.mjs')) {
  main().catch((e) => {
    console.error(`[lists] Stopped: ${e.message}. Anything written before this stays; running it again skips it.`);
    process.exit(1);
  });
}
