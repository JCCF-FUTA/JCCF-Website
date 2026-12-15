/**
 * Content-Security-Policy for the whole site (next.config.ts → headers()). Pure, so it can be tested.
 *
 * Only what the site loads is allowed: our own files, the Sanity image CDN, Cloudinary (images, sermon
 * audio and signed uploads), YouTube (thumbnails and the lite embed, youtube-nocookie), the Telegram post
 * widget, Cloudflare Turnstile, Google Fonts (newsletter previews), Supabase (backoffice uploads and
 * sign-in) and, only when a feed is configured, the Behold Instagram widget.
 *
 * script-src never has a bare `https:` or `*`: only 'self' and the two hosts that serve scripts we use.
 * YouTube needs no script (the lite embed is our own code plus an iframe, frame-src).
 *
 * Scripts and styles allow 'unsafe-inline': pages are statically generated and revalidated (ISR), and
 * nonces would make every page render on each request (node_modules/next/dist/docs/01-app/02-guides/
 * content-security-policy.md, "Without Nonces"). Every other directive is a strict allow-list, so injected
 * markup still can't load scripts from anywhere else, frame the site, or post forms elsewhere.
 */

export type CspOptions = {
  dev?: boolean;
  /** Vercel preview deployments show the Vercel toolbar (vercel.live). */
  preview?: boolean;
  /** NEXT_PUBLIC_BEHOLD_FEED_ID is set: the Instagram strip loads Behold's widget. */
  behold?: boolean;
  /** The sermon upload pages: ffmpeg.wasm converts audio in a Web Worker. */
  wasm?: boolean;
};

const BEHOLD = {
  script: ['https://w.behold.so'],
  connect: ['https://feeds.behold.so', 'https://w.behold.so'],
  img: ['https://behold.pictures', 'https://*.behold.pictures', 'https://*.cdninstagram.com', 'https://*.fbcdn.net'],
  media: ['https://*.cdninstagram.com', 'https://*.fbcdn.net'],
};

export function contentSecurityPolicy(o: CspOptions = {}): string {
  const behold = (k: keyof typeof BEHOLD) => (o.behold ? BEHOLD[k] : []);
  const vercel = o.preview ? ['https://vercel.live'] : [];
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': [
      "'self'", "'unsafe-inline'",
      ...(o.dev ? ["'unsafe-eval'"] : []),
      ...(o.wasm ? ["'wasm-unsafe-eval'"] : []),
      'https://challenges.cloudflare.com', 'https://telegram.org', ...behold('script'), ...vercel,
    ],
    'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', ...vercel],
    'img-src': [
      "'self'", 'data:', 'blob:',
      'https://cdn.sanity.io', 'https://res.cloudinary.com', 'https://i.ytimg.com', 'https://*.supabase.co',
      ...behold('img'), ...vercel, ...(o.preview ? ['https://vercel.com'] : []),
    ],
    'font-src': ["'self'", 'data:', 'https://fonts.gstatic.com', ...(o.preview ? ['https://vercel.live', 'https://assets.vercel.com'] : [])],
    'connect-src': [
      "'self'",
      'https://*.supabase.co', 'https://api.cloudinary.com', 'https://res.cloudinary.com', 'https://challenges.cloudflare.com',
      ...behold('connect'), ...vercel, ...(o.preview ? ['wss://ws-us3.pusher.com'] : []),
      ...(o.dev ? ['ws:', 'wss:'] : []),
    ],
    'media-src': ["'self'", 'blob:', 'https://res.cloudinary.com', 'https://cdn.sanity.io', ...behold('media')],
    'frame-src': [
      'https://www.youtube-nocookie.com', 'https://www.youtube.com', 'https://challenges.cloudflare.com',
      'https://t.me', 'https://oauth.telegram.org', ...vercel,
    ],
    'worker-src': ["'self'", ...(o.wasm ? ['blob:'] : [])],
    'manifest-src': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    // Signing in posts to our own server action, which sends the browser on to Supabase and Google.
    'form-action': ["'self'", 'https://*.supabase.co', 'https://accounts.google.com'],
    'frame-ancestors': ["'none'"],
  };
  const parts = Object.entries(directives).map(([k, v]) => `${k} ${[...new Set(v)].join(' ')}`);
  if (!o.dev) parts.push('upgrade-insecure-requests');
  return parts.join('; ');
}

/**
 * Sanity Studio (/studio) talks to many Sanity hosts that change with its version, so its connections,
 * images and frames aren't listed. Its scripts are: Studio is bundled into our own build, so scripts come
 * from 'self' (plus inline, as on every page) and Sanity's bridge script (next-sanity loads
 * https://core.sanity-cdn.com/bridge.js). Before Dec 2026 this policy had no script-src at all, which
 * allowed scripts from any site on /studio.
 */
export const STUDIO_CSP = "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; script-src 'self' 'unsafe-inline' https://core.sanity-cdn.com";
