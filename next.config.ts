import type { NextConfig } from 'next';
import { contentSecurityPolicy, STUDIO_CSP, supabaseOrigin } from './lib/csp';

const nextConfig: NextConfig = {
  // No X-Powered-By: Next.js header.
  poweredByHeader: false,
  // The local fellowship sheet is read at request time on revalidation, so ship it with every route.
  outputFileTracingIncludes: { '/**': ['./content/fellowships.csv'] },
  // Admin fellowship form uploads logos and photos (shrunk in the browser first). Vercel caps requests at 4.5 MB.
  experimental: { serverActions: { bodySizeLimit: '4mb' } },
  images: {
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [
      { protocol: 'https', hostname: 'i.ytimg.com' },
      { protocol: 'https', hostname: 'cdn.sanity.io' },
      // Household Executive photos (contact lists, uploaded in the admin)
      { protocol: 'https', hostname: 'res.cloudinary.com' },
    ],
  },
  // Old addresses that moved (Dec 2026): Alumni → Leadership; News and Devotionals became the Blog;
  // the Gallery became photos on each past programme.
  async redirects() {
    return [
      { source: '/alumni', destination: '/leadership', permanent: true },
      // The admin lives at /backoffice; /admin/... links (e.g. /admin/messages) land in the same place
      { source: '/admin', destination: '/backoffice', permanent: false },
      { source: '/admin/:path*', destination: '/backoffice/:path*', permanent: false },
      { source: '/news', destination: '/blog?category=news', permanent: true },
      { source: '/news/:slug', destination: '/blog/:slug', permanent: true },
      { source: '/devotionals', destination: '/blog?category=devotional', permanent: true },
      { source: '/devotionals/:slug', destination: '/blog/:slug', permanent: true },
      { source: '/gallery', destination: '/programmes/past', permanent: true },
      { source: '/gallery/:path*', destination: '/programmes/past', permanent: true },
      // Backoffice sections (Group 8): plain addresses for each section, and old pages that moved.
      { source: '/backoffice/inbox', destination: '/backoffice/messages', permanent: false },
      { source: '/backoffice/audience', destination: '/backoffice/subscribers', permanent: false },
      { source: '/backoffice/emails', destination: '/backoffice/newsletters', permanent: false },
      { source: '/backoffice/opportunities', destination: '/backoffice/scholarships', permanent: false },
      { source: '/backoffice/units', destination: '/backoffice/settings/units', permanent: false },
      { source: '/backoffice/units/:path*', destination: '/backoffice/settings/units/:path*', permanent: false },
      { source: '/backoffice/programme-types', destination: '/backoffice/settings/programme-types', permanent: false },
      { source: '/backoffice/programme-types/:path*', destination: '/backoffice/settings/programme-types/:path*', permanent: false },
      // Group 9: six places (Home, Inbox, Content, Messages, People, Settings).
      { source: '/backoffice/home', destination: '/backoffice', permanent: false },
      { source: '/backoffice/dashboard', destination: '/backoffice', permanent: false },
      { source: '/backoffice/people', destination: '/backoffice/subscribers', permanent: false },
      { source: '/backoffice/scholarships/overview', destination: '/backoffice/scholarships', permanent: false },
      { source: '/backoffice/automatic', destination: '/backoffice/automations', permanent: false },
      { source: '/backoffice/drafts', destination: '/backoffice/newsletters?filter=drafts', permanent: false },
      { source: '/backoffice/sent', destination: '/backoffice/newsletters?filter=sent', permanent: false },
      { source: '/backoffice/new-message', destination: '/backoffice/newsletters/new', permanent: false },
      { source: '/backoffice/new-generation', destination: '/backoffice/settings/new-generation', permanent: false },
      { source: '/backoffice/system', destination: '/backoffice/settings/system', permanent: false },
      { source: '/backoffice/settings/overview', destination: '/backoffice/settings', permanent: false },
      { source: '/backoffice/settings/fellowships', destination: '/backoffice/fellowships', permanent: false },
      { source: '/backoffice/settings/blog', destination: '/backoffice/blog', permanent: false },
      { source: '/backoffice/settings/leaders', destination: '/backoffice/leaders', permanent: false },
      { source: '/backoffice/contacts/birthdays', destination: '/backoffice/birthdays', permanent: false },
    ];
  },
  async headers() {
    // lib/csp.ts. When two entries match a path, the later one wins: sermon uploads and Studio come last.
    const csp = {
      dev: process.env.NODE_ENV === 'development',
      preview: process.env.VERCEL_ENV === 'preview',
      behold: Boolean(process.env.NEXT_PUBLIC_BEHOLD_FEED_ID),
      supabase: supabaseOrigin(process.env.NEXT_PUBLIC_SUPABASE_URL),
    };
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: contentSecurityPolicy(csp) },
          // Older browsers that don't read frame-ancestors: no page is ever shown inside another site's frame.
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          // Two years, every subdomain, preload list. Every subdomain must serve HTTPS first (README).
          ...(csp.dev ? [] : [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' }]),
          // Our pages get their own browsing context group; Google sign-in and Telegram popups still work.
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
        ],
      },
      {
        // Add sermon / Edit sermon: audio is converted in the browser with ffmpeg.wasm in a Web Worker.
        source: '/backoffice/sermons/:path*',
        headers: [{ key: 'Content-Security-Policy', value: contentSecurityPolicy({ ...csp, wasm: true }) }],
      },
      {
        // A programme's sermon slots use the same audio upload.
        source: '/backoffice/programmes/:path*',
        headers: [{ key: 'Content-Security-Policy', value: contentSecurityPolicy({ ...csp, wasm: true }) }],
      },
      {
        // That worker and ffmpeg itself (scripts/copy-ffmpeg.mjs). A worker follows the CSP of its own
        // script's response, not the page's, so these files need 'wasm-unsafe-eval' too.
        source: '/ffmpeg/:path*',
        headers: [{ key: 'Content-Security-Policy', value: contentSecurityPolicy({ ...csp, wasm: true }) }],
      },
      {
        // The Studio is in no menu and never indexed (it keeps its own Sanity login).
        source: '/studio/:path*',
        headers: [{ key: 'Content-Security-Policy', value: STUDIO_CSP }, { key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      },
    ];
  },
};

export default nextConfig;
