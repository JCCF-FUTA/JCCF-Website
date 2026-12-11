import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Contact, ContactList } from './fields';

/**
 * Reads for the private contact lists. Always called with the signed-in executive's client (admin.sb),
 * so row-level security applies: only accounts in public.executives get any rows.
 */

export const LIST_COLUMNS = 'id, slug, name, description, sort_order, position_suggestions';

async function all<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

export async function getLists(sb: SupabaseClient): Promise<ContactList[]> {
  const { data, error } = await sb.from('contact_lists').select(LIST_COLUMNS).order('sort_order');
  if (error) throw new Error(error.message);
  return (data ?? []) as ContactList[];
}

export async function getList(sb: SupabaseClient, slug: string): Promise<ContactList | null> {
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  const { data, error } = await sb.from('contact_lists').select(LIST_COLUMNS).eq('slug', slug).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as ContactList | null) ?? null;
}

/** Everyone in contacts, for "Someone already in contacts" pickers. Names and fellowships only. */
export const getContactNames = (sb: SupabaseClient) =>
  all<Pick<Contact, 'id' | 'full_name' | 'fellowship'>>((f, t) => sb.from('contacts').select('id, full_name, fellowship').is('deleted_at', null).order('full_name').range(f, t));

/** Positions to suggest on a list: the list's starting suggestions, then every position already used there. */
export function positionSuggestions(list: ContactList, members: { position: string | null }[]) {
  const seen = new Map<string, string>();
  for (const p of [...(list.position_suggestions ?? []), ...members.map((m) => m.position)]) {
    if (p && !seen.has(p.toLowerCase())) seen.set(p.toLowerCase(), p);
  }
  return [...seen.values()];
}

/** One list a person is on, for the birthdays page. */
export type Role = { list: string; slug: string; position: string | null; is_current: boolean };
export type PersonWithRoles = { id: string; full_name: string; birthday_day: number | null; birthday_month: number | null; roles: Role[] };

/**
 * Everyone in contacts with the lists they're on (current first). `birthdays`: only people with a
 * birthday, or only people without one.
 */
export async function peopleWithRoles(sb: SupabaseClient, birthdays: 'with' | 'without'): Promise<PersonWithRoles[]> {
  const [lists, people, entries] = await Promise.all([
    getLists(sb),
    all<{ id: string; full_name: string; birthday_day: number | null; birthday_month: number | null }>((f, t) => {
      const q = sb.from('contacts').select('id, full_name, birthday_day, birthday_month').is('deleted_at', null);
      return (birthdays === 'with' ? q.not('birthday_day', 'is', null) : q.is('birthday_day', null)).order('full_name').order('id').range(f, t);
    }),
    all<{ contact_id: string; list_id: string; position: string | null; is_current: boolean }>((f, t) =>
      sb.from('contact_list_members').select('contact_id, list_id, position, is_current').is('deleted_at', null).order('id').range(f, t)),
  ]);
  const listById = new Map(lists.map((l) => [l.id, l]));
  const roles = new Map<string, Role[]>();
  for (const e of entries) {
    const l = listById.get(e.list_id);
    if (!l) continue;
    roles.set(e.contact_id, [...(roles.get(e.contact_id) ?? []), { list: l.name, slug: l.slug, position: e.position, is_current: e.is_current }]);
  }
  return people.map((p) => ({ ...p, roles: (roles.get(p.id) ?? []).sort((a, b) => Number(b.is_current) - Number(a.is_current)) }));
}
