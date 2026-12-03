import { fail, isEmail, readJson, storeSubmission, str } from '@/lib/api';
import { syncSubscriber } from '@/lib/brevo';
import { sendSubscribed } from '@/lib/email';

/**
 * Newsletter sign-up (PRD F7). Supabase first (the source of truth), then the Brevo list, then a
 * "you're subscribed" email through Resend. If Brevo fails the subscriber is kept and can be re-sent
 * from /backoffice/newsletters. Newsletters themselves are sent from Brevo, never from the site.
 */
export async function POST(req: Request) {
  const body = await readJson(req);
  if (!body) return fail('Invalid request.');
  const email = str(body.email, 254).toLowerCase();
  if (!isEmail(email)) return fail('Enter a valid email address.', 400, { email: 'Enter a valid email address.' });
  return storeSubmission(req, body.token, 'newsletter_subscribers', { email, source: str(body.source, 40) || 'site' }, {
    saved: async () => {
      await syncSubscriber(email);
      await sendSubscribed(email);
    },
    // Already subscribed: make sure Brevo has them (an earlier call may have failed). No second email.
    duplicate: () => syncSubscriber(email),
  });
}
