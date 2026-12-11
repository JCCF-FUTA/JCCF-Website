import 'server-only';
import { createHmac } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Contact form rate limit, counted from the messages already saved (no extra service):
 * at most 3 messages from one connection in 10 minutes, and 5 from one email address in an hour.
 *
 * The connection is stored only as a keyed hash (HMAC-SHA256 with the server's Supabase secret key), so the
 * table never holds an IP address and a leaked table can't be reversed into one.
 */
export const LIMITS = { perIp: { max: 3, minutes: 10 }, perEmail: { max: 5, minutes: 60 } } as const;

export function hashIp(ip: string | null | undefined) {
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || 'jccf-contact';
  return createHmac('sha256', key).update(ip || 'unknown').digest('hex');
}

/**
 * True when this sender has hit a limit. Counted in the database (public.contact_too_many, migration 0008)
 * through rpc, so the email address goes in the request body and never in a URL that Supabase logs.
 * Fails open: a counting error (or the migration not run yet) never blocks a real message.
 */
export async function tooManyMessages(db: SupabaseClient, ipHash: string, email: string): Promise<boolean> {
  const { data, error } = await db.rpc('contact_too_many', {
    p_ip_hash: ipHash,
    p_email: email,
    p_ip_max: LIMITS.perIp.max,
    p_ip_minutes: LIMITS.perIp.minutes,
    p_email_max: LIMITS.perEmail.max,
    p_email_minutes: LIMITS.perEmail.minutes,
  });
  return !error && data === true;
}
