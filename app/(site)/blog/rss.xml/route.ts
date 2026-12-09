import { CATEGORIES } from '@/lib/blog';
import { getPosts } from '@/lib/data';
import { SITE } from '@/lib/site';

export const revalidate = 300;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

/** RSS 2.0 feed of the newest 30 posts, for feed readers and the newsletter tools that read RSS. */
export async function GET() {
  const posts = (await getPosts()).slice(0, 30);
  const items = posts.map((p) => {
    const link = `${SITE.url}/blog/${p.slug}`;
    return `    <item>
      <title>${esc(p.title)}</title>
      <link>${link}</link>
      <guid isPermaLink="true">${link}</guid>
      <pubDate>${new Date(p.date).toUTCString()}</pubDate>
      <category>${esc(CATEGORIES[p.category]?.label ?? 'News')}</category>${p.excerpt ? `
      <description>${esc(p.excerpt)}</description>` : ''}${p.author ? `
      <dc:creator>${esc(p.author)}</dc:creator>` : ''}
    </item>`;
  });
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>${esc(`${SITE.name} Blog`)}</title>
    <link>${SITE.url}/blog</link>
    <atom:link href="${SITE.url}/blog/rss.xml" rel="self" type="application/rss+xml" />
    <description>News, devotionals, articles and testimonies from the ${esc(SITE.fullName)}, FUTA.</description>
    <language>en-NG</language>${posts[0] ? `
    <lastBuildDate>${new Date(posts[0].date).toUTCString()}</lastBuildDate>` : ''}
${items.join('\n')}
  </channel>
</rss>
`;
  return new Response(xml, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
}
