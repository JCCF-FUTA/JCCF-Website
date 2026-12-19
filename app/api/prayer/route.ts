import { tooManyTries } from '@/lib/ip-limit';
import { fail, isEmail, isPhone, readJson, storeSubmission, str } from '@/lib/api';
import { notifyStaff } from '@/lib/email';

/**
 * Private prayer request (PRD F6). Readable only by the backoffice accounts in public.executives (RLS).
 * Saved to Supabase first; the backoffice accounts then get an email whose subject and body say only "New prayer request".
 * The request text is NEVER put in an email: it is read signed in at /backoffice/prayer.
 */
export async function POST(req: Request) {
  const limited = await tooManyTries(req, 'prayer');
  if (limited) return limited;
  const body = await readJson(req);
  if (!body) return fail('We couldn’t read that. Refresh the page and try again.');
  const request = str(body.request, 2000);
  const contact = str(body.contact, 254);
  if (request.length < 3) return fail('Please write your prayer request.', 400, { request: 'Please write your prayer request.' });
  if (contact && !isEmail(contact) && !isPhone(contact)) {
    return fail('Check the phone number or email.', 400, { contact: 'Enter a phone number or an email address, or leave it blank.' });
  }
  return storeSubmission(req, body.token, 'prayer_requests', {
    name: str(body.name, 120) || null,
    contact: contact || null,
    request,
    may_contact: body.followUp === true,
  }, {
    saved: () => notifyStaff('prayer'),
  });
}
