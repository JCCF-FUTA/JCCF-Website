'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { validateEmailTemplate } from '@/lib/email-templates/variables';
import { getAdmin } from '../../guard';

const KEY = 'holiday_boxingday';

export async function saveBoxingTemplate(form: FormData) {
  const admin = await getAdmin();
  if (!admin?.sb) redirect('/backoffice/settings/emails?error=Sign%20in%20again');
  const subject = String(form.get('subject') ?? '').trim().slice(0, 200);
  const line = String(form.get('line') ?? '').trim().slice(0, 2000);
  const variables = String(form.get('variables') ?? '').split(',').map((v) => v.trim()).filter(Boolean);
  const checked = validateEmailTemplate(KEY, line, variables);
  if (!subject || !line || !checked.ok) redirect(`/backoffice/settings/emails?error=${encodeURIComponent(!checked.ok ? checked.error : 'Add a subject and message.')}`);
  const db = admin.sb;
  const { data: current, error: readError } = await db.from('email_templates').select('version').eq('key', KEY).maybeSingle();
  if (readError) redirect(`/backoffice/settings/emails?error=${encodeURIComponent(readError.message)}`);
  const version = (current?.version ?? 0) + 1;
  const row = { key: KEY, name: 'Boxing Day greeting', subject, body: { line }, variables, version, updated_by: admin.email, updated_at: new Date().toISOString(), active: true };
  const { error } = await db.from('email_templates').upsert(row, { onConflict: 'key' });
  if (error) redirect(`/backoffice/settings/emails?error=${encodeURIComponent(error.message)}`);
  const { error: versionError } = await db.from('email_template_versions').insert({ template_key: KEY, version, subject, body: { line }, variables, updated_by: admin.email });
  if (versionError) redirect(`/backoffice/settings/emails?error=${encodeURIComponent(`Saved current template, but history could not be recorded: ${versionError.message}`)}`);
  revalidatePath('/backoffice/settings/emails');
  redirect('/backoffice/settings/emails?saved=1');
}

export async function restoreBoxingTemplate(form: FormData) {
  const admin = await getAdmin();
  if (!admin?.sb) redirect('/backoffice/settings/emails?error=Sign%20in%20again');
  const version = Number(form.get('version'));
  if (!Number.isInteger(version) || version < 1) redirect('/backoffice/settings/emails?error=Invalid%20version');
  const { data: old, error } = await admin.sb.from('email_template_versions').select('subject,body,variables').eq('template_key', KEY).eq('version', version).maybeSingle();
  if (error || !old) redirect(`/backoffice/settings/emails?error=${encodeURIComponent(error?.message ?? 'Version not found')}`);
  const body = old.body as { line?: unknown };
  const line = typeof body?.line === 'string' ? body.line : '';
  const variables = old.variables as string[];
  const checked = validateEmailTemplate(KEY, line, variables);
  if (!checked.ok) redirect(`/backoffice/settings/emails?error=${encodeURIComponent(checked.error)}`);
  const { data: current } = await admin.sb.from('email_templates').select('version').eq('key', KEY).maybeSingle();
  const next = (current?.version ?? 0) + 1;
  const row = { key: KEY, name: 'Boxing Day greeting', subject: old.subject, body: { line }, variables, version: next, updated_by: admin.email, updated_at: new Date().toISOString(), active: true };
  const { error: saveError } = await admin.sb.from('email_templates').upsert(row, { onConflict: 'key' });
  if (!saveError) await admin.sb.from('email_template_versions').insert({ template_key: KEY, version: next, subject: old.subject, body: { line }, variables, updated_by: admin.email });
  if (saveError) redirect(`/backoffice/settings/emails?error=${encodeURIComponent(saveError.message)}`);
  revalidatePath('/backoffice/settings/emails');
  redirect('/backoffice/settings/emails?saved=1');
}
