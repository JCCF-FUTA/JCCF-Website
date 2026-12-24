import 'server-only';
import { isEmail } from './api';
import { addressesFor } from './contact/categories';
import { senderConfirmation, staffAlert, type ContactMessage, type Email } from './contact/emails';
import { sendNotification } from './notify';
import { SITE } from './site';
import { supabaseAdmin } from './supabase/admin';
import { renderActiveEmail } from './email-templates/render-server';

/**
 * Transactional email sent by the site: new-message alerts to the backoffice accounts
 * (public.executives) and the "you're subscribed" note. All of it goes through sendNotification
 * (lib/notify.ts): Resend first, Brevo as the backup.
 * Rule: an alert says only THAT something arrived. The text of a prayer request or message is never
 * put in an email; it is read signed in at /backoffice.
 */

/** Send one email. `tag` names the kind of email for the log; nothing else is logged. */
async function send(to: string[], email: Email, tag: string) {
  if (!process.env.RESEND_API_KEY && !process.env.BREVO_API_KEY && process.env.NODE_ENV !== 'production') return; // developing without keys
  await sendNotification({ kind: tag, to, subject: email.subject, text: email.text, html: email.html, replyTo: email.replyTo });
}

/**
 * The backoffice accounts (public.executives, the only list), read with the server's secret key.
 * A row that isn't a real address (say a leftover "<email>" placeholder) is left out and listed in
 * `invalid`, so it can't make an email service refuse the whole send.
 */
export async function executiveAccounts(): Promise<{ valid: string[]; invalid: string[] }> {
  const db = supabaseAdmin();
  if (!db) return { valid: [], invalid: [] };
  const { data, error } = await db.from('executives').select('email');
  if (error || !data) return { valid: [], invalid: [] };
  const all = data.map((r) => String(r.email ?? '').trim()).filter(Boolean);
  return { valid: all.filter(isEmail), invalid: all.filter((e) => !isEmail(e)) };
}

export async function executiveEmails() {
  return (await executiveAccounts()).valid;
}

/** Current admin recipients, for settings template tests that must never go to members. */
export async function adminExecutiveEmails() {
  const db = supabaseAdmin();
  if (!db) return [];
  const { data, error } = await db.from('executives').select('email').eq('is_admin', true).is('removed_at', null).order('email').limit(2);
  return error ? [] : (data ?? []).map((r) => String(r.email ?? '').trim()).filter(isEmail);
}

const ALERTS = {
  prayer: { subject: 'New prayer request', path: '/backoffice/prayer', what: 'A new prayer request' },
  contact: { subject: 'New contact message', path: '/backoffice/messages', what: 'A new message from the contact form' },
} as const;

/** Tell the backoffice accounts something new is waiting. Subject and a link only: never the content. */
export async function notifyStaff(kind: keyof typeof ALERTS) {
  const a = ALERTS[kind];
  const to = await executiveEmails();
  const link = `${SITE.url}${a.path}`;
  const template = kind === 'prayer' ? await renderActiveEmail('exec_alert_prayer', { subject: a.subject, text: `${a.what} has come in on the JCCF FUTA website.\n\nRead it signed in at {{review_link}}\n` }, { review_link: link }) : { subject: a.subject, text: `${a.what} has come in on the JCCF FUTA website.\n\nRead it signed in at ${link}\n` };
  await send(to, template, `alert:${kind}`);
}

/**
 * A new contact message: the alert to JCCF and the thank-you to the sender.
 * Alerts go to CONTACT_INFO_EMAIL / CONTACT_PRO_EMAIL by category (lib/contact/categories.ts); when neither
 * is set, to the backoffice accounts. What each email may contain is decided in lib/contact/emails.ts
 * (reports and counselling: the sender's name only, no Reply-To).
 */
export async function notifyContact(m: ContactMessage) {
  let to = addressesFor(m.category, { info: process.env.CONTACT_INFO_EMAIL, pro: process.env.CONTACT_PRO_EMAIL }).filter(isEmail);
  if (!to.length) to = await executiveEmails();
  const alert = staffAlert(m, SITE.url);
  const alertTemplate = m.category === 'counselling' || m.category === 'report'
    ? await renderActiveEmail(m.category === 'counselling' ? 'exec_alert_counselling' : 'exec_alert_report', { subject: alert.subject, text: alert.text }, { sender_name: m.name.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 80), review_link: `${SITE.url}/backoffice/messages/${m.id ?? ''}` })
    : alert;
  await send(to, { ...alert, ...alertTemplate, replyTo: alert.replyTo }, `alert:contact:${m.category}`);
  const reply = senderConfirmation(m);
  const replyTemplate = await renderActiveEmail('contact_reply', { subject: reply.subject, text: reply.text }, { first_name: m.name.trim().split(/\s+/)[0] || 'there' });
  await send([m.email], replyTemplate.active ? { subject: replyTemplate.subject, text: replyTemplate.text, html: replyTemplate.html } : reply, `confirmation:contact:${m.category}`);
}

/** "Thanks, you're subscribed" to a new newsletter subscriber. */
/** After "Get new scholarships every Monday" on /scholarships. */
export async function sendScholarshipsSubscribed(email: string) {
  const subject = 'You’ll get new scholarships every Monday';
  const safety = 'Genuine scholarships never ask you to pay to apply. Always apply on the sponsor’s own website. Never share your password.';
  const text = `Thanks for signing up.\n\nEvery Monday morning we’ll email you new scholarships, internships, fellowships and grants for FUTA students, and the ones closing soon. If there’s nothing new, we won’t email. Every email has an unsubscribe link.\n\n${safety}\n\nOpen now: ${SITE.url}/scholarships\n\n${SITE.fullName}, FUTA\n`;
  const html = `<!doctype html><html lang="en"><body style="margin:0;padding:24px 12px;background:#f6f1f0;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1f1a19">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#410000;padding:20px 28px;color:#ffffff;font-size:20px;font-weight:800">JCCF FUTA</td></tr>
<tr><td style="padding:28px;font-size:16px;line-height:1.6">
<h1 style="margin:0 0 16px;font-size:24px;line-height:1.25">Thanks for signing up</h1>
<p style="margin:0 0 16px">Every Monday morning we’ll email you new scholarships, internships, fellowships and grants for FUTA students, and the ones closing soon. If there’s nothing new, we won’t email.</p>
<p style="margin:0 0 16px;padding:12px 16px;background:#fff4d6;border-radius:12px">${safety}</p>
<p style="margin:0"><a href="${SITE.url}/scholarships" style="display:inline-block;background:#bc0001;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:999px">See what’s open now</a></p>
</td></tr>
<tr><td style="padding:16px 28px;border-top:1px solid #eadfdd;font-size:13px;color:#5c5150">${SITE.fullName}, FUTA</td></tr>
</table></body></html>`;
  await send([email], { subject, text, html }, 'subscribed:scholarships');
}

export async function sendSubscribed(email: string) {
  const subject = 'You’re subscribed to the JCCF FUTA newsletter';
  const text = `Thanks for subscribing.\n\nWe’ll email you about programmes and news from the JCCF FUTA Household. Every newsletter has an unsubscribe link.\n\nUpcoming programmes: ${SITE.url}/programmes\n\n${SITE.fullName}, FUTA\n`;
  const html = `<!doctype html><html lang="en"><body style="margin:0;padding:24px 12px;background:#f6f1f0;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1f1a19">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#410000;padding:20px 28px;color:#ffffff;font-size:20px;font-weight:800">JCCF FUTA</td></tr>
<tr><td style="padding:28px;font-size:16px;line-height:1.6">
<h1 style="margin:0 0 16px;font-size:24px;line-height:1.25">Thanks for subscribing</h1>
<p style="margin:0 0 16px">We’ll email you about programmes and news from the JCCF FUTA Household. Every newsletter has an unsubscribe link.</p>
<p style="margin:0"><a href="${SITE.url}/programmes" style="display:inline-block;background:#bc0001;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:999px">See upcoming programmes</a></p>
</td></tr>
<tr><td style="padding:16px 28px;border-top:1px solid #eadfdd;font-size:13px;color:#5c5150">${SITE.fullName}, FUTA</td></tr>
</table></body></html>`;
  const db = supabaseAdmin();
  const { data: subscriber } = db ? await db.from('newsletter_subscribers').select('first_name,name').eq('email', email).maybeSingle() : { data: null };
  const firstName = String(subscriber?.first_name ?? subscriber?.name?.trim().split(/\s+/)[0] ?? 'there');
  const template = await renderActiveEmail('subscriber_confirm', { subject, text }, { first_name: firstName, unsubscribe_link: `${SITE.url}/unsubscribe` });
  await send([email], { subject: template.subject, text: template.text, html: template.html }, 'subscribed');
}
