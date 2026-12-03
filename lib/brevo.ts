import 'server-only';
import { supabaseAdmin } from './supabase/admin';

/**
 * Optional Brevo contact list. Newsletters are written and sent from /backoffice/newsletters (Brevo's
 * transactional API delivers them, see lib/newsletter/brevo-send.ts), so this list isn't needed to send.
 * If BREVO_LIST_ID is set, sign-ups are also copied there and unsubscribes removed, so Brevo's own view
 * matches. Supabase stays the source of truth either way.
 */
const listId = () => Number(process.env.BREVO_LIST_ID) || 0;

async function brevo(path: string, body: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  const key = process.env.BREVO_API_KEY;
  if (!key) return { ok: false, error: 'Brevo is not set up (BREVO_API_KEY).' };
  try {
    const res = await fetch(`https://api.brevo.com/v3${path}`, {
      method: 'POST',
      headers: { 'api-key': key, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return { ok: true };
    return { ok: false, error: `${res.status} ${(await res.text()).slice(0, 200)}` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'network error' };
  }
}

export async function addToBrevo(email: string) {
  if (!listId()) return { ok: false as const, error: 'No Brevo list is set (BREVO_LIST_ID).' };
  // updateEnabled: an existing contact is added to the list instead of failing as a duplicate
  return brevo('/contacts', { email, listIds: [listId()], updateEnabled: true });
}

/** Take someone off the Brevo list after they unsubscribe on the site. No list set: nothing to do. */
export async function removeFromBrevoList(email: string) {
  if (!listId()) return;
  const res = await brevo(`/contacts/lists/${listId()}/contacts/remove`, { emails: [email] });
  if (!res.ok && !/does not exist|not in the list|not found/i.test(res.error)) console.error(`[brevo] could not remove an unsubscribe from the list: ${res.error}`);
}

/** Copy one new subscriber to the Brevo list, if one is set, and record it. Failures are only logged. */
export async function syncSubscriber(email: string) {
  if (!listId() || !process.env.BREVO_API_KEY) return false;
  const res = await addToBrevo(email);
  if (!res.ok) {
    console.error(`[brevo] could not add a subscriber to the list; kept in Supabase for a retry: ${res.error}`);
    return false;
  }
  const db = supabaseAdmin();
  const { error } = (await db?.from('newsletter_subscribers').update({ brevo_synced_at: new Date().toISOString() }).eq('email', email)) ?? {};
  if (error) console.error('[brevo] added, but brevo_synced_at was not saved (has migration 0002 run?)', error.message);
  return true;
}
