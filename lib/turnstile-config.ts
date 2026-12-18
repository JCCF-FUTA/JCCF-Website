/**
 * Cloudflare Turnstile settings shared by the forms (browser) and lib/turnstile.ts (server).
 * Nothing secret here: the site key is public by design (it's in every page's HTML). The secret key lives
 * only in Vercel as TURNSTILE_SECRET_KEY.
 */

/** The JCCF FUTA widget's site key. NEXT_PUBLIC_TURNSTILE_SITE_KEY overrides it (e.g. a preview's own widget). */
const JCCF_SITE_KEY = '0x4AAAAAAGsYCQmOaQYYM-Z5';

/** Live builds always show the widget; local development only when a key is set (forms work without one). */
export const TURNSTILE_SITE_KEY: string | undefined =
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || (process.env.NODE_ENV === 'production' ? JCCF_SITE_KEY : undefined);

/**
 * One action per form: the widget is rendered with it and the server checks Cloudflare reports the same one,
 * so a token solved on one form can't be used on another. Keyed by the table the form saves to.
 */
export const TURNSTILE_ACTIONS = {
  newsletter_subscribers: 'newsletter',
  contact_messages: 'contact',
  prayer_requests: 'prayer',
  testimonies: 'testimony',
} as const;
export type TurnstileAction = (typeof TURNSTILE_ACTIONS)[keyof typeof TURNSTILE_ACTIONS];

/** Where a token may have been solved. TURNSTILE_HOSTNAMES (comma-separated) replaces this, e.g. for a preview. */
export const TURNSTILE_HOSTNAMES = ['www.jccffuta.org', 'jccffuta.org'];
