'use server';

import { revalidatePath } from 'next/cache';
import type { SupabaseClient } from '@supabase/supabase-js';
import { checkContact, clean } from '@/lib/contacts/fields';
import { audit } from '@/lib/lists/audit';
import { getAdmin } from '../guard';
import { tidyFirstName } from '@/lib/newsletter/greeting';

/**
 * Changes to the private contact lists. Every action checks the signed-in executive and writes with
 * their own Supabase session (admin.sb), so row-level security applies as well. Nothing here is logged:
 * names, emails, phones and birthdays never go to the server logs.
 */

const NO_DB = 'Connect Supabase and run migrations 0006, 0009 and 0020 first (SETUP.md §4).';
const SIGNED_OUT = 'You were signed out. Sign in again in another tab, then try again.';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (s: unknown): s is string => typeof s === 'string' && UUID.test(s);

/** values: what was typed, sent back on an error so the form can show it again (React resets forms after an action). */
export type FormState = { error?: string; fields?: Record<string, string>; ok?: string; values?: Record<string, string> } | undefined;

const echo = (form: FormData) =>
  Object.fromEntries([...form.entries()].filter(([k, v]) => typeof v === 'string' && !k.startsWith('$')).map(([k, v]) => [k, String(v).slice(0, 2000)]));

const refresh = () => {
  revalidatePath('/backoffice/contacts', 'layout');
  // The Leadership page shows the current Household Executives and Unit Assistants from these lists.
  revalidatePath('/leadership');
  revalidatePath('/');
};

async function db(): Promise<{ sb: SupabaseClient; email: string } | { error: string }> {
  const admin = await getAdmin();
  if (!admin) return { error: SIGNED_OUT };
  if (!admin.sb) return { error: NO_DB };
  return { sb: admin.sb, email: admin.email };
}

/** Postgres "unique violation" in words. */
const duplicate = (e: { code?: string } | null) => e?.code === '23505';

type Written = { ok: true; changed: boolean } | { ok: false; error?: string; fields?: Record<string, string> };

/** Check and save a person's details, and record what changed in the history. Shared by both ways of editing. */
async function writeContact(c: { sb: SupabaseClient; email: string }, contactId: string, raw: Record<string, unknown>): Promise<Written> {
  const checked = checkContact(raw);
  if (!checked.ok) return { ok: false, fields: checked.fields };
  const next: Record<string, unknown> = { ...checked.value, title: clean(raw.title, 40), greeting_name: tidyFirstName(raw.greeting_name) };
  const { data: was } = await c.sb.from('contacts').select('full_name, title, greeting_name, email, phone, fellowship, birthday_day, birthday_month, date_of_birth, notes, deleted_at').eq('id', contactId).maybeSingle();
  if (!was || was.deleted_at) return { ok: false, error: 'That person isn’t in contacts any more (they may be in Recently deleted).' };
  const changed = Object.keys(next).filter((k) => (was as Record<string, unknown>)[k] !== next[k]);
  if (!changed.length) return { ok: true, changed: false };
  const { error } = await c.sb.from('contacts').update(next).eq('id', contactId);
  if (error) return duplicate(error) ? { ok: false, fields: { email: 'Someone else in contacts already has this email.' } } : { ok: false, error: `Couldn’t save: ${error.message}` };
  // The change history: which details changed, before and after.
  const words: Record<string, string> = { full_name: 'name', title: 'title', greeting_name: 'name to greet them by', email: 'email', phone: 'phone', fellowship: 'fellowship', birthday_day: 'birthday', birthday_month: 'birthday', date_of_birth: 'date of birth', notes: 'notes' };
  await audit(c.sb, c.email, [{
    action: 'changed', contact_id: contactId,
    summary: `Changed the ${[...new Set(changed.map((k) => words[k]))].join(', ')} of ${next.full_name as string}`,
    before: Object.fromEntries(changed.map((k) => [k, (was as Record<string, unknown>)[k]])), after: Object.fromEntries(changed.map((k) => [k, next[k]])),
  }]);
  return { ok: true, changed: true };
}

/** Edit a person's details (the contact page). */
export async function updateContact(contactId: string, _: FormState, form: FormData): Promise<FormState> {
  const c = await db();
  if ('error' in c) return { error: c.error, values: echo(form) };
  if (!isId(contactId)) return { error: 'That person doesn’t exist.', values: echo(form) };
  const res = await writeContact(c, contactId, {
    full_name: form.get('full_name'), email: form.get('email'), phone: form.get('phone'), fellowship: form.get('fellowship'),
    birthday_day: form.get('birthday_day'), birthday_month: form.get('birthday_month'), date_of_birth: form.get('date_of_birth'), notes: form.get('notes'), title: form.get('title'), greeting_name: form.get('greeting_name'),
  });
  if (!res.ok) return { ...(res.fields ? { fields: res.fields } : { error: res.error }), values: echo(form) };
  refresh();
  return { ok: 'Saved.' };
}

export type DetailsInput = { title?: string; greeting_name?: string; full_name: string; email?: string; phone?: string; fellowship?: string; birthday_day?: string; birthday_month?: string; notes?: string };
export type DetailsResult = { ok: true; changed: boolean } | { ok: false; error?: string; fields?: Record<string, string> };

/**
 * Edit a person's details from a list's “Change” dialog. The details belong to the person, so they change on
 * every list they're on. Their own fellowship (not shown there) is kept as it is.
 */
export async function updateContactDetails(contactId: string, d: DetailsInput): Promise<DetailsResult> {
  const c = await db();
  if ('error' in c) return { ok: false, error: c.error };
  if (!isId(contactId)) return { ok: false, error: 'That person doesn’t exist.' };
  const { data: cur } = await c.sb.from('contacts').select('fellowship').eq('id', contactId).maybeSingle();
  const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
  const typed = str(d.fellowship, 120).trim().replace(/\s+/g, ' ');
  const normalized = typed ? typed.toLocaleLowerCase('en-NG').replace(/(^|\s|-|’|')([a-z])/g, (_: string, prefix: string, letter: string) => prefix + letter.toLocaleUpperCase('en-NG')) : null;
  const res = await writeContact(c, contactId, {
    full_name: str(d.full_name, 200), email: str(d.email, 300), phone: str(d.phone, 60), fellowship: d.fellowship !== undefined ? normalized : cur?.fellowship ?? null,
    birthday_day: str(d.birthday_day, 2), birthday_month: str(d.birthday_month, 2), notes: str(d.notes, 2000), title: str(d.title, 40), greeting_name: str(d.greeting_name, 80),
  });
  if (res.ok && res.changed) refresh();
  return res;
}
