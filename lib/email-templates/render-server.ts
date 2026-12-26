import 'server-only';
import { emailTemplateHtml, emailTemplateText, escapeEmailHtml, fillEmailTemplate, type EmailTemplateKey } from './variables';
import { fillMergeTagDocument, fillMergeTags } from './merge-tags';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { fillParams, renderCampaign } from '@/lib/newsletter/render';
import { normaliseDraft } from '@/lib/newsletter/content';
import { SITE } from '@/lib/site';

export async function renderActiveEmail(key: EmailTemplateKey, fallback: { subject: string; text: string }, values: Record<string, string | number> = {}) {
  const safeValues = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, typeof v === 'number' ? v : escapeEmailHtml(v).replace(/\n/g, '<br>')]));
  const fallbackBody = { text: fallback.text };
  const db = supabaseAdmin();
  if (!db) return { subject: fillEmailTemplate(fallback.subject, values), text: fillEmailTemplate(fallback.text, values), html: fillEmailTemplate(emailTemplateHtml(fallbackBody), safeValues), active: false };
  const { data } = await db.from('email_templates').select('subject,body,active').eq('key', key).maybeSingle();
  if (!data?.active) return { subject: fillEmailTemplate(fallback.subject, values), text: fillEmailTemplate(fallback.text, values), html: fillEmailTemplate(emailTemplateHtml(fallbackBody), safeValues), active: false };
  const filledBody = fillMergeTagDocument(data.body, values);
  const body = filledBody && typeof filledBody === 'object' ? filledBody as Record<string, unknown> : {};
  if (key === 'home_birthday_banner') {
    const text = emailTemplateText(filledBody) || fallback.text;
    return { subject: fillEmailTemplate(data.subject || fallback.subject, values), text, html: emailTemplateHtml(filledBody), active: true };
  }
  if (body.doc && typeof body.doc === 'object') {
    const populated = body;
    const draft = normaliseDraft({
      template: 'newsletter', subject: data.subject || fallback.subject, preheader: typeof populated.preheader === 'string' ? populated.preheader : '',
      signature_office: typeof populated.signatureOffice === 'string' ? populated.signatureOffice : 'Household Executive',
      content: { doc: populated.doc, hero: populated.hero, files: populated.files },
    });
    const rendered = await renderCampaign(draft);
    const firstName = String(values.first_name ?? 'Friend');
    const fullName = String(values.full_name ?? firstName);
    const mergeValues = {
      ...values,
      first_name: firstName,
      full_name: fullName,
      greeting: String(values.greeting ?? `Dear ${firstName},`),
      manage_url: String(values.manage_url ?? values.unsubscribe_link ?? `${SITE.url}/unsubscribe`),
      unsubscribe_url: String(values.unsubscribe_url ?? values.unsubscribe_link ?? `${SITE.url}/unsubscribe`),
      reason: String(values.reason ?? 'You’re receiving this email from JCCF FUTA.'),
    };
    const html = fillMergeTags(rendered.html, mergeValues);
    const text = fillMergeTags(rendered.text, mergeValues);
    return { subject: fillEmailTemplate(data.subject || fallback.subject, values), text, html, active: true };
  }
  const text = emailTemplateText(filledBody) || fallback.text;
  return { subject: fillEmailTemplate(data.subject || fallback.subject, values), text, html: emailTemplateHtml(filledBody), active: true };
}
