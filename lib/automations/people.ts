/**
 * Who gets which automatic email. The merging and filtering are pure (tested without a database);
 * loadPeople() reads the rows with the server's key.
 *
 * Rules:
 * - Anyone unsubscribed, bounced or marked as spam (subscriber status), or unsubscribed as a contact, gets
 *   nothing, whatever their other settings say.
 * - Reminders and recaps: newsletter subscribers, plus current members of the programme's chosen lists,
 *   once each. "fewer" gets only the 7-day and day-of reminders and the recap; "none" gets none.
 * - Greetings: subscribers who haven't turned them off, plus list members who turned them on.
 * - Birthdays: contacts with an email and birthday_email on.
 * - The Saturday GS email: current members of the Committee of General Secretaries.
 * - The Monday scholarships email: anyone who asked for it (scholarships_opt_in, on the subscriber or contact).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { isEmail } from '@/lib/validate';
import type { Greetable } from '@/lib/newsletter/greeting';
import { FEWER_OFFSETS } from './config';
import { DEFAULT_REMINDER_LISTS } from '@/lib/programmes/reminders';
import type { AutoProgramme } from './types';

export type Pref = 'all' | 'fewer' | 'none';
export const GS_LIST = 'committee-of-general-secretaries';

export type SubscriberRow = { id: number; email: string; status: string; on_newsletter: boolean; first_name: string | null; name: string | null; unsubscribe_token: string | null; reminder_pref?: Pref | null; greetings_opt_in?: boolean | null; scholarships_opt_in?: boolean | null };
export type ContactRow = {
  id: string; full_name: string; title: string | null; greeting_name: string | null; first_name?: string | null; email: string | null; phone: string | null; fellowship: string | null;
  birthday_day: number | null; birthday_month: number | null; date_of_birth?: string | null; unsubscribed_at: string | null;
  reminder_pref?: Pref | null; greetings_opt_in?: boolean | null; birthday_email?: boolean | null; scholarships_opt_in?: boolean | null;
};
export type Membership = { contact_id: string; slug: string; listName: string; position: string | null; is_current: boolean };

export type Person = {
  email: string;
  name: string | null;
  greet: Greetable;
  subscriberId: number | null;
  token: string | null;
  /** On "All subscribers" (active, on_newsletter). */
  newsletter: boolean;
  contactId: string | null;
  /** Current memberships, by list slug. */
  lists: string[];
  fellowship: string | null;
  reminderPref: Pref;
  greetings: boolean;
  birthdayEmail: boolean;
  /** Asked for the Monday scholarships email. */
  scholarships: boolean;
};

const STRICT: Record<Pref, number> = { all: 0, fewer: 1, none: 2 };
const stricter = (a: Pref, b: Pref): Pref => (STRICT[a] >= STRICT[b] ? a : b);
const pref = (p: unknown): Pref => (p === 'fewer' || p === 'none' ? p : 'all');

/** One Person per email address, from the subscriber row and the live contact with that address. */
export function mergePeople(subs: SubscriberRow[], contacts: ContactRow[], members: Membership[]): Map<string, Person> {
  const out = new Map<string, Person>();
  const optedOut = new Set<string>();
  const listsOf = new Map<string, string[]>();
  for (const m of members) if (m.is_current) listsOf.set(m.contact_id, [...(listsOf.get(m.contact_id) ?? []), m.slug]);

  for (const s of subs) {
    const email = String(s.email ?? '').toLowerCase();
    if (!isEmail(email)) continue;
    if (s.status !== 'active') { optedOut.add(email); continue; }
    out.set(email, {
      email, name: s.name, greet: { first_name: s.first_name, full_name: s.name },
      subscriberId: s.id, token: s.unsubscribe_token, newsletter: !!s.on_newsletter, contactId: null, lists: [], fellowship: null,
      reminderPref: pref(s.reminder_pref), greetings: !!s.on_newsletter && s.greetings_opt_in !== false, birthdayEmail: false, scholarships: s.scholarships_opt_in === true,
    });
  }
  for (const c of contacts) {
    const email = String(c.email ?? '').toLowerCase();
    if (!isEmail(email)) continue;
    if (c.unsubscribed_at) { optedOut.add(email); continue; }
    if (optedOut.has(email)) continue;
    const lists = listsOf.get(c.id) ?? [];
    const was = out.get(email);
    const greet: Greetable = { first_name: c.first_name ?? was?.greet.first_name ?? null, greeting_name: c.first_name ?? c.greeting_name, title: c.title, full_name: c.full_name };
    out.set(email, {
      email, name: c.full_name || was?.name || null, greet,
      subscriberId: was?.subscriberId ?? null, token: was?.token ?? null, newsletter: was?.newsletter ?? false,
      contactId: c.id, lists, fellowship: c.fellowship,
      reminderPref: was ? stricter(was.reminderPref, pref(c.reminder_pref)) : pref(c.reminder_pref),
      greetings: (was?.greetings ?? false) || (lists.length > 0 && c.greetings_opt_in === true),
      birthdayEmail: c.birthday_email !== false,
      scholarships: (was?.scholarships ?? false) || c.scholarships_opt_in === true,
    });
  }
  for (const e of optedOut) out.delete(e);
  return out;
}

/** The lists a programme's reminders go to (its own choice, else the four committees). */
export const programmeLists = (p: AutoProgramme) => (p.reminderLists?.length ? p.reminderLists : [...DEFAULT_REMINDER_LISTS]);

/** People for a programme reminder (`offset` days before) or its recap (`offset` = 'recap'). */
export function reminderAudience(people: Iterable<Person>, p: AutoProgramme, offset: number | 'recap'): Person[] {
  const lists = new Set(programmeLists(p));
  return [...people].filter((x) => {
    if (!x.newsletter && !x.lists.some((l) => lists.has(l))) return false;
    if (x.reminderPref === 'none') return false;
    if (x.reminderPref === 'fewer') return offset === 'recap' || FEWER_OFFSETS.includes(offset);
    return true;
  });
}

export const greetingAudience = (people: Iterable<Person>) => [...people].filter((x) => x.greetings);
export const gsAudience = (people: Iterable<Person>) => [...people].filter((x) => x.lists.includes(GS_LIST));
export const scholarshipAudience = (people: Iterable<Person>) => [...people].filter((x) => x.scholarships);
export const birthdayRecipient = (people: Map<string, Person>, c: ContactRow) => {
  const p = c.email ? people.get(c.email.toLowerCase()) : undefined;
  const eligible = p?.lists.some((slug) => slug === 'household-executives' || slug === 'committee-of-presidents');
  return p && p.contactId === c.id && p.birthdayEmail && eligible ? p : null;
};

async function pages<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as T[]));
    if (((data ?? []) as T[]).length < 1000) return out;
  }
}

export type PeopleData = { people: Map<string, Person>; contacts: ContactRow[]; members: Membership[]; listNames: Map<string, string> };

/** Everyone, with the server's key. */
export async function loadPeople(db: SupabaseClient): Promise<PeopleData> {
  const SUBS = 'id, email, status, on_newsletter, first_name, name, unsubscribe_token, reminder_pref, greetings_opt_in';
  const CONTACTS = 'id, full_name, title, greeting_name, first_name, email, phone, fellowship, birthday_day, birthday_month, date_of_birth, unsubscribed_at, reminder_pref, greetings_opt_in, birthday_email';
  // scholarships_opt_in arrived with migration 0014: without it, nobody gets the Monday scholarships email.
  const optional = async <T,>(cols: string, read: (cols: string) => Promise<T[]>) => {
    let query = `${cols}, scholarships_opt_in`;
    for (let attempt = 0; attempt < 3; attempt++) {
      try { return await read(query); } catch (e) {
        const message = String(e);
        if (/scholarships_opt_in/.test(message)) { query = query.replace(', scholarships_opt_in', ''); continue; }
        if (/date_of_birth/.test(message)) { query = query.replace(', date_of_birth', ''); continue; }
        throw e;
      }
    }
    return read(query);
  };
  const [subs, contacts, rawMembers, lists] = await Promise.all([
    optional(SUBS, (cols) => pages<SubscriberRow>((f, t) => db.from('newsletter_subscribers').select(cols).order('id').range(f, t))),
    optional(CONTACTS, (cols) => pages<ContactRow>((f, t) => db.from('contacts').select(cols).is('deleted_at', null).order('id').range(f, t))),
    pages<{ contact_id: string; list_id: string; position: string | null; is_current: boolean }>((f, t) => db.from('contact_list_members').select('contact_id, list_id, position, is_current').is('deleted_at', null).order('id').range(f, t)),
    pages<{ id: string; slug: string; name: string }>((f, t) => db.from('contact_lists').select('id, slug, name').order('id').range(f, t)),
  ]);

  const byId = new Map(lists.map((l) => [l.id, l]));
  const members = rawMembers.filter((m) => byId.has(m.list_id)).map((m) => ({ contact_id: m.contact_id, slug: byId.get(m.list_id)!.slug, listName: byId.get(m.list_id)!.name, position: m.position, is_current: m.is_current }));
  return { people: mergePeople(subs, contacts, members), contacts, members, listNames: new Map(lists.map((l) => [l.slug, l.name])) };
}
