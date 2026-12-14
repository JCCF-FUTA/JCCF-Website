/**
 * The emails a contact message sends. Pure (no server imports) so the privacy rules are testable:
 *
 *  To JCCF (`staffAlert`):
 *   - general, programmes, collaborations, others: the whole message, Reply-To the sender.
 *   - report, counselling: the sender's NAME only and a link to the backoffice. No message, email address or
 *     phone number, and no Reply-To, so nobody replies before reading the message signed in.
 *  To the sender (`senderConfirmation`): a short thank-you. Never repeats their message.
 */
import { getGreeting } from '@/lib/newsletter/greeting';
import { categoryOf, REACH_BY, type CategoryId, type ReachBy } from './categories';

export type ContactMessage = {
  id: number | null;
  category: CategoryId;
  name: string;
  email: string;
  phone?: string | null;
  organisation?: string | null;
  reachBy?: ReachBy | null;
  subject: string;
  message: string;
};

export type Email = { subject: string; text: string; html?: string; replyTo?: string };

/** No line breaks in a subject line (header injection), and a sane length. */
const oneLine = (s: string, max = 120) => s.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function inboxLink(siteUrl: string, id: number | null) {
  return id ? `${siteUrl}/backoffice/messages/${id}` : `${siteUrl}/backoffice/messages`;
}

export function staffAlert(m: ContactMessage, siteUrl: string): Email {
  const name = oneLine(m.name, 80);
  const link = inboxLink(siteUrl, m.id);
  if (m.category === 'counselling') {
    return {
      subject: `New counselling request from ${name}`,
      text: `${name} has sent a counselling request. Open the admin to read it and reach out.\n\n${link}\n`,
    };
  }
  if (m.category === 'report') {
    return {
      subject: `New report from ${name}`,
      text: `${name} has sent a report. Open the admin to read it and follow up.\n\n${link}\n`,
    };
  }
  const label = categoryOf(m.category).label;
  const lines = [
    `${label}: a new message from the JCCF FUTA website.`,
    '',
    `From: ${name}`,
    `Email: ${m.email}`,
    m.phone ? `Phone: ${oneLine(m.phone, 30)}` : null,
    m.organisation ? `Organisation: ${oneLine(m.organisation)}` : null,
    `Subject: ${oneLine(m.subject)}`,
    '',
    m.message,
    '',
    `Reply to this email to answer ${oneLine(m.name, 80)} directly. Mark it read or archive it at ${link}`,
  ].filter((l) => l !== null);
  return { subject: `${label}: ${oneLine(m.subject, 90)}`, text: `${lines.join('\n')}\n`, replyTo: m.email };
}

const frame = (title: string, paragraphs: string[], signature: string) => `<!doctype html><html lang="en"><body style="margin:0;padding:24px 12px;background:#f6f1f0;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1f1a19">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#410000;padding:20px 28px;color:#ffffff;font-size:20px;font-weight:800">JCCF FUTA</td></tr>
<tr><td style="padding:28px;font-size:16px;line-height:1.6">
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3">${esc(title)}</h1>
${paragraphs.map((p) => `<p style="margin:0 0 16px">${esc(p)}</p>`).join('\n')}
<p style="margin:0">${esc(signature)}</p>
</td></tr></table></body></html>`;

export function senderConfirmation(m: ContactMessage): Email {
  // The form asks for a full name only, so the first name isn't guessed from it (greeting.ts).
  const hi = `${getGreeting(null)},`;
  const signature = 'JCCF FUTA Household';
  if (m.category === 'counselling') {
    const how = REACH_BY.find((r) => r.id === m.reachBy)?.phrase ?? 'email';
    const body = `thank you for reaching out. Your message has reached the JCCF FUTA executives, and one of us will contact you by ${how} soon. You’re not alone.`;
    return {
      subject: 'We’ve received your message',
      text: `${hi} ${body}\n\n${signature}\n`,
      html: frame('We’ve received your message', [`${hi} ${body}`], signature),
    };
  }
  const body = 'thanks for writing to JCCF FUTA. We’ve received your message and will get back to you soon.';
  return {
    subject: 'Thanks for writing to JCCF FUTA',
    text: `${hi} ${body}\n\n${signature}\n`,
    html: frame('Thanks for writing to us', [`${hi} ${body}`], signature),
  };
}
