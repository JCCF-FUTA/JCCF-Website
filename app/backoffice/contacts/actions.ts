'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { SupabaseClient } from '@supabase/supabase-js';
import { checkContact, clean } from '@/lib/contacts/fields';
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
  const { error } = await c.sb.from('contacts').update({ ...checked.value, title: clean(form.get('title'), 40) }).eq('id', contactId);
  if (error) return { ...(duplicate(error) ? { fields: { email: 'Someone else in contacts already has this email.' } } : { error: `Couldn’t save: ${error.message}` }), values: echo(form) };
  refresh();
  return { ok: 'Saved.' };
}

/** Delete a person and every list they're on. Their email history (campaign_recipients) is kept. */
export async function deleteContact(contactId: string, back: string) {
  const c = await db();
  if ('error' in c || !isId(contactId)) return;
  // Soft delete (migration 0009): they move to Recently deleted with every list they were on, for 30 days.
  const at = new Date().toISOString();
  await c.sb.from('contacts').update({ deleted_at: at, deleted_by: c.email }).eq('id', contactId).is('deleted_at', null);
  await c.sb.from('contact_list_members').update({ deleted_at: at, deleted_by: c.email }).eq('contact_id', contactId).is('deleted_at', null);
  refresh();
  redirect(/^[a-z0-9-]{1,80}$/.test(back) ? `/backoffice/contacts/${back}` : '/backoffice/contacts');
}

/** Take one entry off a list. The person stays in contacts (and on any other list). */
export async function removeMembership(memberId: string) {
  const c = await db();
  if ('error' in c || !isId(memberId)) return;
  await c.sb.from('contact_list_members').update({ deleted_at: new Date().toISOString(), deleted_by: c.email }).eq('id', memberId).is('deleted_at', null);
  refresh();
}
