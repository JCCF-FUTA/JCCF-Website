import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PostCard } from '@/components/blog/PostCard';
import { ShareButtons } from '@/components/blog/ShareButtons';
import { Crumbs } from '@/components/site/Crumbs';
import { Icon } from '@/components/ui/Icon';
import { RichText } from '@/components/ui/RichText';
import { SmartImage } from '@/components/ui/SmartImage';
import { CATEGORIES, readingMinutes, relatedPosts } from '@/lib/blog';
import { getPost, getPosts } from '@/lib/data';
import { formatLongDate } from '@/lib/format';
import { SITE } from '@/lib/site';

export const revalidate = 300;

export async function generateStaticParams() {
  return (await getPosts()).map((p) => ({ slug: p.slug }));
}

/** A share-sized cover: Sanity crops it to 1200×630 JPEG; a local picture gets the full address. */
function shareImage(url?: string) {
  if (!url) return undefined;
  if (url.startsWith('https://cdn.sanity.io/')) return `${url}?w=1200&h=630&fit=crop&fm=jpg`;
  return url.startsWith('/') ? `${SITE.url}${url}` : url;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const p = await getPost((await params).slug);
  if (!p) return {};
  const url = `${SITE.url}/blog/${p.slug}`;
  const image = shareImage(p.image?.url);
  return {
    title: p.title,
    description: p.excerpt,
    alternates: { canonical: url },
    openGraph: {
      type: 'article', url, title: p.title, description: p.excerpt, publishedTime: p.date,
      authors: p.author ? [p.author] : undefined, section: CATEGORIES[p.category]?.label,
      images: image ? [{ url: image, width: 1200, height: 630, alt: p.image?.alt ?? '' }] : undefined,
    },
    twitter: { card: image ? 'summary_large_image' : 'summary', title: p.title, description: p.excerpt, images: image ? [image] : undefined },
  };
}

export default async function BlogPostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [p, all] = await Promise.all([getPost(slug), getPosts()]);
  if (!p) notFound();
  const url = `${SITE.url}/blog/${p.slug}`;
  const cat = CATEGORIES[p.category] ?? CATEGORIES.news;
  const minutes = readingMinutes(p.body);
  const related = relatedPosts(all, p);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: p.title,
    description: p.excerpt,
    image: shareImage(p.image?.url),
    datePublished: p.date,
    articleSection: cat.label,
    author: p.author ? { '@type': 'Person', name: p.author, jobTitle: p.authorRole } : { '@type': 'Organization', name: SITE.fullName },
    publisher: { '@type': 'Organization', name: SITE.fullName, logo: { '@type': 'ImageObject', url: `${SITE.url}/brand/jccf-logo.png` } },
    mainEntityOfPage: url,
  };

  return (
    <article>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <div data-scroll-progress className="fixed inset-x-0 top-0 z-[55] h-0.5 origin-left bg-primary" style={{ transform: 'scaleX(0)' }} aria-hidden="true" />
      <header className="theme-stage">
        <div className="container-page flex flex-col gap-5 hero-top pb-12 expanded:pb-16">
          <Crumbs items={[{ label: 'Blog', href: '/blog' }, { label: cat.plural, href: `/blog?category=${p.category}` }]} />
          <h1 data-snow="heading" className="type-display max-w-[22ch] text-display-lg text-balance" data-hero-item style={{ '--d': 1 } as React.CSSProperties}>{p.title}</h1>
          <p data-hero-item style={{ '--d': 2 } as React.CSSProperties} className="flex flex-wrap gap-x-2 text-body-lg text-on-stage-variant">
            {p.author && <span>{p.author}{p.authorRole ? `, ${p.authorRole}` : ''}</span>}
            {p.author && <span aria-hidden="true">·</span>}
            <time dateTime={p.date}>{formatLongDate(p.date)}</time>
            <span aria-hidden="true">·</span>
            <span>{minutes} min read</span>
          </p>
        </div>
      </header>

      {p.image?.url && (
        <div className="container-page pt-10">
          <figure className="mx-auto max-w-prose">
            <div className="relative aspect-[16/9] overflow-hidden rounded-xl" data-reveal="image">
              <SmartImage image={p.image} sizes="(min-width: 840px) 672px, 100vw" priority />
            </div>
          </figure>
        </div>
      )}

      <div className="container-page section">
        <RichText value={p.body} className="mx-auto" />
        <div className="mx-auto mt-12 flex max-w-prose flex-col gap-6 border-t border-outline-variant pt-6">
          <ShareButtons url={url} title={p.title} />
          <Link href="/blog" className="inline-flex h-12 items-center gap-1 self-start text-label-lg font-semibold text-primary">
            <Icon name="arrow_back" size={20} /> All posts
          </Link>
        </div>
      </div>

      {related.length > 0 && (
        <section aria-labelledby="related-title" className="section pt-0">
          <div className="container-page">
            <h2 id="related-title" className="mb-8 text-headline-md font-semibold">Keep reading</h2>
            <ul className="grid gap-6 medium:grid-cols-2 expanded:grid-cols-3">
              {related.map((r) => <li key={r.slug}><PostCard p={r} headingLevel="h3" /></li>)}
            </ul>
          </div>
        </section>
      )}
    </article>
  );
}
