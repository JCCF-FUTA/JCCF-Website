import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

/** Subscriber totals, and how many haven't reached the Brevo list yet (null before migration 0002). */
export async function subscriberCounts(sb: SupabaseClient | null) {
  if (!sb) return { total: 0, unsynced: 0 as number | null };
  const [all, pending] = await Promise.all([
    sb.from('newsletter_subscribers').select('id', { count: 'exact', head: true }),
    sb.from('newsletter_subscribers').select('id', { count: 'exact', head: true }).is('brevo_synced_at', null),
  ]);
  return { total: all.count ?? 0, unsynced: pending.error ? null : pending.count ?? 0 };
}
