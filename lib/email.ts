import 'server-only';
import { Resend } from 'resend';
import { isEmail } from './api';
import { addressesFor } from './contact/categories';
import { senderConfirmation, staffAlert, type ContactMessage, type Email } from './contact/emails';
import { SITE } from './site';
import { supabaseAdmin } from './supabase/admin';

/**
 * Transactional email sent by the site through Resend: new-message alerts to the backoffice accounts
 * (public.executives) and the "you're subscribed" note.
 * Sending only. Newsletters go through Brevo, not here.
 * Rule: an alert says only THAT something arrived. The text of a prayer request or message is never
 * put in an email; it is read signed in at /backoffice.
 */
let client: Resend | null = null;
function resend() {
  const key = process.env.RESEND_API_KEY;
  if (!key || !process.env.RESEND_FROM) return null;
  return (client ??= new Resend(key));
}

/**
 * Send one email. `tag` names the kind of email for the log; nothing else is logged (no subject, address
 * or text: a subject can carry a sender's name).
 */
async function send(to: string[], email: Email, tag: string) {
  const r = resend();
  if (!r) {
    // Not an error while developing; on the live site it means no email goes out at all.
    if (process.env.NODE_ENV === 'production') console.error(`[resend] ${tag} not sent: RESEND_API_KEY or RESEND_FROM is not set in Vercel`);
    return;
  }
  if (!to.length) {
    console.error(`[resend] ${tag} not sent: no address to send it to`);
    return;
  }
  try {
    const { error } = await r.emails.send({
      from: process.env.RESEND_FROM!,
      to,
      subject: email.subject,
      text: email.text,
      ...(email.html && { html: email.html }),
      ...(email.replyTo && { replyTo: email.replyTo }),
    });
    if (error) console.error(`[resend] ${tag} not sent (${error.name ?? 'error'})`);
  } catch (e) {
    // Network or SDK failure: logged here so the next email (e.g. the sender's thank-you) still goes.
    console.error(`[resend] ${tag} not sent (${e instanceof Error ? e.name : 'error'})`);
  }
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

const ALERTS = {
  prayer: { subject: 'New prayer request', path: '/backoffice/prayer', what: 'A new prayer request' },
  contact: { subject: 'New contact message', path: '/backoffice/messages', what: 'A new message from the contact form' },
} as const;

/** Tell the backoffice accounts something new is waiting. Subject and a link only: never the content. */
export async function notifyStaff(kind: keyof typeof ALERTS) {
  const a = ALERTS[kind];
  const to = await executiveEmails();
  const link = `${SITE.url}${a.path}`;
  await send(to, { subject: a.subject, text: `${a.what} has come in on the JCCF FUTA website.\n\nRead it signed in at ${link}\n` }, `alert:${kind}`);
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
  await send(to, staffAlert(m, SITE.url), `alert:contact:${m.category}`);
  await send([m.email], senderConfirmation(m), `confirmation:contact:${m.category}`);
}

/** "Thanks, you're subscribed" to a new newsletter subscriber. */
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
  await send([email], { subject, text, html }, 'subscribed');
}
