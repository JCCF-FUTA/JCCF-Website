import { fail, isEmail, readJson, storeSubmission, str } from '@/lib/api';
import { syncSubscriber } from '@/lib/brevo';
import { sendSubscribed } from '@/lib/email';
import { supabaseAdmin } from '@/lib/supabase/admin';

/**
 * Newsletter sign-up (PRD F7). Supabase first (the source of truth), then a "you're subscribed" email
 * through Resend (and a copy to the Brevo list, if one is set). Newsletters are sent from
 * /backoffice/newsletters.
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
    // Already known. Someone who unsubscribed earlier, or who was only sent a letter, is asking to join:
    // put them on the newsletter. Bounced or complained addresses stay as they are.
    duplicate: async () => {
      const db = supabaseAdmin();
      const { data } = (await db?.from('newsletter_subscribers')
        .update({ status: 'active', on_newsletter: true, unsubscribed_at: null, consent_at: new Date().toISOString() })
        .eq('email', email)
        .or('status.eq.unsubscribed,and(status.eq.active,on_newsletter.eq.false)')
        .select('id')) ?? {};
      await syncSubscriber(email);
      if (data?.length) await sendSubscribed(email);
    },
  });
}
