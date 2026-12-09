import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PortableTextBlock } from 'next-sanity';
import { bodyText, categoryFromType, featuredPost, isCategory, readingMinutes, relatedPosts } from '@/lib/blog';
import { newsletterFromPost } from '@/lib/blog-newsletter';
import type { Post } from '@/lib/types';
// @ts-expect-error plain JS script, no types
import { categoryFromType as scriptCategory, planPostMigration } from '../scripts/migrate-posts-to-blog.mjs';

// The Blog (News & devotionals merged): categories, reading time, related posts, and the migration plan.

const post = (slug: string, category: Post['category'], extra: Partial<Post> = {}): Post =>
  ({ slug, title: slug, category, date: '2026-12-01', excerpt: '', ...extra }) as Post;

test('old types map to the new categories, the same way on the site and in the migration', () => {
  for (const t of ['announcement', 'devotional', 'blog', undefined, null, 'other']) assert.equal(categoryFromType(t), scriptCategory(t));
  assert.deepEqual(['announcement', 'devotional', 'blog', undefined].map(categoryFromType), ['news', 'devotional', 'article', 'news']);
  assert.ok(isCategory('testimony'));
  assert.ok(!isCategory('announcement'));
  assert.ok(!isCategory('constructor'));
});

test('the migration sets a category only where there is none, keeps everything else, and names posts with no slug', () => {
  const plan = planPostMigration([
    { _id: 'a', title: 'Exam week prayer', type: 'announcement', slug: 'exam-week' },
    { _id: 'drafts.b', title: 'Morning manna', type: 'devotional', slug: 'manna' },
    { _id: 'c', title: 'Why we gather', type: 'blog', slug: 'why' },
    { _id: 'd', title: 'Already done', type: 'blog', category: 'testimony', slug: 'done' },
    { _id: 'e', title: 'No address', slug: null },
  ]);
  assert.deepEqual(plan.patches.map((p: { id: string; set: object }) => [p.id, p.set]), [
    ['a', { category: 'news' }], ['drafts.b', { category: 'devotional' }], ['c', { category: 'article' }], ['e', { category: 'news' }],
  ]);
  assert.deepEqual(plan.unchanged, ['d']);
  assert.deepEqual(plan.noSlug, ['No address']);
  // Nothing in a patch removes or overwrites the old type.
  assert.ok(plan.patches.every((p: { set: object }) => !('type' in p.set)));
});

test('reading time counts paragraphs, scripture and pull quotes at 200 words a minute', () => {
  const words = (n: number) => Array.from({ length: n }, () => 'grace').join(' ');
  const body = [
    { _type: 'block', children: [{ _type: 'span', text: words(300) }] },
    { _type: 'scripture', verse: words(80), reference: 'John 3:16' },
    { _type: 'pullQuote', text: words(18) },
    { _type: 'image', caption: 'The choir' },
  ] as unknown as PortableTextBlock[];
  assert.match(bodyText(body), /John 3:16.*The choir$/);
  assert.equal(readingMinutes(body), 2);
  assert.equal(readingMinutes([]), 1);
  assert.equal(readingMinutes(undefined), 1);
});

test('related posts: same category first, never the post itself, three at most', () => {
  const all = [post('a', 'news'), post('b', 'devotional'), post('c', 'news'), post('d', 'article'), post('e', 'devotional'), post('f', 'devotional')];
  assert.deepEqual(relatedPosts(all, all[1]).map((p) => p.slug), ['e', 'f', 'a']);
  assert.deepEqual(relatedPosts(all, all[0]).map((p) => p.slug), ['c', 'b', 'd']);
  assert.deepEqual(relatedPosts([all[0]], all[0]), []);
});

test('the featured post is the newest one marked featured, else the newest', () => {
  const list = [post('new', 'news'), post('star', 'article', { featured: true }), post('old-star', 'news', { featured: true })];
  assert.equal(featuredPost(list)?.slug, 'star');
  assert.equal(featuredPost([post('x', 'news'), post('y', 'news')])?.slug, 'x');
  assert.equal(featuredPost([]), null);
});

test('“Turn into newsletter” makes a draft: title, cover, excerpt and a Read more button to the post', () => {
  const d = newsletterFromPost({ title: ' Freshers’ Summit recap ', slug: 'freshers-recap', excerpt: 'What God did this week.', coverUrl: 'https://cdn.sanity.io/images/p/production/abc-1600x900.jpg', coverAlt: 'Students praying' }, 'https://www.jccffuta.org');
  assert.equal(d.template, 'newsletter');
  assert.equal(d.subject, 'Freshers’ Summit recap');
  assert.equal(d.preheader, 'What God did this week.');
  assert.deepEqual(d.content.hero, { headline: 'Freshers’ Summit recap', highlight: '', subline: 'What God did this week.', imageUrl: 'https://cdn.sanity.io/images/p/production/abc-1600x900.jpg?w=1200&fm=jpg&q=80', imageAlt: 'Students praying' });
  assert.deepEqual(d.content.doc?.content?.at(-1), { type: 'emailButton', attrs: { label: 'Read more', url: 'https://www.jccffuta.org/blog/freshers-recap' } });
  assert.equal(d.audience.subscribers, true);
  // No cover, no excerpt: no picture, and the button alone.
  const bare = newsletterFromPost({ title: 'Notice', slug: 'notice' }, 'https://www.jccffuta.org');
  assert.equal(bare.content.hero?.imageUrl, '');
  assert.equal(bare.content.doc?.content?.length, 1);
});
