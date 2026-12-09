'use client';

import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { CATEGORIES, featuredPost, isCategory } from '@/lib/blog';
import type { Post, PostCategory } from '@/lib/types';
import { Button } from '@/components/ui/Button';
import { filterChipClasses } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { FeaturedPost, PostCard } from './PostCard';

const PAGE = 9;

/** Write the filters into the address bar without a reload, so a filtered view can be shared (?category=devotional). */
function writeUrl(category: PostCategory | null, q: string) {
  const params = new URLSearchParams();
  if (category) params.set('category', category);
  if (q.trim()) params.set('q', q.trim());
  window.history.replaceState(null, '', `${window.location.pathname}${params.size ? `?${params}` : ''}`);
}

const matches = (p: Post, words: string[]) => {
  const hay = `${p.title} ${p.excerpt ?? ''} ${p.author ?? ''}`.toLowerCase();
  return words.every((w) => hay.includes(w));
};

/**
 * /blog: the featured post, then category chips, a search box and the grid with "Show more". The category and
 * search live in the URL. Every post is already on the page (lists carry no body), so filtering is instant.
 */
export function BlogList({ posts }: { posts: Post[] }) {
  const params = useSearchParams();
  const fromUrl = params.get('category');
  const [category, setCategory] = useState<PostCategory | null>(isCategory(fromUrl) ? fromUrl : null);
  const [q, setQ] = useState(params.get('q') ?? '');
  const [shown, setShown] = useState(PAGE);

  const present = useMemo(() => (Object.keys(CATEGORIES) as PostCategory[]).filter((c) => posts.some((p) => p.category === c)), [posts]);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const filtering = Boolean(category || words.length);
  const featured = filtering ? null : featuredPost(posts);
  const list = posts.filter((p) => p !== featured && (!category || p.category === category) && matches(p, words));

  const pick = (c: PostCategory | null) => { setCategory(c); setShown(PAGE); writeUrl(c, q); };
  const search = (v: string) => { setQ(v); setShown(PAGE); writeUrl(category, v); };

  return (
    <div className="flex flex-col gap-10">
      {featured && <FeaturedPost p={featured} />}

      {posts.length > 0 && <div className="flex flex-col gap-4 expanded:flex-row expanded:items-center expanded:justify-between">
        {present.length > 1 && (
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 py-2 medium:mx-0 medium:flex-wrap medium:px-0 [&>*]:shrink-0" role="group" aria-label="Filter by category">
            {[null, ...present].map((c) => {
              const selected = category === c;
              return (
                <button key={c ?? 'all'} type="button" aria-pressed={selected} onClick={() => pick(c)} className={filterChipClasses(selected)}>
                  {selected && <Icon name="check" size={16} />}
                  {c ? CATEGORIES[c].plural : 'All posts'}
                </button>
              );
            })}
          </div>
        )}
        <form role="search" onSubmit={(e) => e.preventDefault()} className="expanded:w-80">
          <label className="flex h-12 items-center gap-2 rounded-xl bg-surface-container px-4">
            <Icon name="search" className="text-on-surface-variant" />
            <span className="sr-only">Search the blog</span>
            <input
              type="search"
              value={q}
              onChange={(e) => search(e.target.value)}
              placeholder="Search posts"
              enterKeyHint="search"
              className="min-w-0 flex-1 bg-transparent text-body-lg text-on-surface outline-none placeholder:text-on-surface-variant"
            />
          </label>
        </form>
      </div>}

      <div aria-live="polite">
        {list.length ? (
          <ul className="grid gap-6 medium:grid-cols-2 expanded:grid-cols-3">
            {list.slice(0, shown).map((p) => <li key={p.slug}><PostCard p={p} /></li>)}
          </ul>
        ) : (
          <div className="flex flex-col items-start gap-4 rounded-xl border border-dashed border-outline-variant p-6">
            <p className="text-body-lg">
              {words.length ? <>No posts match “{q.trim()}”{category ? ` in ${CATEGORIES[category].plural}` : ''}.</> : category ? `No ${CATEGORIES[category].plural.toLowerCase()} yet.` : 'No posts yet. News, devotionals and stories will appear here.'}
            </p>
            {filtering && <Button variant="outlined" icon="close" onClick={() => { setCategory(null); setQ(''); writeUrl(null, ''); }}>Clear the filters</Button>}
          </div>
        )}
      </div>

      {shown < list.length && (
        <div className="flex justify-center">
          <Button variant="outlined" icon="add" onClick={() => setShown((n) => n + PAGE)}>Show more posts</Button>
        </div>
      )}
    </div>
  );
}

/** What the server sends before the filters load: the first page, no controls. */
export function BlogListFallback({ posts }: { posts: Post[] }) {
  const featured = featuredPost(posts);
  return (
    <div className="flex flex-col gap-10">
      {featured && <FeaturedPost p={featured} />}
      <ul className="grid gap-6 medium:grid-cols-2 expanded:grid-cols-3">
        {posts.filter((p) => p !== featured).slice(0, PAGE).map((p) => <li key={p.slug}><PostCard p={p} /></li>)}
      </ul>
    </div>
  );
}
