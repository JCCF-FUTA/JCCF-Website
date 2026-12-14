import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { lagosDay, newsletterConfig } from './config';

/**
 * How many emails Brevo may still send today. THE number for every sender (newsletters, automatic emails,
 * test sends, alerts that fall back to Brevo) and for the "X of N left today" counters:
 * the lower of NEWSLETTER_DAILY_CAP (default 300) and what Brevo itself says is left today
 * (GET /v3/account, the free plan's sendLimit credits), counted on our own send_budget table.
 */
let cached: { at: number; left: number | null } | null = null;

/** Brevo's "left today", or null when it can't be read (no key, network). Cached for a minute. */
export async function brevoLeftToday(): Promise<number | null> {
  const key = process.env.BREVO_API_KEY;
  if (!key) return null;
  if (cached && Date.now() - cached.at < 60_000) return cached.left;
  let left: number | null = null;
  try {
    const res = await fetch('https://api.brevo.com/v3/account', { headers: { 'api-key': key, Accept: 'application/json' }, signal: AbortSignal.timeout(8_000), cache: 'no-store' });
    if (res.ok) {
      const json = (await res.json()) as { plan?: { creditsType?: string; credits?: number }[] };
      const plan = json.plan?.find((p) => p.creditsType === 'sendLimit');
      left = typeof plan?.credits === 'number' ? Math.max(0, Math.floor(plan.credits)) : null;
    }
  } catch { /* unknown: fall back to our own cap */ }
  cached = { at: Date.now(), left };
  return left;
}

/** Test hook: forget the cached Brevo number. */
export const forgetBrevoLeft = () => { cached = null; };

export type Allowance = { cap: number; limit: number; used: number; left: number; brevoLeft: number | null };

/** The daily cap, Brevo's own number if lower, and how much of it is used (Lagos day). */
export async function sendingAllowance(db: SupabaseClient): Promise<Allowance> {
  const { cap } = newsletterConfig();
  const [{ data }, brevoLeft] = await Promise.all([
    db.from('send_budget').select('sent').eq('day', lagosDay()).maybeSingle(),
    brevoLeftToday(),
  ]);
  const used = (data as { sent?: number } | null)?.sent ?? 0;
  // Brevo counts every email the account sent today, ours included: used + its left is today's real ceiling.
  const limit = brevoLeft == null ? cap : Math.max(0, Math.min(cap, used + brevoLeft));
  return { cap, limit, used, left: Math.max(0, limit - used), brevoLeft };
}
