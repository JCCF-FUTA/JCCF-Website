import 'server-only';
import { emailTemplateHtml, emailTemplateText, escapeEmailHtml, fillEmailTemplate, type EmailTemplateKey } from './variables';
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
  const body = data.body && typeof data.body === 'object' ? data.body as Record<string, unknown> : {};
  if (key === 'home_birthday_banner') {
    const text = emailTemplateText(data.body) || fallback.text;
    return { subject: fillEmailTemplate(data.subject || fallback.subject, values), text: fillEmailTemplate(text, values), html: fillEmailTemplate(emailTemplateHtml(data.body), safeValues), active: true };
  }
  if (body.doc && typeof body.doc === 'object') {
    const serialized = JSON.stringify(body).replace(/{{\s*([a-z][a-z0-9_]*)\s*}}/g, (token, name: string) => Object.hasOwn(values, name) ? JSON.stringify(String(values[name])).slice(1, -1) : token);
    const populated = JSON.parse(serialized) as Record<string, unknown>;
    const draft = normaliseDraft({
      template: 'newsletter', subject: data.subject || fallback.subject, preheader: typeof populated.preheader === 'string' ? populated.preheader : '',
      signature_office: typeof populated.signatureOffice === 'string' ? populated.signatureOffice : 'Household Executive',
      content: { doc: populated.doc, hero: populated.hero, files: populated.files },
    });
    const rendered = await renderCampaign(draft);
    const firstName = String(values.first_name ?? values.sender_name ?? 'friend');
    const fullName = String(values.full_name ?? firstName);
    const html = fillParams(rendered.html, { unsubscribe_url: String(values.unsubscribe_link ?? `${SITE.url}/unsubscribe`), reason: 'You’re receiving this email from JCCF FUTA.', first_name: firstName, full_name: fullName });
    const text = fillParams(rendered.text, { unsubscribe_url: String(values.unsubscribe_link ?? `${SITE.url}/unsubscribe`), reason: 'You’re receiving this email from JCCF FUTA.', first_name: firstName, full_name: fullName });
    return { subject: fillEmailTemplate(data.subject || fallback.subject, values), text, html, active: true };
  }
  const text = emailTemplateText(data.body) || fallback.text;
  return { subject: fillEmailTemplate(data.subject || fallback.subject, values), text: fillEmailTemplate(text, values), html: fillEmailTemplate(emailTemplateHtml(data.body), safeValues), active: true };
}
