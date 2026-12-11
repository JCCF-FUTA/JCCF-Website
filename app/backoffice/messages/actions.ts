'use server';

import { revalidatePath } from 'next/cache';
import { getAdmin } from '../guard';

/**
 * Inbox actions. Each runs with the signed-in executive's own session, so row-level security and the column
 * grants of migration 0008 apply: only read/archived/attended can change, and nothing can be deleted.
 * There is deliberately no delete action. Nothing here logs message content.
 */

const now = () => new Date().toISOString();
const validId = (id: number) => Number.isSafeInteger(id) && id > 0;

async function change(id: number, patch: Record<string, unknown>, only?: { counselling: boolean }) {
  const admin = await getAdmin();
  if (!admin?.sb || !validId(id)) return;
  let q = admin.sb.from('contact_messages').update(patch).eq('id', id);
  if (only) q = only.counselling ? q.eq('category', 'counselling') : q.neq('category', 'counselling');
  await q;
  revalidatePath('/backoffice/messages', 'layout');
  revalidatePath('/backoffice');
}

export async function markRead(id: number) {
  await change(id, { read_at: now(), handled: true });
}

export async function markUnread(id: number) {
  await change(id, { read_at: null });
}

/** Archive: every category except counselling (counselling is attended to instead, and stays in view). */
export async function archive(id: number) {
  await change(id, { archived_at: now(), handled: true }, { counselling: false });
}

export async function unarchive(id: number) {
  await change(id, { archived_at: null }, { counselling: false });
}

/** Counselling: record who attended to it and when. It moves to the Attended tab; it is never deleted. */
export async function markAttended(id: number) {
  const admin = await getAdmin();
  if (!admin?.sb || !validId(id)) return;
  await admin.sb.from('contact_messages').update({ read_at: now() }).eq('id', id).is('read_at', null);
  await change(id, { attended_at: now(), attended_by: admin.email, handled: true }, { counselling: true });
}

export async function reopen(id: number) {
  await change(id, { attended_at: null, attended_by: null, handled: false }, { counselling: true });
}

/** An internal note on a counselling message. Executives only; notes are never emailed and can't be edited or deleted. */
export async function addNote(id: number, form: FormData) {
  const admin = await getAdmin();
  const body = String(form.get('body') ?? '').trim().slice(0, 2000);
  if (!admin?.sb || !validId(id) || !body) return;
  await admin.sb.from('contact_message_notes').insert({ message_id: id, body, author: admin.email });
  revalidatePath(`/backoffice/messages/${id}`);
}
