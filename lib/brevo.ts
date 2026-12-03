import 'server-only';
import { supabaseAdmin } from './supabase/admin';

/**
 * Brevo holds the newsletter mailing list; newsletters are written and sent in Brevo, never from the site.
 * Supabase stays the source of truth: a subscriber is saved there first, then added here.
 */
export async function addToBrevo(email: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const key = process.env.BREVO_API_KEY;
  const listId = Number(process.env.BREVO_LIST_ID);
  if (!key || !listId) return { ok: false, error: 'Brevo is not set up (BREVO_API_KEY, BREVO_LIST_ID).' };
  try {
    const res = await fetch('https://api.brevo.com/v3/contacts', {
      method: 'POST',
      headers: { 'api-key': key, 'Content-Type': 'application/json', Accept: 'application/json' },
      // updateEnabled: an existing contact is added to the list instead of failing as a duplicate
      body: JSON.stringify({ email, listIds: [listId], updateEnabled: true }),
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return { ok: true }; // 201 created, 204 updated
    return { ok: false, error: `${res.status} ${(await res.text()).slice(0, 200)}` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'network error' };
  }
}

/** Add one subscriber to Brevo and record it. A failure is logged and the Supabase row is kept. */
export async function syncSubscriber(email: string) {
  const res = await addToBrevo(email);
  if (!res.ok) {
    console.error(`[brevo] could not add a subscriber; kept in Supabase for a retry: ${res.error}`);
    return false;
  }
  const db = supabaseAdmin();
  const { error } = (await db?.from('newsletter_subscribers').update({ brevo_synced_at: new Date().toISOString() }).eq('email', email)) ?? {};
  if (error) console.error('[brevo] added, but brevo_synced_at was not saved (has migration 0002 run?)', error.message);
  return true;
}
