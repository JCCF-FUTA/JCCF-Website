import { ipOf, tooManyTries } from '@/lib/ip-limit';
import { fail, isEmail, isPhone, readJson, storeSubmission, str } from '@/lib/api';
import { categoryOf, isCategory, isReachBy } from '@/lib/contact/categories';
import { hashIp, tooManyMessages } from '@/lib/contact/rate-limit';
import { notifyContact } from '@/lib/email';

/**
 * Contact form. Saved to Supabase first (Turnstile, then the rate limit); then the alert to JCCF and a
 * thank-you to the sender run after the response (lib/email.ts notifyContact).
 * Nothing the sender wrote is logged, here or in the helpers.
 */
export async function POST(req: Request) {
  const limited = await tooManyTries(req, 'contact');
  if (limited) return limited;
  const body = await readJson(req);
  if (!body) return fail('We couldn’t read that. Refresh the page and try again.');

  const category = isCategory(body.category) ? body.category : 'general';
  const name = str(body.name, 120);
  const email = str(body.email, 254).toLowerCase();
  const phone = str(body.phone, 40);
  const subject = str(body.subject, 120);
  const message = str(body.message, 5000);
  const organisation = category === 'collaborations' ? str(body.organisation, 160) || null : null;
  const reachBy = category === 'counselling' && isReachBy(body.reachBy) ? body.reachBy : null;

  const fields: Record<string, string> = {};
  if (!name) fields.name = 'Enter your name.';
  if (!isEmail(email)) fields.email = 'Enter an email address we can reply to.';
  if (phone && !isPhone(phone)) fields.phone = 'Enter a phone number, like 0801 234 5678.';
  if (category === 'counselling' && !reachBy) fields.reachBy = 'Choose how we should reach you.';
  if (reachBy && reachBy !== 'email' && !phone) fields.phone = 'Add a phone number so we can reach you that way.';
  if (message.length < 5) fields.message = 'Write a short message.';
  if (Object.keys(fields).length) return fail('A few things need fixing. Check the boxes marked in red.', 400, fields);

  const ipHash = hashIp(ipOf(req));
  const finalSubject = subject || categoryOf(category).label;
  const row = {
    category, name, email, contact: email, phone: phone || null, organisation, reach_by: reachBy,
    subject: finalSubject, message, ip_hash: ipHash,
  };

  return storeSubmission(req, body.token, 'contact_messages', row, {
    guard: async (db) =>
      (await tooManyMessages(db, ipHash, email))
        ? fail('You’ve sent a few messages already. Please wait a few minutes and try again.', 429)
        : null,
    // Until migration 0008 is run, the old table shape still takes the message.
    legacyRow: { name, contact: email, subject: finalSubject, message },
    saved: (id) => notifyContact({ id, category, name, email, phone: phone || null, organisation, reachBy, subject: finalSubject, message }),
  });
}
