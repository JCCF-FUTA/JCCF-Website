import 'server-only';
import { emailTemplateHtml, emailTemplateText, escapeEmailHtml, fillEmailTemplate, type EmailTemplateKey } from './variables';
import { supabaseAdmin } from '@/lib/supabase/admin';

export async function renderActiveEmail(key: EmailTemplateKey, fallback: { subject: string; text: string }, values: Record<string, string | number> = {}) {
  const safeValues = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, typeof v === 'number' ? v : escapeEmailHtml(v).replace(/\n/g, '<br>')]));
  const fallbackBody = { text: fallback.text };
  const db = supabaseAdmin();
  if (!db) return { subject: fillEmailTemplate(fallback.subject, values), text: fillEmailTemplate(fallback.text, values), html: fillEmailTemplate(emailTemplateHtml(fallbackBody), safeValues), active: false };
  const { data } = await db.from('email_templates').select('subject,body,active').eq('key', key).maybeSingle();
  if (!data?.active) return { subject: fillEmailTemplate(fallback.subject, values), text: fillEmailTemplate(fallback.text, values), html: fillEmailTemplate(emailTemplateHtml(fallbackBody), safeValues), active: false };
  const text = emailTemplateText(data.body) || fallback.text;
  return { subject: fillEmailTemplate(data.subject || fallback.subject, values), text: fillEmailTemplate(text, values), html: fillEmailTemplate(emailTemplateHtml(data.body), safeValues), active: true };
}
