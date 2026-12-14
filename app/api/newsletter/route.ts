import { fail, isEmail, readJson, storeSubmission, str } from '@/lib/api';
import { syncSubscriber } from '@/lib/brevo';
import { clearContactUnsubscribed } from '@/lib/contacts/unsubscribe';
import { sendSubscribed } from '@/lib/email';
import { tidyFirstName } from '@/lib/newsletter/greeting';
import { supabaseAdmin } from '@/lib/supabase/admin';

/**
 * Newsletter sign-up (PRD F7). Supabase first (the source of truth), then a "you're subscribed" email
 * through Resend (and a copy to the Brevo list, if one is set). Newsletters are sent from
 * /backoffice/newsletters. Signing up also undoes an earlier unsubscribe on the contact lists
 * (contacts.unsubscribed_at) for the same address: they've asked for JCCF emails again.
 */
export async function POST(req: Request) {
  const body = await readJson(req);
  if (!body) return fail('Invalid request.');
  const email = str(body.email, 254).toLowerCase();
  // Required, so every email can greet them by name. Capitalised only if typed all lower or all upper case.
  const firstName = tidyFirstName(str(body.first_name, 80));
  if (!firstName) return fail('Enter your first name.', 400, { first_name: 'Enter your first name.' });
  if (!isEmail(email)) return fail('Enter a valid email address.', 400, { email: 'Enter a valid email address.' });
  const source = str(body.source, 40) || 'site';
  return storeSubmission(req, body.token, 'newsletter_subscribers', { email, source, first_name: firstName }, {
    // Before migration 0012 there's no first_name column: save the address without it.
    legacyRow: { email, source },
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
      await db?.rpc('newsletter_set_first_name', { p_email: email, p_first_name: firstName });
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
