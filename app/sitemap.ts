import type { MetadataRoute } from 'next';
import { getFellowships, getPosts, getProgrammes, getSermons } from '@/lib/data';
import { getPublicScholarships } from '@/lib/scholarships/public';
import { showBlog, SITE } from '@/lib/site';

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [fellowships, programmes, posts, sermons, scholarships] = await Promise.all([getFellowships(), getProgrammes(), getPosts(), getSermons(), getPublicScholarships()]);
  // Blog is left out until it has 3 or more published posts (as in the menu).
  const blog = showBlog(posts.length);
  const pages = ['', '/about', '/leadership', '/fellowships', '/join-jccf', '/programmes', '/media', '/give', '/prayer', '/contact', ...(blog ? ['/blog'] : []), '/programmes/past', '/testimonies'];
  return [
    ...pages.map((p) => ({ url: `${SITE.url}${p}`, changeFrequency: 'weekly' as const, priority: p === '' ? 1 : 0.7 })),
    // lastmod: when an opportunity or the watchlist last changed.
    { url: `${SITE.url}/scholarships`, changeFrequency: 'daily' as const, priority: 0.8, ...(scholarships.lastModified ? { lastModified: scholarships.lastModified } : {}) },
    ...['/privacy', '/terms'].map((p) => ({ url: `${SITE.url}${p}`, changeFrequency: 'yearly' as const, priority: 0.3 })),
    ...fellowships.map((f) => ({ url: `${SITE.url}/fellowships/${f.slug}`, changeFrequency: 'monthly' as const, priority: 0.6 })),
    ...programmes.map((p) => ({ url: `${SITE.url}/programmes/${p.slug}`, lastModified: p.start, priority: 0.6 })),
    ...sermons.map((s) => ({ url: `${SITE.url}/media/${s.slug}`, lastModified: s.date, priority: 0.5 })),
    ...(blog ? posts : []).map((p) => ({ url: `${SITE.url}/blog/${p.slug}`, lastModified: p.date, priority: 0.5 })),
  ];
}
