import 'server-only';

/** Newsletter sending settings. The daily cap defaults to Brevo's free 300 a day; see allowance.ts for the real limit. */
export function newsletterConfig() {
  const cap = Math.max(1, Math.floor(Number(process.env.NEWSLETTER_DAILY_CAP) || 300));
  const fromEmail = process.env.NEWSLETTER_FROM_EMAIL || 'info@jccffuta.org';
  return {
    cap,
    fromName: process.env.NEWSLETTER_FROM_NAME || 'JCCF FUTA',
    fromEmail,
    replyTo: process.env.NEWSLETTER_REPLY_TO || fromEmail,
  };
}

/** Today's date in Lagos, the day the send budget counts against. */
export const lagosDay = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(d);
