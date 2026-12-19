'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { missingColumn, NEEDS_0019 } from '@/lib/soft-delete';
import { getAdmin } from '../guard';

/**
 * Announcements: short notices with a start and end date. Those marked for it go in the Saturday email to
 * the General Secretaries (lib/automations) for as long as they run. Executives only (RLS).
 */
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const back = (q = '') => redirect(`/backoffice/announcements${q}`);

function read(form: FormData) {
  const title = String(form.get('title') ?? '').trim().slice(0, 120);
  const body = String(form.get('body') ?? '').trim().slice(0, 1000);
  const starts_on = String(form.get('starts_on') ?? '');
  const ends_on = String(form.get('ends_on') ?? '') || starts_on;
  const include_in_gs_email = form.get('include_in_gs_email') === 'on';
  const problem = !title ? 'Give the announcement a title.'
    : !DATE.test(starts_on) ? 'Choose the first day it runs.'
    : !DATE.test(ends_on) || ends_on < starts_on ? 'The last day must be on or after the first day.'
    : '';
  return { problem, row: { title, body, starts_on, ends_on, include_in_gs_email } };
}

export async function saveAnnouncement(form: FormData) {
  const admin = await getAdmin();
  if (!admin?.sb) return back('?error=' + encodeURIComponent('Sign in, and run migration 0012 first.'));
  const { problem, row } = read(form);
  if (problem) return back(`?error=${encodeURIComponent(problem)}`);
  const id = String(form.get('id') ?? '');
  const { error } = id
    ? await admin.sb.from('announcements').update({ ...row, updated_at: new Date().toISOString() }).eq('id', id)
    : await admin.sb.from('announcements').insert({ ...row, created_by: admin.email });
  if (error) return back(`?error=${encodeURIComponent(error.message)}`);
  revalidatePath('/backoffice/announcements');
  back(`?saved=${id ? 'updated' : 'added'}`);
}

/** Delete: a soft delete. It stops going in the Saturday email and shows under Recently deleted for 30 days. */
export async function deleteAnnouncement(form: FormData) {
  const admin = await getAdmin();
  if (!admin?.sb) return back();
  const { error } = await admin.sb.from('announcements').update({ deleted_at: new Date().toISOString(), deleted_by: admin.email }).eq('id', String(form.get('id') ?? '')).is('deleted_at', null);
  if (missingColumn(error)) return back(`?error=${encodeURIComponent(NEEDS_0019)}`);
  if (error) return back(`?error=${encodeURIComponent(error.message)}`);
  revalidatePath('/backoffice/announcements');
  back('?saved=deleted');
}

export async function restoreAnnouncement(form: FormData) {
  const admin = await getAdmin();
  if (!admin?.sb) return back();
  const { error } = await admin.sb.from('announcements').update({ deleted_at: null, deleted_by: null }).eq('id', String(form.get('id') ?? ''));
  if (error) return back(`?error=${encodeURIComponent(error.message)}`);
  revalidatePath('/backoffice/announcements');
  back('?saved=restored');
}
