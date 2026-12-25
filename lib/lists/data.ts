import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { formatBirthday } from '@/lib/contacts/birthday';
import type { ContactList } from '@/lib/contacts/fields';
import { FELLOWSHIPS, HOUSEHOLD, type Alias, type FellowshipRef, type Named } from './catalog';
import { SESSION_COLUMNS, type SessionRow } from './sessions';

/**
 * Reads for the contact lists (migration 0009). Called with the signed-in executive's client, so RLS applies,
 * or with the server client in the daily job. No embedded selects: people and entries are read separately
 * and joined here (the tests' stand-in for Supabase runs the same code).
 * Every read leaves out deleted people and removed entries unless it asks for them.
 */

export type ListContext = {
  lists: ContactList[];
  sessions: SessionRow[];
  offices: Named[];
  units: Named[];
  aliases: Alias[];
  fellowships: FellowshipRef[];
};

export async function pages<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

/** The fixed parts every list screen needs. `fellowships`: from Sanity (lib/lists/fellowships.ts) or the built-in list. */
export async function loadContext(sb: SupabaseClient, fellowships?: FellowshipRef[]): Promise<ListContext> {
  const [lists, sessions, offices, units, aliases] = await Promise.all([
    sb.from('contact_lists').select('id, slug, name, description, sort_order, position_suggestions').order('sort_order'),
    sb.from('sessions').select(SESSION_COLUMNS).order('generation_number', { ascending: false }),
    sb.from('household_offices').select('id, name, aliases, sort_order').order('sort_order'),
    sb.from('units').select('id, name, aliases, sort_order').order('sort_order'),
    pages<Alias>((f, t) => sb.from('fellowship_aliases').select('alias, fellowship_id, fellowship_name').order('alias').range(f, t)),
  ]);
  for (const r of [lists, sessions, offices, units]) if (r.error) throw new Error(r.error.message);
  return {
    lists: (lists.data ?? []) as ContactList[],
    sessions: (sessions.data ?? []) as SessionRow[],
    offices: (offices.data ?? []) as Named[],
    units: (units.data ?? []) as Named[],
    aliases,
    fellowships: fellowships?.length ? fellowships : FELLOWSHIPS.map((f) => ({ id: f.id, name: f.name, short: f.short })),
  };
}

export const currentSession = (ctx: Pick<ListContext, 'sessions'>) => ctx.sessions.find((s) => s.is_current) ?? null;

/** A fellowship's short name to show ("RCF"), from its id; else the name stored with the entry. */
export function fellowshipLabel(ctx: Pick<ListContext, 'fellowships'>, id: string | null, snapshot: string | null) {
  if (id === HOUSEHOLD.id) return HOUSEHOLD.short;
  const f = id ? ctx.fellowships.find((x) => x.id === id) : null;
  return f?.short || f?.name || snapshot || null;
}

/** One entry on a list, with the person, ready for a screen (plain data: it goes to the browser). */
export type Member = {
  id: string;
  contactId: string;
  name: string;
  title: string | null;
  /** “Name to greet them by” (migration 0012). */
  greetingName: string | null;
  email: string | null;
  phone: string | null;
  birthdayDay: number | null;
  birthdayMonth: number | null;
  birthday: string;
  notes: string | null;
  unsubscribed: boolean;
  sessionId: string | null;
  session: string | null;
  generation: number | null;
  generationName: string | null;
  fellowshipId: string | null;
  fellowship: string | null;
  fellowshipName: string | null;
  officeId: string | null;
  office: string | null;
  officeOrder: number;
  unitId: string | null;
  unit: string | null;
  unitOrder: number;
  position: string | null;
  isCurrent: boolean;
  photoUrl: string | null;
  photoPublicId: string | null;
  createdAt: string;
  deletedAt: string | null;
  deletedBy: string | null;
  /** How many lists this person is on (each list once). */
  listCount: number;
};

export const MEMBER_FIELDS = 'id, contact_id, list_id, position, session, session_id, generation_number, generation_name, fellowship_id, fellowship_name, office_id, unit_id, is_current, photo_url, photo_public_id, created_at, deleted_at, deleted_by, seat';
export const PERSON_FIELDS = 'id, full_name, title, greeting_name, email, phone, fellowship, birthday_day, birthday_month, notes, unsubscribed_at, deleted_at, deleted_by';

export type RawMember = {
  id: string; contact_id: string; list_id: string; position: string | null; session: string | null; session_id: string | null;
  generation_number?: number | null; generation_name?: string | null;
  fellowship_id: string | null; fellowship_name: string | null; office_id: string | null; unit_id: string | null;
  is_current: boolean; photo_url: string | null; photo_public_id: string | null; created_at: string;
  deleted_at: string | null; deleted_by: string | null; seat: string | null;
};
export type RawPerson = {
  id: string; full_name: string; title: string | null; greeting_name?: string | null; email: string | null; phone: string | null; fellowship: string | null;
  birthday_day: number | null; birthday_month: number | null; notes: string | null; unsubscribed_at: string | null;
  deleted_at: string | null; deleted_by: string | null;
};

/** People by id, in chunks (ids go in the request URL; they are random ids, never emails). */
export async function peopleById(sb: SupabaseClient, ids: string[]): Promise<Map<string, RawPerson>> {
  const out = new Map<string, RawPerson>();
  const unique = [...new Set(ids)];
  for (let i = 0; i < unique.length; i += 100) {
    const { data, error } = await sb.from('contacts').select(PERSON_FIELDS).in('id', unique.slice(i, i + 100));
    if (error) throw new Error(error.message);
    for (const p of (data ?? []) as RawPerson[]) out.set(p.id, p);
  }
  return out;
}

/** How many lists each person is on (live entries only). */
export async function listCounts(sb: SupabaseClient): Promise<Map<string, number>> {
  const rows = await pages<{ contact_id: string; list_id: string }>((f, t) =>
    sb.from('contact_list_members').select('contact_id, list_id').is('deleted_at', null).order('id').range(f, t));
  const by = new Map<string, Set<string>>();
  for (const r of rows) by.set(r.contact_id, (by.get(r.contact_id) ?? new Set()).add(r.list_id));
  return new Map([...by].map(([k, v]) => [k, v.size]));
}

export function toMember(ctx: ListContext, m: RawMember, p: RawPerson, counts?: Map<string, number>): Member {
  const s = m.session_id ? ctx.sessions.find((x) => x.id === m.session_id) : null;
  const isAlumni = ctx.lists.find((list) => list.id === m.list_id)?.slug === 'alumni';
  const o = m.office_id ? ctx.offices.find((x) => x.id === m.office_id) : null;
  const u = m.unit_id ? ctx.units.find((x) => x.id === m.unit_id) : null;
  return {
    id: m.id, contactId: p.id, name: p.full_name, title: p.title, greetingName: p.greeting_name ?? null, email: p.email, phone: p.phone,
    birthdayDay: p.birthday_day, birthdayMonth: p.birthday_month, birthday: formatBirthday(p.birthday_day, p.birthday_month),
    notes: p.notes, unsubscribed: !!p.unsubscribed_at,
    sessionId: m.session_id, session: s?.label ?? m.session,
    generation: m.generation_number ?? (isAlumni ? null : s?.generation_number ?? null),
    generationName: m.generation_name ?? (isAlumni ? null : s?.generation_name ?? null),
    fellowshipId: m.fellowship_id, fellowship: fellowshipLabel(ctx, m.fellowship_id, m.fellowship_name) ?? (m.fellowship_id ? null : p.fellowship),
    fellowshipName: m.fellowship_name,
    officeId: m.office_id, office: o?.name ?? null, officeOrder: o?.sort_order ?? 999,
    unitId: m.unit_id, unit: u?.name ?? null, unitOrder: u?.sort_order ?? 999,
    position: m.position, isCurrent: m.is_current, photoUrl: m.photo_url, photoPublicId: m.photo_public_id,
    createdAt: m.created_at, deletedAt: m.deleted_at ?? p.deleted_at, deletedBy: m.deleted_by ?? p.deleted_by,
    listCount: counts?.get(p.id) ?? 1,
  };
}

/** Everyone on one list (live entries of people who aren't deleted). */
export async function loadMembers(sb: SupabaseClient, ctx: ListContext, listId: string): Promise<Member[]> {
  const raw = await pages<RawMember>((f, t) => sb.from('contact_list_members').select(MEMBER_FIELDS).eq('list_id', listId).is('deleted_at', null).order('created_at').order('id').range(f, t));
  const [people, counts] = await Promise.all([peopleById(sb, raw.map((m) => m.contact_id)), listCounts(sb)]);
  return raw.flatMap((m) => {
    const p = people.get(m.contact_id);
    return p && !p.deleted_at ? [toMember(ctx, m, p, counts)] : [];
  });
}

export const listBySlug = (ctx: ListContext, slug: string) => ctx.lists.find((l) => l.slug === slug) ?? null;

export type ListSummary = {
  list: ContactList;
  /** People on the list now (each person once). */
  current: number;
  /** Seats in the current session nobody holds, where the list has a fixed set of seats. */
  empty: number | null;
  seats: number | null;
};

/** The lists home: current people and empty seats per list, for the current session. */
export async function listSummaries(sb: SupabaseClient, ctx: ListContext): Promise<ListSummary[]> {
  const rows = await pages<Pick<RawMember, 'contact_id' | 'list_id' | 'session_id' | 'fellowship_id' | 'office_id' | 'unit_id' | 'is_current'>>((f, t) =>
    sb.from('contact_list_members').select('contact_id, list_id, session_id, fellowship_id, office_id, unit_id, is_current').is('deleted_at', null).order('id').range(f, t));
  const now = currentSession(ctx);
  return ctx.lists.map((list) => {
    const mine = rows.filter((r) => r.list_id === list.id);
    const current = new Set(mine.filter((r) => r.is_current).map((r) => r.contact_id)).size;
    const inSession = now ? mine.filter((r) => r.session_id === now.id) : [];
    const filled = (key: 'fellowship_id' | 'office_id' | 'unit_id', ids: string[]) => {
      const held = new Set(inSession.map((r) => r[key]));
      return ids.filter((id) => !held.has(id)).length;
    };
    let seats: number | null = null;
    let empty: number | null = null;
    if (list.slug === 'committee-of-presidents' || list.slug === 'committee-of-general-secretaries') {
      seats = ctx.fellowships.length; empty = filled('fellowship_id', ctx.fellowships.map((x) => x.id));
    } else if (list.slug === 'household-executives') {
      seats = ctx.offices.length; empty = filled('office_id', ctx.offices.map((x) => x.id));
    } else if (list.slug === 'jccf-unit-assistants') {
      seats = ctx.units.length; empty = filled('unit_id', ctx.units.map((x) => x.id));
    }
    return { list, current, empty: now ? empty : seats, seats };
  });
}
