import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Keeps a contact's unsubscribed_at in step with their address's newsletter subscription. Called by every
 * way someone unsubscribes: the link in an email (one-click or the /unsubscribe page), Brevo's unsubscribe
 * webhook, and an executive marking them unsubscribed. Errors are ignored (contacts may not exist yet,
 * e.g. before migration 0006); the subscriber's own unsubscribe has already been saved.
 */
export async function markContactUnsubscribed(db: SupabaseClient, email: string) {
  await db.from('contacts').update({ unsubscribed_at: new Date().toISOString() }).eq('email', email.toLowerCase()).is('unsubscribed_at', null);
}

/** "Subscribe again" on the /unsubscribe page: they want JCCF emails again. */
export async function clearContactUnsubscribed(db: SupabaseClient, email: string) {
  await db.from('contacts').update({ unsubscribed_at: null }).eq('email', email.toLowerCase());
}
