import type { MetadataRoute } from 'next';
import { SITE } from '@/lib/site';

/** Web app manifest (/manifest.webmanifest): the name and icons browsers and Google use for the site. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: SITE.name,
    short_name: SITE.name,
    description: SITE.description,
    start_url: '/',
    display: 'browser',
    theme_color: '#C8102E',
    background_color: '#FFFFFF',
    icons: [
      { src: '/icon.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
  };
}
