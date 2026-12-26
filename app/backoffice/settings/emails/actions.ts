'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { adminExecutiveEmails } from '@/lib/email';
import { EMAIL_TEMPLATES, templateDefaults } from '@/lib/email-templates/catalog';
import { EMAIL_TEMPLATE_VARIABLES, emailTemplateHtml, emailTemplateText, fillEmailTemplate, validateEmailTemplate, type EmailTemplateKey } from '@/lib/email-templates/variables';
import { fillMergeTagDocument, fillMergeTags } from '@/lib/email-templates/merge-tags';
import { sendNotification } from '@/lib/notify';
import { getAdmin } from '../../guard';
import { lagosDayOf } from '@/lib/automations/dates';
import { REASON_TEXT, type Draft } from '@/lib/newsletter/content';
import { getSiteSettings } from '@/lib/data';
import { renderCampaign } from '@/lib/newsletter/render';
import { SITE } from '@/lib/site';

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

export async function createMissingAutomaticTemplate(key: string) {
  const admin = await getAdmin();
  if (!admin?.sb) return redirect('/backoffice/settings/emails?error=Sign%20in%20again');
  const fallback = templateDefaults(key);
  if (!fallback) return redirect('/backoffice/settings/emails?error=Unknown%20automatic%20email');

  const path = `/backoffice/messages/automatic/${key}`;
  const { data: existing, error: readError } = await admin.sb.from('email_templates').select('key').eq('key', key).maybeSingle();
  if (readError) return redirect(`${path}?error=${encodeURIComponent(readError.message)}`);
  if (existing) return redirect(path);

  const variables = EMAIL_TEMPLATE_VARIABLES[key as EmailTemplateKey];
  const body = { text: fallback.text };
  const checked = validateEmailTemplate(key, `${fallback.subject}\n${fallback.text}`, variables);
  if (!checked.ok) return redirect(`${path}?error=${encodeURIComponent(checked.error)}`);
  const { error: insertError } = await admin.sb.from('email_templates').insert({
    key, name: fallback.name, subject: fallback.subject, body, variables: checked.variables,
    version: 1, active: false, updated_by: null,
  });
  if (insertError) {
    if (insertError.code === '23505') return redirect(path);
    return redirect(`${path}?error=${encodeURIComponent(insertError.message)}`);
  }
  const { error: historyError } = await admin.sb.from('email_template_versions').insert({
    template_key: key, version: 1, subject: fallback.subject, body, variables: checked.variables, updated_by: null,
  });
  if (historyError) return redirect(`${path}?error=${encodeURIComponent(`Template created, but its first version could not be recorded: ${historyError.message}`)}`);

  revalidatePath('/backoffice/automations');
  revalidatePath('/backoffice/settings/emails');
  revalidatePath(path);
  return redirect(path);
}

/** Save the shared newsletter-editor draft shape into an automatic template. Autosaves update in place. */
export async function saveAutomaticTemplateDraft(key: string, draft: Draft, manual: boolean) {
  const admin = await getAdmin();
  if (!admin?.sb) return { ok: false as const, error: 'Sign in again to save this template.' };
  const fallback = templateDefaults(key);
  if (!fallback) return { ok: false as const, error: 'Unknown automatic email.' };
  const db = admin.sb;
  const { data: current, error: readError } = await db.from('email_templates').select('version,active,updated_by,body').eq('key', key).maybeSingle();
  if (readError) return { ok: false as const, error: readError.message };
  const pausedExplicitly = !!(current?.body && typeof current.body === 'object' && (current.body as Record<string, unknown>).pausedExplicit === true);
  const body = { doc: draft.content.doc, hero: draft.content.hero, files: draft.content.files ?? [], signatureOffice: draft.signatureOffice, preheader: draft.preheader, ...(pausedExplicitly ? { pausedExplicit: true } : {}) };
  const subject = draft.subject.trim().slice(0, 200);
  const check = validateEmailTemplate(key, `${subject}\n${draft.preheader}\n${JSON.stringify(body)}`, EMAIL_TEMPLATE_VARIABLES[key as EmailTemplateKey] ?? []);
  if (!check.ok) return { ok: false as const, error: check.error };
  if (!subject && !emailTemplateText(body)) return { ok: false as const, error: 'Add a subject or message before saving.' };
  const version = (current?.version ?? 0) + (manual ? 1 : 0);
  const active = !pausedExplicitly && (current ? (current.active || (manual && !current.updated_by)) : true);
  const row = { key, name: fallback.name, subject, body, variables: check.variables, version: version || 1, updated_by: manual ? admin.email : current?.updated_by ?? null, updated_at: new Date().toISOString(), active };
  const { error } = await db.from('email_templates').upsert(row, { onConflict: 'key' });
  if (error) return { ok: false as const, error: error.message };
  if (manual) {
    const { error: snapshotError } = await db.from('email_template_versions').insert({ template_key: key, version: row.version, subject, body, variables: check.variables, updated_by: admin.email });
    if (snapshotError) return { ok: false as const, error: `Saved, but version history failed: ${snapshotError.message}` };
  }
  revalidatePath('/backoffice/automations');
  revalidatePath(`/backoffice/messages/automatic/${key}`);
  revalidatePath('/backoffice/settings/emails');
  return { ok: true as const, savedAt: row.updated_at };
}

/** Test the exact editable template, addressed only to the first two current admin executives. */
export async function sendAutomaticTemplateTest(key: string, input: Draft) {
  const admin = await getAdmin();
  if (!admin?.sb) return { ok: false as const, error: 'Sign in again to send a test.' };
  if (!templateDefaults(key)) return { ok: false as const, error: 'Unknown automatic email.' };
  const checked = validateEmailTemplate(key, JSON.stringify(input), EMAIL_TEMPLATE_VARIABLES[key as EmailTemplateKey] ?? []);
  if (!checked.ok) return { ok: false as const, error: checked.error };
  const samples: Record<string, string> = { first_name: 'Ada', sender_name: 'Ada', programme: 'Household Night', year: lagosDayOf().slice(0, 4), date_without_year: '25 December', count_changed: '2', list_items: 'Example opportunity — deadline 30 January', review_link: `${SITE.url}/backoffice/scholarships`, unsubscribe_link: `${SITE.url}/unsubscribe`, programme_link: `${SITE.url}/programmes` };
  const draft = fillMergeTagDocument(input, samples) as Draft;
  const { socials } = await getSiteSettings();
  const rendered = await renderCampaign(draft, { socials });
  const to = await adminExecutiveEmails();
  if (!to.length) return { ok: false as const, error: 'No admin addresses are configured for test sends.' };
  const firstName = String(samples.first_name ?? 'Friend');
  const mergeValues = {
    ...samples,
    first_name: firstName,
    full_name: firstName,
    greeting: `Dear ${firstName},`,
    manage_url: String(samples.manage_url ?? samples.unsubscribe_link ?? `${SITE.url}/unsubscribe`),
    unsubscribe_url: String(samples.unsubscribe_url ?? samples.unsubscribe_link ?? `${SITE.url}/unsubscribe`),
    reason: REASON_TEXT.direct,
  };
  const result = await sendNotification({
    kind: `template-test:${key}`, to,
    subject: `[TEST] ${fillEmailTemplate(input.subject, samples)}`,
    text: fillMergeTags(rendered.text, mergeValues),
    html: fillMergeTags(rendered.html, mergeValues),
  });
  return result.ok ? { ok: true as const } : { ok: false as const, error: result.error ?? 'Test email failed.' };
}

/** Pause or resume is an admin-only operation; editors can keep working while a template is paused. */
export async function setAutomaticTemplateActive(form: FormData) {
  const admin = await getAdmin();
  if (!admin?.sb || !admin.isAdmin) return redirect('/backoffice/automations?error=Only%20admins%20can%20pause%20or%20resume%20automatic%20emails');
  const key = String(form.get('key') ?? '');
  if (!templateDefaults(key)) return redirect('/backoffice/automations?error=Unknown%20automatic%20email');
  const active = form.get('active') === 'true';
  const { data: current, error: readError } = await admin.sb.from('email_templates').select('body').eq('key', key).maybeSingle();
  if (readError) return redirect(`/backoffice/automations?error=${encodeURIComponent(readError.message)}`);
  const body = current?.body && typeof current.body === 'object' ? { ...(current.body as Record<string, unknown>), pausedExplicit: !active } : { pausedExplicit: !active };
  const { error } = await admin.sb.from('email_templates').update({ active, body, updated_at: new Date().toISOString() }).eq('key', key);
  if (error) return redirect(`/backoffice/automations?error=${encodeURIComponent(error.message)}`);
  revalidatePath('/backoffice/automations');
  revalidatePath('/backoffice/settings/emails');
  return redirect('/backoffice/automations?saved=edited');
}

export async function restoreAutomaticVersion(key: string, version: number) {
  const admin = await getAdmin();
  if (!admin?.sb) return { ok: false as const, error: 'Sign in again to restore a version.' };
  if (!templateDefaults(key) || !Number.isInteger(version) || version < 1) return { ok: false as const, error: 'That version could not be found.' };
  const { data: old, error } = await admin.sb.from('email_template_versions').select('subject,body,variables').eq('template_key', key).eq('version', version).maybeSingle();
  if (error || !old) return { ok: false as const, error: error?.message ?? 'Version not found.' };
  const checked = validateEmailTemplate(key, `${old.subject}\n${emailTemplateText(old.body)}`, old.variables as string[]);
  if (!checked.ok) return { ok: false as const, error: checked.error };
  const { data: current } = await admin.sb.from('email_templates').select('version,active').eq('key', key).maybeSingle();
  const next = (current?.version ?? 0) + 1;
  const { error: saveError } = await admin.sb.from('email_templates').update({ subject: old.subject, body: old.body, variables: old.variables, version: next, updated_by: admin.email, updated_at: new Date().toISOString(), active: current?.active ?? true }).eq('key', key);
  if (saveError) return { ok: false as const, error: saveError.message };
  const { error: historyError } = await admin.sb.from('email_template_versions').insert({ template_key: key, version: next, subject: old.subject, body: old.body, variables: old.variables, updated_by: admin.email });
  if (historyError) return { ok: false as const, error: `Restored, but version history failed: ${historyError.message}` };
  revalidatePath(`/backoffice/messages/automatic/${key}`);
  revalidatePath('/backoffice/automations');
  return { ok: true as const };
}
