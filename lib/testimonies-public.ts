import 'server-only';
import { createClient } from '@supabase/supabase-js';
import type { PublicTestimony } from './testimonies';

/**
 * Approved testimonies for /testimonies, read with the website's PUBLIC key from public_testimonies
 * (migration 0016): never the contact column, never pending or hidden ones. Newest first.
 */
export async function getApprovedTestimonies(): Promise<{ items: PublicTestimony[]; ready: boolean }> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return { items: [], ready: false };
  try {
    const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await sb.from('public_testimonies').select('*').order('approved_at', { ascending: false, nullsFirst: false }).limit(300);
    return error ? { items: [], ready: false } : { items: (data ?? []) as PublicTestimony[], ready: true };
  } catch {
    return { items: [], ready: false };
  }
}
