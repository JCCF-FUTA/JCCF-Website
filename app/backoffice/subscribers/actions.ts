'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { isEmail } from '@/lib/api';
import { addToBrevo } from '@/lib/brevo';
import { markSubscriberContactUnsubscribed } from '@/lib/contacts/unsubscribe';
import { addToNewsletter, readContactsCsv, saveList, type Rejected } from '@/lib/newsletter/contacts';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { canRestore, missingColumn } from '@/lib/soft-delete';
import { getAdmin } from '../guard';
import { tidyFirstName } from '@/lib/newsletter/greeting';

const NO_DB = 'Connect Supabase and run migration 0003 first.';
const today = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', dateStyle: 'medium' }).format(new Date());
const migrationHint = (m: string) => (/column|relation|does not exist/i.test(m) ? `${m}. Has supabase/migrations/0003_newsletter_tool.sql been run?` : m);

function refresh() {
  revalidatePath('/backoffice/subscribers');
  revalidatePath('/backoffice/newsletters');
  revalidatePath('/backoffice');
}

export type AddState = { error?: string; ok?: string; fields?: Record<string, string> } | undefined;

export async function addSubscriber(_: AddState, form: FormData): Promise<AddState> {
  const admin = await getAdmin();
  if (!admin) return { error: 'Sign in with a backoffice Google account first.' };
  if (!admin.sb) return { error: NO_DB };
  const email = String(form.get('email') ?? '').trim().toLowerCase();
  const name = String(form.get('name') ?? '').trim().slice(0, 120) || null;
  const first_name = tidyFirstName(form.get('first_name'));
  const fields: Record<string, string> = {};
  if (!isEmail(email)) fields.email = 'Enter a valid email address.';
  if (form.get('consent') !== 'on') fields.consent = 'Tick this to confirm they agreed.';
  if (Object.keys(fields).length) return { fields };
  try {
    const res = await addToNewsletter(admin.sb, [{ email, name, first_name }], 'manual', `Agreed to receive emails from JCCF. Added by ${admin.email} on ${today()}.`);
    refresh();
    if (res.blocked.length) return { error: `${email}: ${res.blocked[0].reason.toLowerCase()}.` };
    if (res.already) return { ok: `${email} is already subscribed.` };
    return { ok: `Added ${email}.` };
  } catch (e) {
    return { error: `Couldn’t add them: ${migrationHint((e as Error).message)}` };
  }
}

export type ImportResult = { target: 'newsletter' | 'list'; listName?: string; added: number; rejoined: number; already: number; optedOut: number; rejected: Rejected[]; tooMany: boolean };
export type ImportState = { error?: string; fields?: Record<string, string>; rejected?: Rejected[]; result?: ImportResult } | undefined;

export async function importContacts(_: ImportState, form: FormData): Promise<ImportState> {
  const admin = await getAdmin();
  if (!admin) return { error: 'Sign in with a backoffice Google account first.' };
  if (!admin.sb) return { error: NO_DB };

  const file = form.get('file');
  const target = form.get('target') === 'list' ? 'list' : 'newsletter';
  const listName = String(form.get('listName') ?? '').trim().slice(0, 80);
  const origin = String(form.get('origin') ?? '').trim().slice(0, 200);
  const fields: Record<string, string> = {};
  if (!(file instanceof File) || !file.size) fields.file = 'Choose a CSV file.';
  else if (file.size > 2_000_000) fields.file = 'That file is over 2 MB. Split it into smaller files.';
  if (target === 'list' && !listName) fields.listName = 'Give the list a name.';
  if (form.get('consent') !== 'on') fields.consent = 'You can only import people who agreed to receive emails from JCCF.';
  if (Object.keys(fields).length) return { fields };

  const { contacts, rejected, tooMany } = readContactsCsv(await (file as File).text());
  if (!contacts.length) return { error: rejected.length ? 'No valid addresses in that file. The rows and reasons are below.' : 'That file is empty.', rejected };

  const note = `Agreed to receive emails from JCCF (confirmed by ${admin.email} when importing on ${today()})${origin ? `. Source: ${origin}` : ''}.`;
  try {
    if (target === 'list') {
      const res = await saveList(admin.sb, listName, contacts, note, admin.email);
      refresh();
      return { result: { target, listName, added: res.saved, rejoined: 0, already: 0, optedOut: res.optedOut, rejected, tooMany } };
    }
    const res = await addToNewsletter(admin.sb, contacts, 'import', note);
    refresh();
    return { result: { target, added: res.added, rejoined: res.rejoined, already: res.already, optedOut: res.blocked.length, rejected: [...rejected, ...res.blocked], tooMany } };
  } catch (e) {
    return { error: `Import stopped: ${migrationHint((e as Error).message)}` };
  }
}

/**
 * Delete: a soft delete. They come off the newsletter and the list, and show under Recently deleted for
 * 30 days. The row stays, so an unsubscribed, bounced or spam address stays suppressed.
 */
export async function removeSubscriber(id: number, backToList = false) {
  const admin = await getAdmin();
  if (!admin?.sb) return;
  const { data: was } = await admin.sb.from('newsletter_subscribers').select('on_newsletter').eq('id', id).maybeSingle();
  if (!was) return;
  const { error } = await admin.sb.from('newsletter_subscribers').update({
    deleted_at: new Date().toISOString(), deleted_by: admin.email, on_newsletter_before_delete: (was as { on_newsletter: boolean }).on_newsletter, on_newsletter: false,
  }).eq('id', id).is('deleted_at', null);
  if (error) redirect(`/backoffice/subscribers?error=${encodeURIComponent(missingColumn(error) ? 'Deleting needs migration 0019_soft_delete_admins_handover.sql. Run it in the Supabase SQL editor.' : error.message)}`);
  refresh();
  redirect(backToList ? '/backoffice/subscribers?done=deleted' : '/backoffice/subscribers?done=deleted');
}

/** Bring a deleted subscriber back as they were (within 30 days). */
export async function restoreSubscriber(id: number) {
  const admin = await getAdmin();
  if (!admin?.sb) return;
  const { data: was } = await admin.sb.from('newsletter_subscribers').select('on_newsletter_before_delete, deleted_at').eq('id', id).maybeSingle();
  const row = was as { on_newsletter_before_delete: boolean | null; deleted_at: string | null } | null;
  if (!row?.deleted_at || !canRestore(row.deleted_at)) redirect('/backoffice/subscribers?filter=deleted');
  const { error } = await admin.sb.from('newsletter_subscribers').update({
    deleted_at: null, deleted_by: null, on_newsletter_before_delete: null, ...(row.on_newsletter_before_delete != null ? { on_newsletter: row.on_newsletter_before_delete } : {}),
  }).eq('id', id);
  if (error) redirect(`/backoffice/subscribers?filter=deleted&error=${encodeURIComponent(error.message)}`);
  refresh();
  redirect(`/backoffice/subscribers/${id}`);
}

/** Mark someone unsubscribed (they are never emailed again unless they subscribe on the website). */
export async function unsubscribeSubscriber(id: number) {
  const admin = await getAdmin();
  if (!admin?.sb) return;
  const { data } = await admin.sb.from('newsletter_subscribers').update({ status: 'unsubscribed', unsubscribed_at: new Date().toISOString() }).eq('id', id).eq('status', 'active').select('id');
  // The same person on the contact lists stops getting emails from them too.
  if (data?.length) await markSubscriberContactUnsubscribed(admin.sb, id);
  refresh();
}

export type SyncState = { error?: string; ok?: string } | undefined;

/** Optional Brevo contact list: send it every subscriber it doesn't have yet, 200 at a time. */
export async function syncToBrevo(_: SyncState): Promise<SyncState> {
  const admin = await getAdmin();
  if (!admin) return { error: 'Sign in with a backoffice Google account first.' };
  const db = supabaseAdmin(); // executives can read subscribers (RLS) but only the service role marks them synced
  if (!admin.sb || !db) return { error: 'Connect Supabase first.' };

  const { data, error } = await admin.sb.from('newsletter_subscribers').select('id, email').is('brevo_synced_at', null)
    .eq('status', 'active').eq('on_newsletter', true).order('id').limit(200);
  if (error) return { error: `Couldn’t read subscribers: ${migrationHint(error.message)}` };

  let added = 0;
  let firstError = '';
  for (const row of data) {
    const res = await addToBrevo(String(row.email));
    if (!res.ok) { firstError ||= res.error; continue; }
    await db.from('newsletter_subscribers').update({ brevo_synced_at: new Date().toISOString() }).eq('id', row.id);
    added++;
  }
  refresh();
  if (firstError && !added) return { error: `Brevo refused: ${firstError}` };
  return { ok: `Copied ${added} to the Brevo list.${firstError ? ` Some failed: ${firstError}` : ''}${data.length === 200 ? ' Press again for the next 200.' : ''}` };
}
