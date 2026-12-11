'use server';

import { revalidatePath } from 'next/cache';
import type { SupabaseClient } from '@supabase/supabase-js';
import { checkContact, clean } from '@/lib/contacts/fields';
import { audit } from '@/lib/lists/audit';
import { getAdmin } from '../guard';

/**
 * Changes to the private contact lists. Every action checks the signed-in executive and writes with
 * their own Supabase session (admin.sb), so row-level security applies as well. Nothing here is logged:
 * names, emails, phones and birthdays never go to the server logs.
 */

const NO_DB = 'Connect Supabase and run migrations 0006 and 0009 first (SETUP.md §4).';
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

const contactFrom = (form: FormData) => checkContact({
  full_name: form.get('full_name'), email: form.get('email'), phone: form.get('phone'), fellowship: form.get('fellowship'),
  birthday_day: form.get('birthday_day'), birthday_month: form.get('birthday_month'), notes: form.get('notes'),
});

/** Edit a person's details (the contact page). */
export async function updateContact(contactId: string, _: FormState, form: FormData): Promise<FormState> {
  const c = await db();
  if ('error' in c) return { error: c.error, values: echo(form) };
  if (!isId(contactId)) return { error: 'That person doesn’t exist.', values: echo(form) };
  const checked = contactFrom(form);
  if (!checked.ok) return { fields: checked.fields, values: echo(form) };
  const next: Record<string, unknown> = { ...checked.value, title: clean(form.get('title'), 40) };
  const { data: was } = await c.sb.from('contacts').select('full_name, title, email, phone, fellowship, birthday_day, birthday_month, notes').eq('id', contactId).maybeSingle();
  const { error } = await c.sb.from('contacts').update(next).eq('id', contactId);
  if (error) return { ...(duplicate(error) ? { fields: { email: 'Someone else in contacts already has this email.' } } : { error: `Couldn’t save: ${error.message}` }), values: echo(form) };
  // The change history: which details changed, before and after.
  const changed = was ? Object.keys(next).filter((k) => (was as Record<string, unknown>)[k] !== next[k]) : [];
  if (changed.length) {
    const words: Record<string, string> = { full_name: 'name', title: 'title', email: 'email', phone: 'phone', fellowship: 'fellowship', birthday_day: 'birthday', birthday_month: 'birthday', notes: 'notes' };
    await audit(c.sb, c.email, [{
      action: 'changed', contact_id: contactId,
      summary: `Changed the ${[...new Set(changed.map((k) => words[k]))].join(', ')} of ${next.full_name as string}`,
      before: Object.fromEntries(changed.map((k) => [k, (was as Record<string, unknown>)[k]])), after: Object.fromEntries(changed.map((k) => [k, next[k]])),
    }]);
  }
  refresh();
  return { ok: 'Saved.' };
}
