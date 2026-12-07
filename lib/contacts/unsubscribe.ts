import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Keeps a contact's unsubscribed_at in step with their address's newsletter subscription. Called by every
 * way someone unsubscribes: the link in an email (one-click or the /unsubscribe page), Brevo's unsubscribe
 * webhook, and an executive marking them unsubscribed. Errors are ignored (the functions may not exist yet,
 * before migration 0007); the subscriber's own unsubscribe has already been saved.
 *
 * Through functions (supabase.rpc, migration 0007), so the address is sent in the request body, never in
 * a URL. The by-address ones are for the server's secret key only.
 */
export async function markContactUnsubscribed(db: SupabaseClient, email: string) {
  await db.rpc('contacts_mark_unsubscribed', { p_email: email });
}

/** Website sign-up and "Subscribe again" on the /unsubscribe page: they want JCCF emails again. */
export async function clearContactUnsubscribed(db: SupabaseClient, email: string) {
  await db.rpc('contacts_clear_unsubscribed', { p_email: email });
}

/** An executive marked a subscriber unsubscribed (their signed-in session; RLS applies). */
export async function markSubscriberContactUnsubscribed(sb: SupabaseClient, subscriberId: number) {
  await sb.rpc('contacts_mark_unsubscribed_for_subscriber', { p_subscriber_id: subscriberId });
}
