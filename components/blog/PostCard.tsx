import Link from 'next/link';
import { CATEGORIES } from '@/lib/blog';
import { formatLongDate } from '@/lib/format';
import type { Post } from '@/lib/types';
import { StatusChip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { SmartImage } from '@/components/ui/SmartImage';

/** One post in the blog grid and in "Keep reading". The whole card is the link. */
export function PostCard({ p, headingLevel = 'h2' }: { p: Post; headingLevel?: 'h2' | 'h3' }) {
  const H = headingLevel;
  const label = CATEGORIES[p.category]?.label ?? 'News';
  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest transition-transform duration-300 hover:-translate-y-1">
      <div className="relative aspect-[16/9]">
        <SmartImage image={p.image} sizes="(min-width: 840px) 33vw, 100vw" fallbackLabel={label} />
      </div>
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex items-center gap-2">
          <StatusChip kind={p.category === 'news' ? 'new' : 'neutral'}>{label}</StatusChip>
          <time dateTime={p.date} className="text-body-sm text-on-surface-variant">{formatLongDate(p.date)}</time>
        </div>
        <H className="text-title-lg font-semibold">
          <Link href={`/blog/${p.slug}`} className="after:absolute after:inset-0">{p.title}</Link>
        </H>
        {p.excerpt && <p className="line-clamp-3 text-body-lg text-on-surface-variant">{p.excerpt}</p>}
        <span className="mt-auto inline-flex h-12 items-center gap-1 text-label-lg font-semibold text-primary">
          Read <Icon name="arrow_forward" size={20} className="transition-transform group-hover:translate-x-1" />
        </span>
      </div>
    </article>
  );
}

/** The newest featured post, large, at the top of /blog. */
export function FeaturedPost({ p }: { p: Post }) {
  const label = CATEGORIES[p.category]?.label ?? 'News';
  return (
    <article className="group relative grid overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest expanded:grid-cols-[3fr_2fr]">
      <div className="relative aspect-[16/9] expanded:aspect-auto expanded:min-h-80">
        <SmartImage image={p.image} sizes="(min-width: 840px) 60vw, 100vw" fallbackLabel={label} priority />
      </div>
      <div className="flex flex-col gap-4 p-6 expanded:justify-center expanded:p-10">
        <div className="flex flex-wrap items-center gap-2">
          <StatusChip kind="new" icon="star">Featured</StatusChip>
          <StatusChip kind="neutral">{label}</StatusChip>
        </div>
        <h2 className="text-headline-md font-semibold text-balance">
          <Link href={`/blog/${p.slug}`} className="after:absolute after:inset-0">{p.title}</Link>
        </h2>
        {p.excerpt && <p className="text-body-lg text-on-surface-variant">{p.excerpt}</p>}
        <p className="text-body-md text-on-surface-variant">
          <time dateTime={p.date}>{formatLongDate(p.date)}</time>{p.author ? ` · ${p.author}` : ''}
        </p>
        <span className="inline-flex h-12 items-center gap-1 text-label-lg font-semibold text-primary">
          Read the post <Icon name="arrow_forward" size={20} className="transition-transform group-hover:translate-x-1" />
        </span>
      </div>
    </article>
  );
}
