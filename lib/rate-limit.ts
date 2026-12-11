import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { hashIp } from './contact/rate-limit';

/**
 * Per-connection limit for the public forms (contact, prayer, newsletter): at most 5 submissions from one
 * connection in 10 minutes, per form. Counted in the database (public.form_rate_hit, migration 0011), so
 * it holds across Vercel's instances. The connection is kept only as a keyed hash, never the IP address.
 *
 * If the database can't count (the migration isn't in yet), a count kept in this server instance's memory
 * is used instead, so the limit never disappears.
 */
export const FORM_LIMIT = { max: 5, minutes: 10 } as const;
export const RATE_LIMITED = 'You’ve sent a few already. Please wait 10 minutes and try again.';

const memory = new Map<string, number[]>();

/** Memory fallback. Exported for tests. */
export function memoryHit(key: string, max: number, ms: number, now = Date.now()): boolean {
  const recent = (memory.get(key) ?? []).filter((t) => now - t < ms);
  if (recent.length >= max) {
    memory.set(key, recent);
    return false;
  }
  recent.push(now);
  memory.set(key, recent);
  if (memory.size > 5000) for (const [k, v] of memory) if (!v.some((t) => now - t < ms)) memory.delete(k);
  return true;
}

/** True when this connection has sent too many to this form; otherwise counts this one. */
export async function overFormLimit(db: SupabaseClient | null, form: string, ip: string | null, limit = FORM_LIMIT): Promise<boolean> {
  const key = hashIp(ip);
  if (db) {
    const { data, error } = await db.rpc('form_rate_hit', { p_bucket: form, p_key: key, p_max: limit.max, p_seconds: limit.minutes * 60 });
    if (!error && typeof data === 'boolean') return !data;
    console.warn(`[rate limit] counted in memory instead (${error?.code ?? 'no answer'}). Run supabase/migrations/0011_form_rate_limits.sql.`);
  }
  return !memoryHit(`${form}|${key}`, limit.max, limit.minutes * 60_000);
}
