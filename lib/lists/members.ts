import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { checkContact, clean, LIMITS, type ContactInput } from '@/lib/contacts/fields';
import { audit, describe } from './audit';
import { HOUSEHOLD } from './catalog';
import { fellowshipLabel, listBySlug, MEMBER_FIELDS, type ListContext, type RawMember } from './data';
import { ruleFor, seatKey, type ListRule } from './rules';
import { tidyFirstName } from '@/lib/newsletter/greeting';

/**
 * Adding and changing list entries. Each seat rule is checked here before anything is saved, so an executive
 * gets a plain choice ("RCF already has a President for 2026/2027: Tolu Ade") instead of an error; the
 * database's unique index (migration 0009) is the backstop. Replacing someone in a seat removes only that
 * entry: they stay in contacts and on every other list.
 */

export type EntryInput = {
  sessionId?: string | null;
  fellowshipId?: string | null;
  fellowshipName?: string | null;
  officeId?: string | null;
  unitId?: string | null;
  position?: string | null;
  /** School Officials and Fathers of the Land only (others take current/past from the session). */
  isCurrent?: boolean;
};

export type Holder = { memberId: string; contactId: string; name: string };
export type SaveResult =
  | { ok: true; memberId: string; message: string }
  | { ok: false; error: string; fields?: Record<string, string> }
  | { ok: false; clash: Holder; seat: string };

const fail = (error: string, fields?: Record<string, string>): SaveResult => ({ ok: false, error, fields });

/** The entry's columns from what was chosen, checked against the list's rule. */
export function entryRow(ctx: ListContext, rule: ListRule, input: EntryInput): { row?: Record<string, unknown>; fields?: Record<string, string>; label: string } {
  const fields: Record<string, string> = {};
  const session = input.sessionId ? ctx.sessions.find((s) => s.id === input.sessionId) : null;
  const office = input.officeId ? ctx.offices.find((o) => o.id === input.officeId) : null;
  const unit = input.unitId ? ctx.units.find((u) => u.id === input.unitId) : null;
  const typedFellowship = String(input.fellowshipName ?? '').trim().replace(/\s+/g, ' ');
  const normalizedTyped = typedFellowship.toLocaleLowerCase('en-NG').replace(/(^|\s|-|’|')([a-z])/g, (_, prefix: string, letter: string) => prefix + letter.toLocaleUpperCase('en-NG'));
  const knownByName = normalizedTyped ? ctx.fellowships.find((f) => f.name.localeCompare(normalizedTyped, undefined, { sensitivity: 'base' }) === 0) : null;
  const fellowship = input.fellowshipId === HOUSEHOLD.id ? HOUSEHOLD : input.fellowshipId ? ctx.fellowships.find((f) => f.id === input.fellowshipId) : knownByName ?? null;
  if (rule.usesSession && rule.seatBy && !session) fields.session = 'Choose the session.';
  if (rule.usesSession && !rule.seatBy && input.sessionId && !session) fields.session = 'That session doesn’t exist.';
  if (rule.seatBy === 'fellowship' && !fellowship) fields.fellowship = 'Choose the fellowship.';
  if (rule.seatBy === 'office' && !office) fields.office = 'Choose the office.';
  if (rule.seatBy === 'unit' && !unit) fields.unit = 'Choose the unit.';
  const typed = clean(input.position, LIMITS.position);
  if (rule.seatBy === 'position' && !typed) fields.position = 'Write the position, e.g. Vice-Chancellor.';
  if (Object.keys(fields).length) return { fields, label: '' };

  const position = rule.fixedPosition ?? office?.name ?? (unit ? `Assistant Coordinator, ${unit.name}` : typed);
  const fellowshipName = fellowship
    ? fellowship.id === HOUSEHOLD.id ? HOUSEHOLD.name : ctx.aliases.find((a) => a.fellowship_id === fellowship.id)?.fellowship_name ?? fellowship.name
    : normalizedTyped || null;
  const row = {
    session_id: rule.usesSession ? session?.id ?? null : null,
    session: rule.usesSession ? session?.label ?? null : null,
    fellowship_id: rule.usesFellowship ? fellowship?.id ?? null : null,
    fellowship_name: rule.usesFellowship ? fellowshipName : null,
    office_id: rule.seatBy === 'office' ? office!.id : null,
    unit_id: rule.seatBy === 'unit' ? unit!.id : null,
    position,
    ...(rule.ownCurrentFlag || !rule.seatBy ? { is_current: input.isCurrent ?? true } : {}),
  };
  const where = rule.seatBy === 'fellowship' ? fellowshipLabel(ctx, fellowship?.id ?? null, fellowshipName) : null;
  return { row, label: [rule.slug === 'jccf-unit-assistants' ? `${unit?.name} unit` : position, where, session?.label].filter(Boolean).join(', ') };
}

/** Who holds this seat now (a live entry of someone not deleted), if anyone. */
export async function holderOf(sb: SupabaseClient, listId: string, seat: string | null, except?: string): Promise<Holder | null> {
  if (!seat) return null;
  const { data, error } = await sb.from('contact_list_members').select('id, contact_id').eq('list_id', listId).eq('seat', seat).is('deleted_at', null);
  if (error) throw new Error(error.message);
  const hit = (data ?? []).find((m) => m.id !== except);
  if (!hit) return null;
  const { data: p } = await sb.from('contacts').select('full_name').eq('id', hit.contact_id).maybeSingle();
  return { memberId: hit.id, contactId: hit.contact_id, name: p?.full_name ?? 'someone' };
}

/** Take someone out of a seat for a replacement: only that entry, recorded in the history. */
export async function vacate(sb: SupabaseClient, actor: string, slug: string, holder: Holder, label: string, byName: string) {
  const { error } = await sb.from('contact_list_members').update({ deleted_at: new Date().toISOString(), deleted_by: actor }).eq('id', holder.memberId).is('deleted_at', null);
  if (error) throw new Error(error.message);
  await audit(sb, actor, [{
    action: 'replaced in seat', list_slug: slug, contact_id: holder.contactId, member_id: holder.memberId,
    summary: `Replaced ${holder.name} with ${byName} (${label})`, before: { full_name: holder.name, seat: label }, after: { full_name: byName },
  }]);
}

/**
 * Add a person to a list: someone already in contacts (`contactId`) or someone new (`person`).
 * `replace`: the executive chose to replace whoever holds the seat. Without it, a filled seat comes back as a clash.
 */
export async function addEntry(sb: SupabaseClient, ctx: ListContext, actor: string, slug: string, who: { contactId?: string; person?: Record<string, unknown> }, input: EntryInput, replace = false): Promise<SaveResult> {
  const rule = ruleFor(slug);
  const list = listBySlug(ctx, slug);
  if (!rule || !list) return fail('That list doesn’t exist.');
  const built = entryRow(ctx, rule, input);
  if (!built.row) return fail('Please fill in the highlighted fields.', built.fields);

  // Who: someone already in contacts, or a new person (checked, not saved until the seat is clear).
  let contactId = who.contactId ?? null;
  let name = '';
  let newPerson: (ContactInput & { title: string | null; greeting_name: string | null }) | null = null;
  if (contactId) {
    const { data } = await sb.from('contacts').select('id, full_name, deleted_at').eq('id', contactId).maybeSingle();
    if (!data || data.deleted_at) return fail('That person isn’t in contacts (they may be in Recently deleted).');
    name = data.full_name;
  } else {
    const checked = checkContact(who.person ?? {});
    if (!checked.ok) return fail('Please fill in the highlighted fields.', checked.fields);
    newPerson = { ...checked.value, title: clean(who.person?.title, 40), greeting_name: tidyFirstName(who.person?.greeting_name) };
    name = newPerson.full_name;
  }

  const seat = seatKey(slug, { ...built.row, is_current: (built.row.is_current as boolean | undefined) ?? true } as Parameters<typeof seatKey>[1]);
  const holder = await holderOf(sb, list.id, seat);
  if (holder && contactId && holder.contactId === contactId) return fail(`${name} is already in this seat (${built.label}).`);
  if (holder && !replace) return { ok: false, clash: holder, seat: built.label };

  if (newPerson) {
    const { data, error } = await sb.from('contacts').insert(newPerson).select('id').single();
    if (error) {
      return error.code === '23505'
        ? fail('Someone in contacts already has this email. Choose “Someone already in contacts”, or check Recently deleted.', { email: 'Already in contacts.' })
        : fail(`Couldn’t save them: ${error.message}`);
    }
    contactId = data.id as string;
  }
  if (holder) await vacate(sb, actor, slug, holder, built.label, name);

  const { data, error } = await sb.from('contact_list_members').insert({ contact_id: contactId, list_id: list.id, ...built.row }).select('id').single();
  if (error) {
    if (error.code === '23505') return fail(seat ? 'Someone else took this seat a moment ago. Reload and try again.' : `${name} is already on this list that way.`);
    return fail(`Couldn’t add them: ${error.message}`);
  }
  await audit(sb, actor, [{
    action: 'added', list_slug: slug, contact_id: contactId, member_id: data.id,
    summary: `Added ${describe(name, [built.label])} to ${list.name}`, after: { full_name: name, ...built.row },
  }]);
  return { ok: true, memberId: data.id, message: `Added ${name} to ${list.name}.` };
}

/** Change an entry's session, fellowship, office, unit, position or current/past. */
export async function changeEntry(sb: SupabaseClient, ctx: ListContext, actor: string, memberId: string, input: EntryInput, replace = false): Promise<SaveResult> {
  const { data: m, error } = await sb.from('contact_list_members').select(MEMBER_FIELDS).eq('id', memberId).maybeSingle();
  if (error || !m || (m as RawMember).deleted_at) return fail('That entry doesn’t exist any more.');
  const before = m as RawMember;
  const list = ctx.lists.find((l) => l.id === before.list_id);
  const rule = list ? ruleFor(list.slug) : null;
  if (!list || !rule) return fail('That list doesn’t exist.');
  const built = entryRow(ctx, rule, input);
  if (!built.row) return fail('Please fill in the highlighted fields.', built.fields);
  const { data: p } = await sb.from('contacts').select('full_name').eq('id', before.contact_id).maybeSingle();
  const name = p?.full_name ?? 'This person';

  const seat = seatKey(list.slug, { ...built.row, is_current: (built.row.is_current as boolean | undefined) ?? before.is_current } as Parameters<typeof seatKey>[1]);
  const holder = await holderOf(sb, list.id, seat, memberId);
  if (holder && holder.contactId === before.contact_id) return fail(`${name} already has that seat in another entry.`);
  if (holder && !replace) return { ok: false, clash: holder, seat: built.label };
  if (holder) await vacate(sb, actor, list.slug, holder, built.label, name);

  const { error: e } = await sb.from('contact_list_members').update(built.row).eq('id', memberId);
  if (e) return fail(e.code === '23505' ? 'That seat or entry is already taken.' : `Couldn’t save: ${e.message}`);
  await audit(sb, actor, [{
    action: 'changed', list_slug: list.slug, contact_id: before.contact_id, member_id: memberId,
    summary: `Changed ${name} on ${list.name} to ${built.label || 'no position'}`,
    before: { position: before.position, session: before.session, fellowship: before.fellowship_name, is_current: before.is_current }, after: built.row,
  }]);
  return { ok: true, memberId, message: 'Saved.' };
}

/** What “Change selected” sets on every ticked entry. A field left out stays as each entry has it. */
export type BulkChange = { sessionId?: string | null; fellowshipId?: string | null; fellowshipName?: string | null; position?: string | null; isCurrent?: boolean };
export type BulkResult = { changed: number; unchanged: number; skipped: { name: string; why: string }[] };

/**
 * “Change selected”: the same change on many entries, each checked like a single change. Nobody is ever
 * replaced: an entry whose new seat is taken (by someone not in the selection, or by another ticked person
 * moved there first) is skipped and named, so the executive can settle it with Change.
 */
export async function changeEntries(sb: SupabaseClient, ctx: ListContext, actor: string, memberIds: string[], change: BulkChange): Promise<BulkResult> {
  const out: BulkResult = { changed: 0, unchanged: 0, skipped: [] };
  const rows: RawMember[] = [];
  for (let i = 0; i < memberIds.length; i += 100) {
    const { data, error } = await sb.from('contact_list_members').select(MEMBER_FIELDS).in('id', memberIds.slice(i, i + 100)).is('deleted_at', null);
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as RawMember[]));
  }
  const names = new Map<string, string>();
  const contacts = [...new Set(rows.map((r) => r.contact_id))];
  for (let i = 0; i < contacts.length; i += 100) {
    const { data } = await sb.from('contacts').select('id, full_name').in('id', contacts.slice(i, i + 100));
    for (const c of data ?? []) names.set(c.id, c.full_name);
  }
  for (const m of rows) {
    const input: EntryInput = {
      sessionId: 'sessionId' in change ? change.sessionId : m.session_id,
      fellowshipId: 'fellowshipId' in change ? change.fellowshipId : m.fellowship_id,
      fellowshipName: 'fellowshipName' in change ? change.fellowshipName : m.fellowship_name,
      officeId: m.office_id,
      unitId: m.unit_id,
      position: 'position' in change ? change.position : m.position,
      isCurrent: 'isCurrent' in change ? change.isCurrent : m.is_current,
    };
    const same = input.sessionId === m.session_id && input.fellowshipId === m.fellowship_id
      && (input.position ?? null) === (m.position ?? null) && input.isCurrent === m.is_current;
    if (same) { out.unchanged++; continue; }
    const name = names.get(m.contact_id) ?? 'Someone';
    const res = await changeEntry(sb, ctx, actor, m.id, input, false);
    if (res.ok) out.changed++;
    else if ('clash' in res) out.skipped.push({ name, why: `${res.seat} is already held by ${res.clash.name}` });
    else out.skipped.push({ name, why: res.fields ? Object.values(res.fields)[0] : res.error });
  }
  return out;
}

/**
 * "Copy to Alumni": the chosen entries go on the Alumni list with the position they held, their session and
 * fellowship. Entries already on Alumni the same way are skipped.
 */
export async function copyToAlumni(sb: SupabaseClient, ctx: ListContext, actor: string, memberIds: string[]): Promise<{ copied: number; already: number }> {
  const alumni = listBySlug(ctx, 'alumni');
  if (!alumni || !memberIds.length) return { copied: 0, already: 0 };
  const chosen: RawMember[] = [];
  for (let i = 0; i < memberIds.length; i += 100) {
    const { data, error } = await sb.from('contact_list_members').select(MEMBER_FIELDS).in('id', memberIds.slice(i, i + 100)).is('deleted_at', null);
    if (error) throw new Error(error.message);
    chosen.push(...((data ?? []) as RawMember[]).filter((m) => m.list_id !== alumni.id));
  }
  const key = (c: string, pos: string | null, s: string | null) => `${c}|${(pos ?? '').toLowerCase()}|${s ?? ''}`;
  // Household Executives hold an office and Unit Assistants a unit, not a typed position: Alumni gets it in words.
  const office = new Map(ctx.offices.map((o) => [o.id, o.name]));
  const unit = new Map(ctx.units.map((u) => [u.id, u.name]));
  const positionOf = (m: RawMember) =>
    m.position?.trim() || (m.office_id && office.has(m.office_id) ? `Household ${office.get(m.office_id)}` : null)
    || (m.unit_id && unit.has(m.unit_id) ? `${unit.get(m.unit_id)} Unit Assistant` : null);
  const have = new Set<string>();
  const contacts = [...new Set(chosen.map((m) => m.contact_id))];
  for (let i = 0; i < contacts.length; i += 100) {
    const { data } = await sb.from('contact_list_members').select('contact_id, position, session').eq('list_id', alumni.id).in('contact_id', contacts.slice(i, i + 100)).is('deleted_at', null);
    for (const r of data ?? []) have.add(key(r.contact_id, r.position, r.session));
  }
  const fresh = new Map<string, Record<string, unknown>>();
  for (const m of chosen) {
    const position = positionOf(m);
    const k = key(m.contact_id, position, m.session);
    if (have.has(k) || fresh.has(k)) continue;
    fresh.set(k, {
      contact_id: m.contact_id, list_id: alumni.id, position, session: m.session, session_id: m.session_id,
      fellowship_id: m.fellowship_id, fellowship_name: m.fellowship_name, is_current: true,
    });
  }
  const rows = [...fresh.values()];
  if (rows.length) {
    const { error } = await sb.from('contact_list_members').insert(rows);
    if (error) throw new Error(error.message);
    await audit(sb, actor, [{ action: 'added', list_slug: 'alumni', summary: `Copied ${rows.length} ${rows.length === 1 ? 'person' : 'people'} to Alumni with their positions`, after: { count: rows.length } }]);
  }
  return { copied: rows.length, already: chosen.length - rows.length };
}
