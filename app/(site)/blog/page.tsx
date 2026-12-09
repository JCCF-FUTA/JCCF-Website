import type { Metadata } from 'next';
import { Suspense } from 'react';
import { BlogList, BlogListFallback } from '@/components/blog/BlogList';
import { PageHero } from '@/components/ui/PageHero';
import { getPosts } from '@/lib/data';
import { SITE } from '@/lib/site';

export const revalidate = 300;
export const metadata: Metadata = {
  title: 'Blog',
  description: 'News, devotionals, articles and testimonies from the JCCF FUTA Household.',
  alternates: { canonical: `${SITE.url}/blog`, types: { 'application/rss+xml': `${SITE.url}/blog/rss.xml` } },
};

export default async function BlogPage() {
  const posts = await getPosts();
  return (
    <>
      <PageHero crumb="Blog" compact title="Blog" intro="News from the Household Executive, devotionals to start your day, and stories of what God is doing on campus." />
      <section className="section">
        <div className="container-page">
          {/* The filters read the URL, so they load in the browser; the server sends the first page without them. */}
          <Suspense fallback={<BlogListFallback posts={posts} />}>
            <BlogList posts={posts} />
          </Suspense>
        </div>
      </section>
    </>
  );
}
