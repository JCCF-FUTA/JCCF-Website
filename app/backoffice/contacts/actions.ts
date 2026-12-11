'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ALUMNI, checkContact, clean, cleanSession, LIMITS } from '@/lib/contacts/fields';
import { getAdmin } from '../guard';

/**
 * Changes to the private contact lists. Every action checks the signed-in executive and writes with
 * their own Supabase session (admin.sb), so row-level security applies as well. Nothing here is logged:
 * names, emails, phones and birthdays never go to the server logs.
 */

const NO_DB = 'Connect Supabase and run migration 0006 first (SETUP.md §4).';
const SIGNED_OUT = 'You were signed out. Sign in again in another tab, then try again.';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (s: unknown): s is string => typeof s === 'string' && UUID.test(s);
const MAX_BULK = 2000;

/** values: what was typed, sent back on an error so the form can show it again (React resets forms after an action). */
export type FormState = { error?: string; fields?: Record<string, string>; ok?: string; values?: Record<string, string> } | undefined;

const echo = (form: FormData) =>
  Object.fromEntries([...form.entries()].filter(([k, v]) => typeof v === 'string' && !k.startsWith('$')).map(([k, v]) => [k, String(v).slice(0, 2000)]));
export type BulkResult = { ok: true; message: string } | { ok: false; error: string };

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

function membership(form: FormData) {
  return {
    position: clean(form.get('position'), LIMITS.position),
    session: cleanSession(form.get('session')),
    is_current: form.get('is_current') === 'on',
  };
}

const contactFrom = (form: FormData) => checkContact({
  full_name: form.get('full_name'), email: form.get('email'), phone: form.get('phone'), fellowship: form.get('fellowship'),
  birthday_day: form.get('birthday_day'), birthday_month: form.get('birthday_month'), notes: form.get('notes'),
});

/** "Add a person" on a list: someone new, or someone already in contacts, with a position and session. */
export async function addPerson(listId: string, _: FormState, form: FormData): Promise<FormState> {
  const c = await db();
  if ('error' in c) return { error: c.error, values: echo(form) };
  if (!isId(listId)) return { error: 'That list doesn’t exist.', values: echo(form) };
  const m = membership(form);
  let contactId: string;

  if (form.get('mode') === 'existing') {
    const id = form.get('contact_id');
    if (!isId(id)) return { fields: { contact_id: 'Choose who to add.' }, values: echo(form) };
    contactId = id;
  } else {
    const checked = contactFrom(form);
    if (!checked.ok) return { fields: checked.fields, values: echo(form) };
    // A taken email is caught by the unique constraint (no lookup by email: it would put the address in a request URL).
    const { data, error } = await c.sb.from('contacts').insert(checked.value).select('id').single();
    if (error) return duplicate(error)
      ? { fields: { email: 'Someone in contacts already has this email. Choose “Someone already in contacts” to add them.' }, values: echo(form) }
      : { error: `Couldn’t save them: ${error.message}`, values: echo(form) };
    contactId = data.id;
  }

  const { error } = await c.sb.from('contact_list_members').insert({ contact_id: contactId, list_id: listId, ...m });
  if (error) return { error: duplicate(error) ? 'They’re already on this list with that position and session.' : `Couldn’t add them to the list: ${error.message}`, values: echo(form) };
  refresh();
  return { ok: 'Added.' };
}

/** Edit a person's details (the contact page). */
export async function updateContact(contactId: string, _: FormState, form: FormData): Promise<FormState> {
  const c = await db();
  if ('error' in c) return { error: c.error, values: echo(form) };
  if (!isId(contactId)) return { error: 'That person doesn’t exist.', values: echo(form) };
  const checked = contactFrom(form);
  if (!checked.ok) return { fields: checked.fields, values: echo(form) };
  const { error } = await c.sb.from('contacts').update(checked.value).eq('id', contactId);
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

/** Put someone already in contacts on a list (the contact page). */
export async function addMembership(contactId: string, _: FormState, form: FormData): Promise<FormState> {
  const c = await db();
  if ('error' in c) return { error: c.error, values: echo(form) };
  const listId = form.get('list_id');
  if (!isId(contactId)) return { error: 'That person doesn’t exist.', values: echo(form) };
  if (!isId(listId)) return { fields: { list_id: 'Choose a list.' }, values: echo(form) };
  const { error } = await c.sb.from('contact_list_members').insert({ contact_id: contactId, list_id: listId, ...membership(form) });
  if (error) return { error: duplicate(error) ? 'They’re already on that list with that position and session.' : `Couldn’t add them: ${error.message}`, values: echo(form) };
  refresh();
  return { ok: 'Added.' };
}

/** Change a position, session or current/past. */
export async function updateMembership(memberId: string, _: FormState, form: FormData): Promise<FormState> {
  const c = await db();
  if ('error' in c) return { error: c.error, values: echo(form) };
  if (!isId(memberId)) return { error: 'That entry doesn’t exist.', values: echo(form) };
  const { error } = await c.sb.from('contact_list_members').update(membership(form)).eq('id', memberId);
  if (error) return { error: duplicate(error) ? 'They already have that position and session on this list.' : `Couldn’t save: ${error.message}`, values: echo(form) };
  refresh();
  return { ok: 'Saved.' };
}

/** Take one entry off a list. The person stays in contacts (and on any other list). */
export async function removeMembership(memberId: string) {
  const c = await db();
  if ('error' in c || !isId(memberId)) return;
  await c.sb.from('contact_list_members').update({ deleted_at: new Date().toISOString(), deleted_by: c.email }).eq('id', memberId).is('deleted_at', null);
  refresh();
}

const ids = (raw: unknown) => (Array.isArray(raw) ? [...new Set(raw.filter(isId))].slice(0, MAX_BULK) : []);
const people = (n: number) => `${n} ${n === 1 ? 'entry' : 'entries'}`;

/** "Mark as past": the chosen entries, or every current entry on the list (handover). */
export async function markPast(listId: string, which: string[] | 'all'): Promise<BulkResult> {
  const c = await db();
  if ('error' in c) return { ok: false, error: c.error };
  if (!isId(listId)) return { ok: false, error: 'That list doesn’t exist.' };
  let q = c.sb.from('contact_list_members').update({ is_current: false }).eq('list_id', listId).eq('is_current', true);
  if (which !== 'all') {
    const chosen = ids(which);
    if (!chosen.length) return { ok: false, error: 'Tick the people to mark as past first.' };
    q = q.in('id', chosen);
  }
  const { data, error } = await q.select('id');
  if (error) return { ok: false, error: `Couldn’t change them: ${error.message}` };
  refresh();
  return { ok: true, message: data?.length ? `Marked ${people(data.length)} as past.` : 'Nobody to change: they were already past.' };
}

/** "Copy to Alumni": the chosen entries go on the Alumni list with the same position and session. */
export async function copyToAlumni(listId: string, which: string[]): Promise<BulkResult> {
  const c = await db();
  if ('error' in c) return { ok: false, error: c.error };
  const chosen = ids(which);
  if (!isId(listId) || !chosen.length) return { ok: false, error: 'Tick the people to copy first.' };
  const { data: alumni } = await c.sb.from('contact_lists').select('id').eq('slug', ALUMNI).maybeSingle();
  if (!alumni) return { ok: false, error: 'The Alumni list is missing. Run migration 0006 again.' };
  if (alumni.id === listId) return { ok: false, error: 'They’re already on the Alumni list.' };

  const { data: rows, error } = await c.sb.from('contact_list_members').select('contact_id, position, session').eq('list_id', listId).in('id', chosen);
  if (error) return { ok: false, error: error.message };
  const key = (r: { contact_id: string; position: string | null; session: string | null }) => `${r.contact_id}|${r.position ?? ''}|${r.session ?? ''}`;
  const { data: have } = await c.sb.from('contact_list_members').select('contact_id, position, session').eq('list_id', alumni.id).in('contact_id', [...new Set((rows ?? []).map((r) => r.contact_id))]);
  const there = new Set((have ?? []).map(key));
  const fresh = [...new Map((rows ?? []).filter((r) => !there.has(key(r))).map((r) => [key(r), r])).values()];
  if (fresh.length) {
    const { error: e } = await c.sb.from('contact_list_members').insert(fresh.map((r) => ({ ...r, list_id: alumni.id, is_current: true })));
    if (e) return { ok: false, error: `Couldn’t copy them: ${e.message}` };
  }
  refresh();
  const skipped = (rows?.length ?? 0) - fresh.length;
  return { ok: true, message: `Copied ${people(fresh.length)} to Alumni.${skipped ? ` ${people(skipped)} ${skipped === 1 ? 'was' : 'were'} already there.` : ''}` };
}
