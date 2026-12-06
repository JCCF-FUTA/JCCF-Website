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
    ],
  },
  // The Alumni page was removed (Dec 2026); old links land on Leadership.
  async redirects() {
    return [{ source: '/alumni', destination: '/leadership', permanent: true }];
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
