import { tooManyTries } from '@/lib/ip-limit';
import { fail, isEmail, readJson, storeSubmission, str } from '@/lib/api';
import { syncSubscriber } from '@/lib/brevo';
import { clearContactUnsubscribed } from '@/lib/contacts/unsubscribe';
import { sendSubscribed } from '@/lib/email';
import { supabaseAdmin } from '@/lib/supabase/admin';

/**
 * Newsletter sign-up (PRD F7). Supabase first (the source of truth), then a "you're subscribed" email
 * through Resend (and a copy to the Brevo list, if one is set). Newsletters are sent from
 * /backoffice/newsletters. Signing up also undoes an earlier unsubscribe on the contact lists
 * (contacts.unsubscribed_at) for the same address: they've asked for JCCF emails again.
 */
export async function POST(req: Request) {
  const limited = await tooManyTries(req, 'newsletter');
  if (limited) return limited;
  const body = await readJson(req);
  if (!body) return fail('We couldn’t read that. Refresh the page and try again.');
  // The email address is the only field (plus Turnstile). No name: website sign-ups are greeted "Dear
  // friend"; a first_name sent by an old copy of the page is ignored.
  const email = str(body.email, 254).toLowerCase();
  if (!isEmail(email)) return fail('Enter a valid email address.', 400, { email: 'Enter a valid email address.' });
  const source = str(body.source, 40) || 'site';
  return storeSubmission(req, body.token, 'newsletter_subscribers', { email, source }, {
    saved: async () => {
      await rejoinContactLists(email);
      await syncSubscriber(email);
      await sendSubscribed(email);
    },
    // Already known. Someone who unsubscribed earlier, or who was only sent a letter, is asking to join:
    // put them on the newsletter. Bounced or complained addresses stay as they are.
    // (newsletter_rejoin, migration 0007: by rpc, so the address isn't in a request URL.)
    duplicate: async () => {
      const db = supabaseAdmin();
      const { data: joined } = (await db?.rpc('newsletter_rejoin', { p_email: email })) ?? {};
      await rejoinContactLists(email);
      await syncSubscriber(email);
      if (joined === true) await sendSubscribed(email);
    },
  });
}

async function rejoinContactLists(email: string) {
  const db = supabaseAdmin();
  if (db) await clearContactUnsubscribed(db, email);
}
