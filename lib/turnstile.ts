import 'server-only';
import { TURNSTILE_HOSTNAMES } from './turnstile-config';

/**
 * Cloudflare Turnstile, checked on the server with siteverify before any public form saves or emails
 * anything (lib/api.ts storeSubmission).
 *
 * Fails closed: in production a missing TURNSTILE_SECRET_KEY refuses every submission (and says so in the
 * logs), and so does a token Cloudflare can't confirm. Only local development and tests, where there is
 * no key, skip the check, so forms can be tried without Cloudflare.
 * A token only counts for the form it was solved on (its action) and on our own site (its hostname).
 * The token itself is never logged.
 */

const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export type TurnstileCheck = { ok: true } | { ok: false; status: 400 | 503; error: string };

export const TURNSTILE_MESSAGES = {
  missing: 'Please complete the spam check and try again.',
  invalid: 'The spam check didn’t go through. Please try again.',
  unavailable: 'This form can’t take messages right now. Please try again later or reach us on WhatsApp.',
  unreachable: 'We couldn’t run the spam check just now. Please try again in a minute.',
} as const;

/** Hostnames a token may come from: TURNSTILE_HOSTNAMES if set, else the live site's. */
function allowedHostnames() {
  const set = (process.env.TURNSTILE_HOSTNAMES ?? '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
  return set.length ? set : TURNSTILE_HOSTNAMES;
}

export async function checkTurnstile(token: unknown, ip?: string | null, action?: string): Promise<TurnstileCheck> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      console.error('[turnstile] TURNSTILE_SECRET_KEY is not set: every form submission is refused until it is added in Vercel (and the site redeployed).');
      return { ok: false, status: 503, error: TURNSTILE_MESSAGES.unavailable };
    }
    return { ok: true }; // development and tests only
  }
  // Cloudflare's tokens are at most 2048 characters.
  if (typeof token !== 'string' || !token.trim() || token.length > 2048) {
    return { ok: false, status: 400, error: TURNSTILE_MESSAGES.missing };
  }
  try {
    const body = new URLSearchParams({ secret, response: token });
    if (ip) body.set('remoteip', ip);
    const res = await fetch(SITEVERIFY, { method: 'POST', body, signal: AbortSignal.timeout(10_000), cache: 'no-store' });
    const data = (await res.json().catch(() => ({}))) as { success?: boolean; 'error-codes'?: string[]; action?: string; hostname?: string };
    if (data.success === true) {
      // Solved, but on another form or another site: not valid here.
      if (action && data.action !== action) {
        console.warn(`[turnstile] token was for another form (expected "${action}").`);
        return { ok: false, status: 400, error: TURNSTILE_MESSAGES.invalid };
      }
      if (!allowedHostnames().includes(String(data.hostname ?? '').toLowerCase())) {
        console.warn('[turnstile] token was solved on a hostname that is not ours (see TURNSTILE_HOSTNAMES).');
        return { ok: false, status: 400, error: TURNSTILE_MESSAGES.invalid };
      }
      return { ok: true };
    }
    const codes = (data['error-codes'] ?? []).filter((c) => /^[a-z-]{1,40}$/.test(c));
    if (codes.some((c) => c === 'invalid-input-secret' || c === 'missing-input-secret')) {
      console.error('[turnstile] Cloudflare rejected TURNSTILE_SECRET_KEY: check it matches the site key’s widget.');
      return { ok: false, status: 503, error: TURNSTILE_MESSAGES.unavailable };
    }
    console.warn(`[turnstile] token refused (${codes.join(', ') || `HTTP ${res.status}`}).`);
    return { ok: false, status: 400, error: TURNSTILE_MESSAGES.invalid };
  } catch (e) {
    console.error(`[turnstile] siteverify unreachable (${e instanceof Error ? e.name : 'error'}); submission refused.`);
    return { ok: false, status: 503, error: TURNSTILE_MESSAGES.unreachable };
  }
}
