'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { isEmail } from '@/lib/api';
import { readContactsCsv, type Rejected } from '@/lib/newsletter/contacts';
import { activeSubscribers, addMembers, LIST_KINDS, MAX_LIST_NAME, membersOf, readPasted, todayLagos } from '@/lib/newsletter/lists';
import { getAdmin } from '../guard';
import { missingColumn, NEEDS_0019 } from '@/lib/soft-delete';

const NO_DB = 'Connect Supabase and run the migrations first (SETUP.md §4).';
const SIGNED_OUT = 'Sign in with a backoffice Google account first.';
const isId = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f-]{36}$/i.test(s);

function refresh(id?: string) {
  revalidatePath('/backoffice/lists');
  if (id) revalidatePath(`/backoffice/lists/${id}`);
  revalidatePath('/backoffice/subscribers');
  revalidatePath('/backoffice/newsletters');
}

const consentNote = (by: string, origin?: string) =>
  `Agreed to receive emails from JCCF (confirmed by ${by} on ${todayLagos()})${origin ? `. Source: ${origin}` : ''}.`;

export type ListFormState = { error?: string; fields?: Record<string, string>; rejected?: Rejected[]; ok?: string } | undefined;

/** "New list": a name, and optionally the first people (pasted). Opens the new list. */
export async function createList(_: ListFormState, form: FormData): Promise<ListFormState> {
  const admin = await getAdmin();
  if (!admin) return { error: SIGNED_OUT };
  if (!admin.sb) return { error: NO_DB };
  const name = String(form.get('name') ?? '').trim().slice(0, MAX_LIST_NAME);
  const pasted = String(form.get('emails') ?? '');
  const fields: Record<string, string> = {};
  if (!name) fields.name = 'Give the list a name.';
  const parsed = pasted.trim() ? readPasted(pasted) : null;
  if (parsed && !parsed.contacts.length) fields.emails = 'None of these are valid email addresses.';
  if (parsed?.contacts.length && form.get('consent') !== 'on') fields.consent = 'Only add people who agreed to receive emails from JCCF.';
  if (Object.keys(fields).length) return { fields, rejected: parsed?.rejected };

  const { data, error } = await admin.sb.from('audiences').insert({ name, kind: 'custom', created_by: admin.email }).select('id').single();
  if (error) return { error: `Couldn’t create the list: ${error.message}` };
  if (parsed?.contacts.length) {
    try { await addMembers(admin.sb, data.id, parsed.contacts, consentNote(admin.email)); }
    catch (e) { return { error: `The list was made, but adding people failed: ${(e as Error).message}` }; }
  }
  refresh();
  redirect(`/backoffice/lists/${data.id}`);
}

/** "Combine lists": a new list with everyone on the chosen lists (each person once). The originals stay. */
export async function combineLists(_: ListFormState, form: FormData): Promise<ListFormState> {
  const admin = await getAdmin();
  if (!admin) return { error: SIGNED_OUT };
  if (!admin.sb) return { error: NO_DB };
  const ids = form.getAll('lists').filter(isId);
  const name = String(form.get('name') ?? '').trim().slice(0, MAX_LIST_NAME);
  const fields: Record<string, string> = {};
  if (ids.length < 2) fields.lists = 'Tick at least two lists.';
  if (!name) fields.name = 'Name the combined list.';
  if (Object.keys(fields).length) return { fields };

  const { data: sources } = await admin.sb.from('audiences').select('id, name').in('id', ids);
  const people = await membersOf(admin.sb, ids);
  const { data, error } = await admin.sb.from('audiences').insert({ name, kind: 'custom', created_by: admin.email }).select('id').single();
  if (error) return { error: `Couldn’t create the list: ${error.message}` };
  try {
    await addMembers(admin.sb, data.id, people, `Combined from ${(sources ?? []).map((s) => `“${s.name}”`).join(', ')} by ${admin.email} on ${todayLagos()}.`);
  } catch (e) {
    return { error: `The list was made, but copying people failed: ${(e as Error).message}` };
  }
  refresh();
  redirect(`/backoffice/lists/${data.id}`);
}

export type AddState = { error?: string; fields?: Record<string, string>; rejected?: Rejected[]; ok?: string } | undefined;

/** Add people to a list: pasted addresses, a CSV file, another list, or every active subscriber. */
export async function addToList(listId: string, _: AddState, form: FormData): Promise<AddState> {
  const admin = await getAdmin();
  if (!admin) return { error: SIGNED_OUT };
  if (!admin.sb) return { error: NO_DB };
  if (!isId(listId)) return { error: 'That list doesn’t exist.' };
  const how = String(form.get('how') ?? '');
  try {
    if (how === 'paste' || how === 'csv') {
      const fields: Record<string, string> = {};
      let parsed: ReturnType<typeof readPasted> | null = null;
      if (how === 'paste') {
        const text = String(form.get('emails') ?? '');
        if (!text.trim()) fields.emails = 'Paste or type at least one address.';
        else parsed = readPasted(text);
      } else {
        const file = form.get('file');
        if (!(file instanceof File) || !file.size) fields.file = 'Choose a CSV file.';
        else if (file.size > 2_000_000) fields.file = 'That file is over 2 MB. Split it into smaller files.';
        else parsed = readContactsCsv(await file.text());
      }
      if (form.get('consent') !== 'on') fields.consent = 'Only add people who agreed to receive emails from JCCF.';
      if (Object.keys(fields).length) return { fields, rejected: parsed?.rejected };
      if (!parsed?.contacts.length) return { error: 'No valid addresses found. The rows and reasons are below.', rejected: parsed?.rejected };
      const origin = String(form.get('origin') ?? '').trim().slice(0, 200);
      const res = await addMembers(admin.sb, listId, parsed.contacts, consentNote(admin.email, origin));
      refresh(listId);
      return { ok: summary(res), rejected: parsed.rejected };
    }
    if (how === 'list') {
      const from = form.get('from');
      if (!isId(from) || from === listId) return { fields: { from: 'Choose another list.' } };
      const { data: src } = await admin.sb.from('audiences').select('name').eq('id', from).maybeSingle();
      const res = await addMembers(admin.sb, listId, await membersOf(admin.sb, [from]), `Copied from the list “${src?.name ?? 'another list'}” by ${admin.email} on ${todayLagos()}.`);
      refresh(listId);
      return { ok: summary(res) };
    }
    if (how === 'subscribers') {
      const res = await addMembers(admin.sb, listId, await activeSubscribers(admin.sb), `Newsletter subscriber, added by ${admin.email} on ${todayLagos()}.`);
      refresh(listId);
      return { ok: summary(res) };
    }
    return { error: 'Choose how to add people.' };
  } catch (e) {
    return { error: `Couldn’t add them: ${(e as Error).message}` };
  }
}

function summary(r: { added: number; already: number; optedOut: number }) {
  return [
    `Added ${r.added} ${r.added === 1 ? 'person' : 'people'}.`,
    r.already ? `${r.already} ${r.already === 1 ? 'was' : 'were'} already on the list.` : '',
    r.optedOut ? `${r.optedOut} unsubscribed or bounced earlier, so they won’t be emailed.` : '',
  ].filter(Boolean).join(' ');
}

export async function renameList(listId: string, form: FormData) {
  const admin = await getAdmin();
  const name = String(form.get('name') ?? '').trim().slice(0, MAX_LIST_NAME);
  if (!admin?.sb || !isId(listId) || !name) return;
  await admin.sb.from('audiences').update({ name }).eq('id', listId).in('kind', [...LIST_KINDS]);
  refresh(listId);
}

/** Delete a list. People's subscriber records and unsubscribes are kept. */
export async function deleteList(listId: string) {
  const admin = await getAdmin();
  if (!admin?.sb || !isId(listId)) return;
  // A soft delete (Group 9): the list and its members are kept and it can be restored for 30 days.
  const { error } = await admin.sb.from('audiences').update({ deleted_at: new Date().toISOString(), deleted_by: admin.email }).eq('id', listId).in('kind', [...LIST_KINDS]).is('deleted_at', null);
  if (missingColumn(error)) redirect(`/backoffice/lists?error=${encodeURIComponent(NEEDS_0019)}`);
  refresh();
  redirect('/backoffice/lists?done=deleted');
}

export async function restoreList(listId: string) {
  const admin = await getAdmin();
  if (!admin?.sb || !isId(listId)) return;
  await admin.sb.from('audiences').update({ deleted_at: null, deleted_by: null }).eq('id', listId).in('kind', [...LIST_KINDS]);
  refresh(listId);
  redirect(`/backoffice/lists/${listId}`);
}

export async function removeFromList(listId: string, email: string) {
  const admin = await getAdmin();
  if (!admin?.sb || !isId(listId) || !isEmail(email)) return;
  await admin.sb.rpc('audience_members_remove', { p_audience_id: listId, p_emails: [email] });
  refresh(listId);
}

/** From a person's page: put them on a list (they're already a contact, so consent is on their record). */
export async function addPersonToList(subscriberId: number, form: FormData) {
  const admin = await getAdmin();
  const listId = form.get('list');
  if (!admin?.sb || !isId(listId)) return;
  const { data: s } = await admin.sb.from('newsletter_subscribers').select('email, name').eq('id', subscriberId).maybeSingle();
  if (!s) return;
  await addMembers(admin.sb, listId, [{ email: String(s.email), name: s.name ?? null }], `Added from their contact page by ${admin.email} on ${todayLagos()}.`);
  refresh(listId);
  revalidatePath(`/backoffice/subscribers/${subscriberId}`);
}

export async function removePersonFromList(subscriberId: number, listId: string) {
  const admin = await getAdmin();
  if (!admin?.sb || !isId(listId)) return;
  const { data: s } = await admin.sb.from('newsletter_subscribers').select('email').eq('id', subscriberId).maybeSingle();
  if (!s) return;
  await admin.sb.rpc('audience_members_remove', { p_audience_id: listId, p_emails: [String(s.email)] });
  refresh(listId);
  revalidatePath(`/backoffice/subscribers/${subscriberId}`);
}
