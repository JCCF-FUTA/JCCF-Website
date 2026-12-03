import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

/** Active newsletter subscribers (falls back to every row before migration 0003). */
export async function subscriberCounts(sb: SupabaseClient | null) {
  if (!sb) return { total: 0 };
  const active = await sb.from('newsletter_subscribers').select('id', { count: 'exact', head: true }).eq('status', 'active').eq('on_newsletter', true);
  if (!active.error) return { total: active.count ?? 0 };
  const all = await sb.from('newsletter_subscribers').select('id', { count: 'exact', head: true });
  return { total: all.count ?? 0 };
}
