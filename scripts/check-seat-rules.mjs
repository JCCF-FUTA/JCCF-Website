/**
 * npm run check:seats → lists contact-list entries that break a seat rule. Reads only; changes nothing.
 *
 * Run it before migration 0009 (it works out each entry's seat from the typed session, fellowship and
 * position, the way the migration will) and any time after (it asks the database). Seat rules:
 *   Committee of Presidents / General Secretaries: one per fellowship per session
 *   Household Executives: one per office per session · JCCF Unit Assistants: one per unit per session
 *   School Officials: one current holder per position
 * Also counts entries the migration can't match yet (unknown session, fellowship, office or unit):
 * those show in Admin → Contact lists → Needs your attention.
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY), from .env.local.
 * Prints names and positions so the cases can be found; it never prints emails, phones or birthdays.
 */
import { createClient } from '@supabase/supabase-js';
import { FELLOWSHIPS, HOUSEHOLD, matchFellowship, matchNamed, OFFICES, seedAliases, UNITS } from '../lib/lists/catalog.ts';
import { normaliseSession } from '../lib/lists/sessions.ts';

const LISTS = {
  'committee-of-presidents': { by: 'fellowship', name: 'Committee of Presidents' },
  'committee-of-general-secretaries': { by: 'fellowship', name: 'Committee of General Secretaries' },
  'household-executives': { by: 'office', name: 'Household Executives' },
  'jccf-unit-assistants': { by: 'unit', name: 'JCCF Unit Assistants' },
  'school-officials': { by: 'position', name: 'School Officials' },
};

async function all(q) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await q().range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

/** Seat for one entry from its typed values (before 0009). null: no seat or something unmatched. */
export function plannedSeat(slug, m, person) {
  const rule = LISTS[slug];
  if (!rule) return { seat: null };
  if (rule.by === 'position') {
    const p = (m.position ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
    return { seat: m.is_current && p ? `${slug}|${p}` : null, label: m.position };
  }
  const session = normaliseSession(m.session)?.label;
  const missing = [];
  if (!session) missing.push('session');
  let part = null;
  let label = null;
  if (rule.by === 'fellowship') {
    const f = matchFellowship(person?.fellowship, [...FELLOWSHIPS, HOUSEHOLD], seedAliases());
    if (!f) missing.push('fellowship');
    else if (f.id === HOUSEHOLD.id) return { seat: null }; // Household Executive on the committee: no fellowship seat
    else { part = f.id; label = f.short; }
  } else if (rule.by === 'office') {
    const o = matchNamed(m.position, OFFICES);
    if (!o) missing.push('office'); else { part = o.name; label = o.name; }
  } else {
    const raw = String(m.position ?? '').replace(/\b(assistant|coordinator)\b/gi, '').trim();
    const u = matchNamed(raw, UNITS) ?? matchNamed(m.position, UNITS);
    if (!u) missing.push('unit'); else { part = u.name; label = u.name; }
  }
  return missing.length ? { seat: null, missing } : { seat: `${slug}|${session}|${part}`, label: `${label}, ${session}` };
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error('Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local.');
    process.exit(1);
  }
  const db = createClient(url, key, { auth: { persistSession: false } });
  const lists = await all(() => db.from('contact_lists').select('id, slug, name').order('id'));
  const slugOf = new Map(lists.map((l) => [l.id, l.slug]));
  const people = new Map((await all(() => db.from('contacts').select('id, full_name, fellowship').order('id'))).map((p) => [p.id, p]));

  const migrated = !(await db.from('contact_list_members').select('seat').limit(1)).error;
  const groups = new Map();
  const unmatched = new Map();

  if (migrated) {
    const { data, error } = await db.rpc('seat_rule_problems');
    if (error) throw new Error(error.message);
    const members = new Map((await all(() => db.from('contact_list_members')
      .select('id, contact_id, list_id, position, session, session_id, fellowship_id, office_id, unit_id, deleted_at').order('id'))).map((m) => [m.id, m]));
    for (const p of data ?? []) {
      groups.set(p.seat, p.member_ids.map((id) => members.get(id)).filter(Boolean).map((m) => ({ ...m, slug: p.list_slug, label: [m.position, m.session].filter(Boolean).join(', ') })));
    }
    for (const m of members.values()) {
      const slug = slugOf.get(m.list_id);
      const rule = LISTS[slug];
      if (!rule || m.deleted_at || rule.by === 'position') continue;
      const need = { fellowship: 'fellowship_id', office: 'office_id', unit: 'unit_id' }[rule.by];
      if (!m.session_id || !m[need]) unmatched.set(slug, (unmatched.get(slug) ?? 0) + 1);
    }
  } else {
    const members = await all(() => db.from('contact_list_members').select('id, contact_id, list_id, position, session, is_current').order('id'));
    for (const m of members) {
      const slug = slugOf.get(m.list_id);
      const r = plannedSeat(slug, m, people.get(m.contact_id));
      if (r.missing) unmatched.set(slug, (unmatched.get(slug) ?? 0) + 1);
      if (r.seat) groups.set(r.seat, [...(groups.get(r.seat) ?? []), { ...m, slug, label: r.label }]);
    }
    for (const [k, v] of groups) if (v.length < 2) groups.delete(k);
  }

  console.log(migrated ? 'Checked the live seats (migration 0009 is in).' : 'Checked what the seats will be once migration 0009 runs.');
  if (!groups.size) console.log('\nNo seat has more than one person. Every seat rule can be switched on.');
  else {
    console.log(`\n${groups.size} seat${groups.size === 1 ? ' has' : 's have'} more than one person:`);
    for (const v of groups.values()) {
      console.log(`\n  ${LISTS[v[0].slug]?.name ?? v[0].slug}: ${v[0].label ?? ''}`);
      for (const m of v) console.log(`    - ${people.get(m.contact_id)?.full_name ?? 'Someone'}`);
    }
    console.log('\nThe migration leaves those rules off. Resolve these in Admin → Contact lists → Needs your attention, then run 0010_seat_rules.sql.');
  }
  if (unmatched.size) {
    console.log('\nEntries whose session, fellowship, office or unit isn’t matched yet (they have no seat until an executive picks one):');
    for (const [slug, n] of unmatched) console.log(`  ${LISTS[slug]?.name ?? slug}: ${n}`);
  }
}

if (process.argv[1]?.endsWith('check-seat-rules.mjs')) {
  main().catch((e) => {
    console.error(`Check stopped: ${e.message}`);
    process.exit(1);
  });
}
