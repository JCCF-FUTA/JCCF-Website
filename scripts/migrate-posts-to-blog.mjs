/**
 * npm run migrate:blog            → dry run: shows what would change, changes nothing
 * npm run migrate:blog -- --apply → writes
 *
 * News & devotionals became the Blog (Dec 2026). Every post now has a Category (News, Devotional, Article,
 * Testimony) in place of the old Type (Announcement, Devotional, Blog post). This sets the category on each
 * post that has none, from its old type:
 *
 *   announcement (or no type) → news      devotional → devotional      blog → article
 *
 * Nothing is deleted: the old type stays on each document (hidden in Studio once a category is set), and
 * posts that already have a category are left alone, so it is safe to run again. Drafts are updated too.
 * The site already reads old posts correctly before this runs; it just makes Studio show the category.
 *
 * Needs NEXT_PUBLIC_SANITY_PROJECT_ID and, for --apply, SANITY_API_WRITE_TOKEN (from .env.local if present).
 * Prints counts and post titles only.
 */
import { createClient } from '@sanity/client';
import { pathToFileURL } from 'node:url';

/** Old type → new category. Kept in step with categoryFromType in lib/blog.ts (tests check both). */
export const categoryFromType = (type) => (type === 'devotional' ? 'devotional' : type === 'blog' ? 'article' : 'news');

/** What the migration would do to these posts: the patches, and the posts it leaves alone. */
export function planPostMigration(docs) {
  const patches = [];
  const unchanged = [];
  const noSlug = [];
  for (const d of docs) {
    if (!d.slug) noSlug.push(d.title || d._id);
    if (d.category) { unchanged.push(d._id); continue; }
    patches.push({ id: d._id, title: d.title || '(untitled)', from: d.type ?? null, set: { category: categoryFromType(d.type) } });
  }
  return { patches, unchanged, noSlug };
}

async function main() {
  const apply = process.argv.includes('--apply');
  const env = (k) => process.env[k];
  const missing = ['NEXT_PUBLIC_SANITY_PROJECT_ID', ...(apply ? ['SANITY_API_WRITE_TOKEN'] : [])].filter((k) => !env(k));
  if (missing.length) {
    console.error(`[blog] Needs ${missing.join(', ')}. Nothing was changed.`);
    process.exit(1);
  }
  const client = createClient({
    projectId: env('NEXT_PUBLIC_SANITY_PROJECT_ID'),
    dataset: env('NEXT_PUBLIC_SANITY_DATASET') || 'production',
    apiVersion: '2025-10-01',
    token: env('SANITY_API_WRITE_TOKEN') || env('SANITY_API_READ_TOKEN') || undefined,
    useCdn: false,
    perspective: 'raw', // published posts and drafts
  });

  const docs = await client.fetch(`*[_type == "post"] | order(date desc) { _id, title, type, category, "slug": slug.current }`);
  const { patches, unchanged, noSlug } = planPostMigration(docs);

  console.log(`[blog] ${docs.length} post documents (drafts included). ${unchanged.length} already have a category.`);
  const counts = patches.reduce((m, p) => ({ ...m, [p.set.category]: (m[p.set.category] ?? 0) + 1 }), {});
  console.log(`[blog] ${patches.length} to update: ${Object.entries(counts).map(([c, n]) => `${n} → ${c}`).join(', ') || 'none'}.`);
  for (const p of patches) console.log(`  ${p.id.startsWith('drafts.') ? '(draft) ' : ''}${p.title}: ${p.from ?? 'no type'} → ${p.set.category}`);
  if (noSlug.length) console.log(`[blog] ${noSlug.length} without a web address (slug), so not on the site until one is added: ${noSlug.join('; ')}`);

  if (!apply) {
    console.log(patches.length ? '\n[blog] Dry run: nothing was changed. Run again with --apply to write.' : '\n[blog] Nothing to do.');
    return;
  }
  if (!patches.length) { console.log('[blog] Nothing to do.'); return; }
  // In batches, so one huge transaction can't time out.
  for (let i = 0; i < patches.length; i += 50) {
    const tx = client.transaction();
    for (const p of patches.slice(i, i + 50)) tx.patch(p.id, (q) => q.setIfMissing(p.set));
    await tx.commit({ visibility: 'async' });
  }
  console.log(`[blog] Done: ${patches.length} posts updated. The site refreshes through the Sanity webhook.`);
}

// Run only when called as a script (the tests import the plan without touching Sanity).
if (process.argv[1]?.endsWith('migrate-posts-to-blog.mjs') && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => { console.error('[blog] Failed:', err.message); process.exit(1); });
}
