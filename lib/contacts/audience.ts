import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { isEmail } from '@/lib/validate';
import type { ContactListChoice } from '@/lib/newsletter/content';

/**
 * Contact lists as newsletter audiences. Only people with a valid email who haven't unsubscribed are
 * included; the newsletter's own rules then leave out anyone whose address unsubscribed, bounced or
 * marked an email as spam. Works with the executive's client (counts) and the server client (sending).
 */

type Entry = { contact_id: string; list_id: string; is_current: boolean };
type Person = { id: string; full_name: string; email: string | null };

async function pages<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as T[]));
    if (((data ?? []) as T[]).length < 1000) return out;
  }
}

/** Everyone who can be emailed, by contact id (has a valid email, not unsubscribed). */
async function emailable(sb: SupabaseClient) {
  const people = await pages<Person>((f, t) =>
    sb.from('contacts').select('id, full_name, email').is('unsubscribed_at', null).is('deleted_at', null).order('id').range(f, t));
  return new Map(people.filter((p) => p.email && isEmail(String(p.email).toLowerCase())).map((p) => [p.id, p]));
}

/**
 * The people on the chosen lists, in the order the lists were chosen: each email once per list (as the
 * picker counts them). Someone on two chosen lists comes twice; the newsletter keeps the first.
 */
export async function contactListRecipients(sb: SupabaseClient, choices: ContactListChoice[]) {
  if (!choices.length) return [];
  const { data: lists, error } = await sb.from('contact_lists').select('id, slug').in('slug', choices.map((c) => c.slug));
  if (error) throw new Error(error.message);
  const idOf = new Map((lists ?? []).map((l) => [l.slug as string, l.id as string]));
  const ids = choices.map((c) => idOf.get(c.slug)).filter(Boolean) as string[];
  if (!ids.length) return [];
  const [entries, people] = await Promise.all([
    pages<Entry>((f, t) => sb.from('contact_list_members').select('contact_id, list_id, is_current').in('list_id', ids).is('deleted_at', null).order('id').range(f, t)),
    emailable(sb),
  ]);
  const out: { email: string; name: string; slug: string }[] = [];
  for (const c of choices) {
    const listId = idOf.get(c.slug);
    const seen = new Set<string>();
    for (const e of entries) {
      if (e.list_id !== listId || (!c.includePast && !e.is_current)) continue;
      const p = people.get(e.contact_id);
      const email = p?.email?.toLowerCase();
      if (p && email && !seen.has(email)) { seen.add(email); out.push({ email, name: p.full_name, slug: c.slug }); }
    }
  }
  return out;
}

export type ContactListOption = { slug: string; name: string; current: number; withPast: number };

/** For the audience picker: each list with how many people can be emailed (current only, and with past). */
export async function contactListOptions(sb: SupabaseClient): Promise<ContactListOption[]> {
  try {
    const [{ data: lists, error }, entries, people] = await Promise.all([
      sb.from('contact_lists').select('id, slug, name').order('sort_order'),
      pages<Entry>((f, t) => sb.from('contact_list_members').select('contact_id, list_id, is_current').is('deleted_at', null).order('id').range(f, t)),
      emailable(sb),
    ]);
    if (error) return [];
    return (lists ?? []).map((l) => {
      const current = new Set<string>();
      const all = new Set<string>();
      for (const e of entries) {
        if (e.list_id !== l.id || !people.has(e.contact_id)) continue;
        all.add(e.contact_id);
        if (e.is_current) current.add(e.contact_id);
      }
      return { slug: l.slug, name: l.name, current: current.size, withPast: all.size };
    });
  } catch {
    return []; // Migration 0006 not run yet: the picker just doesn't show contact lists.
  }
}
