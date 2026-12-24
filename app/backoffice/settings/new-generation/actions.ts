'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { ADMINS_ONLY, SUPER_ADMIN_ONLY } from '@/lib/admin/permissions';
import { loadHandover } from '@/lib/handover/data';
import { isStepKey, STEPS } from '@/lib/handover/steps';
import { audit } from '@/lib/lists/audit';
import { getAdmin } from '../../guard';

const PAGE = '/backoffice/settings/new-generation';
const back = (q: string): never => redirect(`${PAGE}?${q}`);
const fail = (msg: string): never => back(`error=${encodeURIComponent(msg)}`);

async function signedIn() {
  const admin = await getAdmin();
  if (!admin) redirect('/backoffice/login');
  if (!admin.sb) fail('Supabase isn’t connected.');
  return admin as typeof admin & { sb: NonNullable<typeof admin.sb> };
}

/** The signed-in executive's id in public.executives (for "Done by"). */
async function executiveId(admin: Awaited<ReturnType<typeof signedIn>>): Promise<string | null> {
  const { data } = await admin.sb.from('executives').select('id').eq('email', admin.email).maybeSingle();
  return (data as { id?: string } | null)?.id ?? null;
}

/**
 * Mark a step done for the handover in progress. Records who and when, and a line in History.
 * "Remove back office access" is marked by removeAccess below, admins only.
 */
export async function markStep(form: FormData) {
  const admin = await signedIn();
  const key = form.get('step');
  if (!isStepKey(key)) fail('Unknown step.');
  const step = STEPS.find((s) => s.key === key)!;
  if (step.adminOnly && !admin.isAdmin) fail(ADMINS_ONLY);
  const note = String(form.get('note') ?? '').trim().slice(0, 500) || null;
  if (key === 'session-name' && !note) fail('Type the session name first, for example “2027/2028 · 30th generation”.');
  const h = await loadHandover(admin.sb);
  if (!h.ready) fail('The checklist needs migration 0019_soft_delete_admins_handover.sql. Run it in the Supabase SQL editor.');
  if (!h.session) fail('There’s no current session yet. Add one in People → Lists first.');
  if (h.done.has(key as never)) back('done=already');
  const { error } = await admin.sb.from('generation_handover_steps').insert({
    session_id: h.session!.id, step_key: key, done_by: await executiveId(admin), done_by_name: admin.name ?? admin.email, note,
  });
  if (error) fail(error.code === '23505' ? 'Someone has just marked that step.' : error.message);
  await audit(admin.sb, admin.email, [{ action: 'changed', area: 'handover', summary: `Marked “${step.title}” done for ${h.session!.label}${note ? `: ${note}` : ''}` }]);
  revalidatePath(PAGE);
  revalidatePath('/backoffice');
  back(`done=${key}`);
}

/** Undo a done step (admins only). The row is kept, marked undone, and History shows both. */
export async function undoStep(form: FormData) {
  const admin = await signedIn();
  if (!admin.isAdmin) fail(ADMINS_ONLY);
  const id = String(form.get('id') ?? '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) fail('Unknown step.');
  const { data, error } = await admin.sb.from('generation_handover_steps').update({ undone_at: new Date().toISOString(), undone_by: admin.email })
    .eq('id', id).is('undone_at', null).select('step_key').maybeSingle();
  if (error) fail(error.message);
  const title = STEPS.find((s) => s.key === (data as { step_key?: string } | null)?.step_key)?.title ?? 'a step';
  if (data) await audit(admin.sb, admin.email, [{ action: 'changed', area: 'handover', summary: `Undid “${title}” on the new-generation checklist` }]);
  revalidatePath(PAGE);
  revalidatePath('/backoffice');
  back('undone=1');
}

/**
 * Step 8: remove back office access for the ticked accounts (admins only). Access is removed, not
 * deleted: the row stays with removed_at, so it can be given back from the same list. You can't remove
 * yourself, and the last admin can't be removed (the database refuses too).
 */
export async function removeAccess(form: FormData) {
  const admin = await signedIn();
  if (!admin.isSuperAdmin) fail(SUPER_ADMIN_ONLY);
  const emails = form.getAll('email').map((e) => String(e).trim().toLowerCase()).filter((e) => e && e !== admin.email.toLowerCase()).slice(0, 100);
  if (!emails.length) fail('Tick the accounts whose access should end. You can’t remove your own.');
  const { data, error } = await admin.sb.from('executives').update({ removed_at: new Date().toISOString(), removed_by: admin.email })
    .in('email', emails).is('removed_at', null).select('email');
  if (error) fail(error.message);
  const n = data?.length ?? 0;
  await audit(admin.sb, admin.email, [{ action: 'changed', area: 'access', summary: `Removed back office access for ${n} account${n === 1 ? '' : 's'}` }]);
  // Removing access is step 8: mark it done if it isn't yet.
  const h = await loadHandover(admin.sb);
  if (h.ready && h.session && !h.done.has('remove-access') && n) {
    await admin.sb.from('generation_handover_steps').insert({ session_id: h.session.id, step_key: 'remove-access', done_by: await executiveId(admin), done_by_name: admin.name ?? admin.email, note: `${n} account${n === 1 ? '' : 's'}` });
    await audit(admin.sb, admin.email, [{ action: 'changed', area: 'handover', summary: `Marked “Remove back office access for outgoing executives” done for ${h.session.label}` }]);
  }
  revalidatePath(PAGE);
  back(`removed=${n}`);
}

/** Give access back to an account removed earlier (admins only). */
export async function restoreAccess(form: FormData) {
  const admin = await signedIn();
  if (!admin.isSuperAdmin) fail(SUPER_ADMIN_ONLY);
  const email = String(form.get('email') ?? '').trim().toLowerCase();
  const { error } = await admin.sb.from('executives').update({ removed_at: null, removed_by: null }).eq('email', email);
  if (error) fail(error.message);
  await audit(admin.sb, admin.email, [{ action: 'restored', area: 'access', summary: 'Gave back office access back to one account' }]);
  revalidatePath(PAGE);
  back('restored=1');
}

export async function addExecutive(form: FormData) {
  const admin = await signedIn();
  if (!admin.isSuperAdmin) fail(SUPER_ADMIN_ONLY);
  const email = String(form.get('email') ?? '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('Enter a valid executive email address.');
  const name = String(form.get('name') ?? '').trim().slice(0, 120) || null;
  const is_admin = form.get('is_admin') === 'on';
  const { error } = await admin.sb.from('executives').insert({ email, name, is_admin });
  if (error) fail(error.code === '23505' ? 'That account already has access.' : error.message);
  revalidatePath(PAGE);
  back('added=1');
}

export async function setExecutiveAdmin(form: FormData) {
  const admin = await signedIn();
  if (!admin.isSuperAdmin) fail(SUPER_ADMIN_ONLY);
  const email = String(form.get('email') ?? '').trim().toLowerCase();
  const is_admin = form.get('is_admin') === 'true';
  const { error } = await admin.sb.from('executives').update({ is_admin }).eq('email', email).eq('is_super_admin', false);
  if (error) fail(error.message);
  revalidatePath(PAGE);
  back('admin-updated=1');
}
