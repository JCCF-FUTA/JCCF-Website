'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { adminExecutiveEmails } from '@/lib/email';
import { EMAIL_TEMPLATES, templateDefaults } from '@/lib/email-templates/catalog';
import { EMAIL_TEMPLATE_VARIABLES, emailTemplateHtml, emailTemplateText, fillEmailTemplate, validateEmailTemplate, type EmailTemplateKey } from '@/lib/email-templates/variables';
import { sendNotification } from '@/lib/notify';
import { getAdmin } from '../../guard';
import { lagosDayOf } from '@/lib/automations/dates';

const destination = (query: string): never => redirect(`/backoffice/settings/emails${query}`);

export async function saveTemplate(form: FormData) {
  const admin = await getAdmin();
  if (!admin?.sb) return redirect('/backoffice/settings/emails?error=Sign%20in%20again');
  const db = admin.sb;
  const key = String(form.get('key') ?? '') as EmailTemplateKey;
  const fallback = templateDefaults(key);
  if (!fallback) return redirect('/backoffice/settings/emails?error=Unknown%20template');
  const subject = String(form.get('subject') ?? '').trim().slice(0, 200);
  const rawBody = String(form.get('text') ?? '');
  let doc: unknown;
  try { const parsed = JSON.parse(rawBody) as { type?: unknown }; if (parsed?.type === 'doc') doc = parsed; } catch { /* old plain-text form value */ }
  const text = (doc ? emailTemplateText({ doc }) : rawBody).trim().slice(0, 6000);
  const checked = validateEmailTemplate(key, `${subject}\n${text}`, EMAIL_TEMPLATE_VARIABLES[key] ?? []);
  if (!subject || !text || !checked.ok) destination(`?key=${key}&error=${encodeURIComponent(!checked.ok ? checked.error : 'Add a subject and message.')}`);
  const body = doc ? { doc } : key === 'holiday_boxingday' ? { line: text } : { text };
  const { data: current, error: readError } = await db.from('email_templates').select('version').eq('key', key).maybeSingle();
  if (readError) destination(`?key=${key}&error=${encodeURIComponent(readError.message)}`);
  const version = (current?.version ?? 0) + 1;
  const variables = checked.variables;
  const row = { key, name: fallback.name, subject, body, variables, version, updated_by: admin.email, updated_at: new Date().toISOString(), active: true };
  const { error } = await db.from('email_templates').upsert(row, { onConflict: 'key' });
  if (error) destination(`?key=${key}&error=${encodeURIComponent(error.message)}`);
  const { error: snapshotError } = await db.from('email_template_versions').insert({ template_key: key, version, subject, body, variables, updated_by: admin.email });
  if (snapshotError) destination(`?key=${key}&error=${encodeURIComponent(`Saved, but version history failed: ${snapshotError.message}`)}`);
  revalidatePath('/backoffice/settings/emails');
  destination(`?key=${key}&saved=1`);
}

export async function restoreTemplate(form: FormData) {
  const admin = await getAdmin();
  if (!admin?.sb) return redirect('/backoffice/settings/emails?error=Sign%20in%20again');
  const db = admin.sb;
  const key = String(form.get('key') ?? '') as EmailTemplateKey;
  if (!templateDefaults(key)) return redirect('/backoffice/settings/emails?error=Unknown%20template');
  const version = Number(form.get('version'));
  const { data: old, error } = await db.from('email_template_versions').select('subject,body,variables').eq('template_key', key).eq('version', version).maybeSingle();
  if (error || !old) return redirect(`/backoffice/settings/emails?key=${key}&error=${encodeURIComponent(error?.message ?? 'Version not found')}`);
  const body = old.body as Record<string, unknown>;
  const text = emailTemplateText(body);
  const variables = old.variables as string[];
  const checked = validateEmailTemplate(key, `${old.subject}\n${text}`, variables);
  if (!checked.ok) return redirect(`/backoffice/settings/emails?key=${key}&error=${encodeURIComponent(checked.error)}`);
  const { data: current } = await db.from('email_templates').select('version').eq('key', key).maybeSingle();
  const next = (current?.version ?? 0) + 1;
  const { error: saveError } = await db.from('email_templates').upsert({ key, name: templateDefaults(key)!.name, subject: old.subject, body, variables, version: next, updated_by: admin.email, updated_at: new Date().toISOString(), active: true }, { onConflict: 'key' });
  if (!saveError) await db.from('email_template_versions').insert({ template_key: key, version: next, subject: old.subject, body, variables, updated_by: admin.email });
  if (saveError) destination(`?key=${key}&error=${encodeURIComponent(saveError.message)}`);
  revalidatePath('/backoffice/settings/emails');
  destination(`?key=${key}&saved=1`);
}

export async function sendTemplateTest(form: FormData) {
  const admin = await getAdmin();
  if (!admin?.sb) return redirect('/backoffice/settings/emails?error=Sign%20in%20again');
  const db = admin.sb;
  const key = String(form.get('key') ?? '') as EmailTemplateKey;
  const fallback = templateDefaults(key);
  if (!fallback) return redirect('/backoffice/settings/emails?error=Unknown%20template');
  const { data } = await db.from('email_templates').select('subject,body,variables,active').eq('key', key).maybeSingle();
  const body = data?.body ?? { text: fallback.text };
  const variables = (data?.variables ?? EMAIL_TEMPLATE_VARIABLES[key]) as string[];
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://jccffuta.org';
  const samples: Record<string, string | number> = { first_name: 'Alex', sender_name: 'Alex', programme: 'Household Night', year: Number(lagosDayOf().slice(0, 4)), date_without_year: '24 December', count_changed: 2, list_items: '• Example opportunity', review_link: `${siteUrl}/backoffice/scholarships`, unsubscribe_link: `${siteUrl}/unsubscribe`, programme_link: `${siteUrl}/programmes` };
  const subject = data?.active ? data.subject : fallback.subject;
  const text = emailTemplateText(body) || fallback.text;
  const checked = validateEmailTemplate(key, `${subject}\n${text}`, variables);
  if (!checked.ok) return redirect(`/backoffice/settings/emails?key=${key}&error=${encodeURIComponent(checked.error)}`);
  const to = await adminExecutiveEmails();
  if (!to.length) destination(`?key=${key}&error=No%20admin%20addresses%20are%20configured`);
  const result = await sendNotification({ kind: `template-test:${key}`, to, subject: `[TEST] ${fillEmailTemplate(subject, samples)}`, text: fillEmailTemplate(text, samples), html: fillEmailTemplate(emailTemplateHtml(body), Object.fromEntries(Object.entries(samples).map(([name, value]) => [name, typeof value === 'number' ? value : String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!).replace(/\n/g, '<br>')])) as Record<string, string | number>) });
  destination(`?key=${key}&${result.ok ? 'tested=1' : `error=${encodeURIComponent(result.error ?? 'Test email failed')}`}`);
}
