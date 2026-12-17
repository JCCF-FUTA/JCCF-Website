import { fail, isEmail, readJson, storeSubmission, str } from '@/lib/api';
import { clearContactUnsubscribed } from '@/lib/contacts/unsubscribe';
import { sendScholarshipsSubscribed } from '@/lib/email';
import { supabaseAdmin } from '@/lib/supabase/admin';

/**
 * "Get new scholarships every Monday" on /scholarships: the email address only (plus Turnstile and the
 * per-connection limit, as on every public form). A new address becomes a subscriber who gets the Monday
 * scholarships email only (not the newsletter); a known one has it turned on (newsletter_join_scholarships,
 * by rpc so the address never goes in a URL). Bounced or spam-marked addresses stay as they are.
 */
export async function POST(req: Request) {
  const body = await readJson(req);
  if (!body) return fail('We couldn’t read that. Refresh the page and try again.');
  const email = str(body.email, 254).toLowerCase();
  if (!isEmail(email)) return fail('Enter a valid email address.', 400, { email: 'Enter a valid email address.' });
  return storeSubmission(req, body.token, 'newsletter_subscribers', {
    email, source: 'scholarships', on_newsletter: false, scholarships_opt_in: true,
    consent_at: new Date().toISOString(), consent_note: 'Asked for new scholarships every Monday on /scholarships.',
  }, {
    saved: async () => {
      await rejoinContactLists(email);
      await sendScholarshipsSubscribed(email);
    },
    duplicate: async () => {
      const db = supabaseAdmin();
      const { data: joined } = (await db?.rpc('newsletter_join_scholarships', { p_email: email })) ?? {};
      await rejoinContactLists(email);
      if (joined === true) await sendScholarshipsSubscribed(email);
    },
  });
}

async function rejoinContactLists(email: string) {
  const db = supabaseAdmin();
  if (db) await clearContactUnsubscribed(db, email);
}
