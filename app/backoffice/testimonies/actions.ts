'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { audit } from '@/lib/lists/audit';
import { BODY_MAX, BODY_MIN } from '@/lib/testimonies';
import { renderActiveEmail } from '@/lib/email-templates/render-server';
import { sendNotification } from '@/lib/notify';
import { SITE } from '@/lib/site';
import { getAdmin } from '../guard';

/**
 * Testimonies in the backoffice. Every executive can edit, approve, hide, move to Recently deleted and
 * restore (RLS: is_executive()). Nothing is deleted here: Recently deleted keeps it for 30 days, then the
 * daily job removes it. Every action goes in the change history (audit_log, area "testimonies").
 */
const back = (tab: string, q = '') => redirect(`/backoffice/testimonies?tab=${tab}${q}`);
const done = (tab: string, saved: string) => {
  revalidatePath('/backoffice/testimonies');
  revalidatePath('/backoffice', 'layout');
  revalidatePath('/testimonies');
  back(tab, `&saved=${saved}`);
};
const now = () => new Date().toISOString();

async function load(form: FormData) {
  const a = await getAdmin();
  if (!a?.sb) back('pending', '&error=' + encodeURIComponent('Sign in, and run migration 0016 first.'));
  const id = String(form.get('id') ?? '');
  const { data } = await a!.sb!.from('testimonies').select('id, name, is_anonymous, programme_title, programme_other, body, contact, status, deleted_at').eq('id', id).maybeSingle();
  if (!data) back(String(form.get('tab') ?? 'pending'), '&error=' + encodeURIComponent('That testimony wasn’t found.'));
  return { a: a!, t: data as { id: string; name: string | null; is_anonymous: boolean; programme_title: string | null; programme_other: string | null; body: string; contact: string; status: string; deleted_at: string | null } };
}
const who = (t: { name: string | null; is_anonymous: boolean }) => (t.is_anonymous ? 'an anonymous member' : t.name ?? 'someone');
const where = (t: { programme_title: string | null; programme_other: string | null }) => t.programme_title ?? t.programme_other;
const summary = (verb: string, t: Parameters<typeof who>[0] & Parameters<typeof where>[0]) => `${verb} the testimony from ${who(t)}${where(t) ? ` (${where(t)})` : ''}`;

/** Fix typos: the text, and the name unless they asked to be anonymous. */
export async function saveTestimony(form: FormData) {
  const { a, t } = await load(form);
  const tab = String(form.get('tab') ?? 'pending');
  const body = String(form.get('body') ?? '').trim();
  const name = String(form.get('name') ?? '').trim().slice(0, 100);
  if (body.length < BODY_MIN || body.length > BODY_MAX) back(tab, '&error=' + encodeURIComponent(`A testimony needs ${BODY_MIN} to ${BODY_MAX.toLocaleString('en-GB')} characters.`));
  if (!t.is_anonymous && !name) back(tab, '&error=' + encodeURIComponent('Keep a name, or the testimony can’t be shown with one.'));
  const { error } = await a.sb!.from('testimonies').update({ body, ...(t.is_anonymous ? {} : { name }), updated_at: now() }).eq('id', t.id);
  if (error) back(tab, '&error=' + encodeURIComponent(error.message));
  await audit(a.sb!, a.email, [{ action: 'changed', area: 'testimonies', summary: summary('Edited', t), before: { body: t.body, name: t.name }, after: { body, name: t.is_anonymous ? null : name } }]);
  done(tab, 'saved');
}

export async function setTestimonyStatus(form: FormData) {
  const { a, t } = await load(form);
  const status = String(form.get('status'));
  if (status !== 'approved' && status !== 'hidden' && status !== 'pending') back('pending');
  const { error } = await a.sb!.from('testimonies').update({
    status, updated_at: now(), ...(status === 'approved' ? { approved_by: a.email, approved_at: now() } : {}),
  }).eq('id', t.id);
  if (error) back(String(form.get('tab') ?? 'pending'), '&error=' + encodeURIComponent(error.message));
  if (status === 'approved' && t.status !== 'approved' && t.contact) {
    const template = await renderActiveEmail('testimony_approved', {
      subject: 'Your testimony is on the JCCF FUTA website',
      text: `Hello {{first_name}}, your testimony has been approved and is now on the site.\n\n${SITE.url}/testimonies\n`,
    }, { first_name: t.is_anonymous ? 'there' : (t.name ?? 'there').split(/\s+/)[0], programme: where(t) ?? 'the JCCF FUTA community' });
    await sendNotification({ kind: 'testimony:approved', to: [t.contact], subject: template.subject, text: template.text, html: template.html });
  }
  await audit(a.sb!, a.email, [{ action: 'changed', area: 'testimonies', summary: summary(status === 'approved' ? 'Approved' : status === 'hidden' ? 'Hid' : 'Moved back to pending', t), before: { status: t.status }, after: { status } }]);
  done(status === 'approved' ? 'approved' : status === 'hidden' ? 'hidden' : 'pending', status);
}

export async function deleteTestimony(form: FormData) {
  const { a, t } = await load(form);
  const { error } = await a.sb!.from('testimonies').update({ deleted_at: now(), deleted_by: a.email, updated_at: now() }).eq('id', t.id);
  if (error) back(String(form.get('tab') ?? 'pending'), '&error=' + encodeURIComponent(error.message));
  await audit(a.sb!, a.email, [{ action: 'deleted', area: 'testimonies', summary: `${summary('Moved', t)} to Recently deleted` }]);
  done('deleted', 'deleted');
}

export async function restoreTestimony(form: FormData) {
  const { a, t } = await load(form);
  const { error } = await a.sb!.from('testimonies').update({ deleted_at: null, deleted_by: null, updated_at: now() }).eq('id', t.id);
  if (error) back('deleted', '&error=' + encodeURIComponent(error.message));
  await audit(a.sb!, a.email, [{ action: 'restored', area: 'testimonies', summary: summary('Restored', t) }]);
  done(t.status === 'approved' ? 'approved' : t.status === 'hidden' ? 'hidden' : 'pending', 'restored');
}
