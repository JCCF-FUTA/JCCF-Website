import 'server-only';
import { removeFromBrevoList } from '@/lib/brevo';
import { clearContactUnsubscribed, markContactUnsubscribed } from '@/lib/contacts/unsubscribe';
import { supabaseAdmin } from '@/lib/supabase/admin';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isToken = (t: unknown): t is string => typeof t === 'string' && UUID.test(t);

export type Subscription = { id: number; email: string; status: string };

/** The subscriber an unsubscribe link belongs to (by its private token), or null. */
export async function findByToken(token: string): Promise<Subscription | null> {
  const db = supabaseAdmin();
  if (!db || !isToken(token)) return null;
  const { data } = await db.from('newsletter_subscribers').select('id, email, status').eq('unsubscribe_token', token).maybeSingle();
  return (data as Subscription | null) ?? null;
}

/**
 * Unsubscribe: status 'unsubscribed', any of their emails still waiting in a sending campaign are
 * cancelled, and the last email they got counts one unsubscribe. If the address belongs to someone on
 * the contact lists, they're marked unsubscribed there too (contacts.unsubscribed_at). Bounced or spam-marked addresses keep that status (they're excluded either way).
 */
export async function unsubscribe(token: string) {
  const db = supabaseAdmin();
  const sub = await findByToken(token);
  if (!db || !sub) return null;
  if (sub.status === 'active') {
    await db.from('newsletter_subscribers').update({ status: 'unsubscribed', unsubscribed_at: new Date().toISOString() }).eq('id', sub.id).eq('status', 'active');
  }
  await markContactUnsubscribed(db, sub.email);
  await db.from('campaign_recipients').update({ status: 'cancelled', error: 'Unsubscribed before this was sent' }).eq('subscriber_id', sub.id).eq('status', 'queued');
  // Count it against the last email they got (the link is per person, not per email).
  const { data: last } = sub.status !== 'active' ? { data: null } : await db.from('campaign_recipients').select('id').eq('subscriber_id', sub.id)
    .in('status', ['sent', 'delivered', 'opened', 'clicked']).order('sent_at', { ascending: false, nullsFirst: false }).limit(1).maybeSingle();
  if (last) await db.from('campaign_recipients').update({ status: 'unsubscribed', last_event_at: new Date().toISOString() }).eq('id', last.id);
  await removeFromBrevoList(sub.email);
  return sub;
}

/** "Subscribe again" from the confirmation page: only undoes an unsubscribe. */
export async function resubscribe(token: string) {
  const db = supabaseAdmin();
  const sub = await findByToken(token);
  if (!db || !sub) return null;
  if (sub.status === 'unsubscribed') {
    await db.from('newsletter_subscribers').update({ status: 'active', on_newsletter: true, unsubscribed_at: null, consent_at: new Date().toISOString() }).eq('id', sub.id);
    await clearContactUnsubscribed(db, sub.email);
  }
  return sub;
}
