import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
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
    ];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
};

export default nextConfig;
