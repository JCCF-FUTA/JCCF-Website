import type { PortableTextBlock } from 'next-sanity';
import type { Post, PostCategory } from './types';

/** Blog categories, in the order the filter chips show them. The URL uses the key: /blog?category=devotional */
export const CATEGORIES: Record<PostCategory, { label: string; plural: string }> = {
  news: { label: 'News', plural: 'News' },
  devotional: { label: 'Devotional', plural: 'Devotionals' },
  article: { label: 'Article', plural: 'Articles' },
  testimony: { label: 'Testimony', plural: 'Testimonies' },
};

export const isCategory = (v: unknown): v is PostCategory => typeof v === 'string' && Object.hasOwn(CATEGORIES, v);

/** Old type (announcement/devotional/blog) → category, as the migration and the query do it. */
export const categoryFromType = (type?: string | null): PostCategory => (type === 'devotional' ? 'devotional' : type === 'blog' ? 'article' : 'news');

/** All the readable text in a post body (paragraphs, scripture, pull quotes, captions). */
export function bodyText(body?: PortableTextBlock[]): string {
  const out: string[] = [];
  for (const b of body ?? []) {
    const block = b as unknown as Record<string, unknown>;
    if (Array.isArray(block.children)) out.push((block.children as { text?: string }[]).map((c) => c.text ?? '').join(''));
    for (const k of ['verse', 'reference', 'text', 'caption'] as const) if (typeof block[k] === 'string') out.push(block[k] as string);
  }
  return out.join(' ').replace(/\s+/g, ' ').trim();
}

/** Minutes to read at 200 words a minute, at least 1. */
export function readingMinutes(body?: PortableTextBlock[]): number {
  const words = bodyText(body).split(' ').filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

/** Three other posts: same category first (newest first), then the newest of the rest. */
export function relatedPosts(all: Post[], current: Pick<Post, 'slug' | 'category'>, n = 3): Post[] {
  const others = all.filter((p) => p.slug !== current.slug);
  const same = others.filter((p) => p.category === current.category);
  const rest = others.filter((p) => p.category !== current.category);
  return [...same, ...rest].slice(0, n);
}

/** The post shown large at the top of /blog: the newest featured one, else the newest. */
export const featuredPost = (posts: Post[]) => posts.find((p) => p.featured) ?? posts[0] ?? null;
