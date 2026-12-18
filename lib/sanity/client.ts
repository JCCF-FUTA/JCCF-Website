import 'server-only';
import { draftMode } from 'next/headers';
import { createClient, type QueryParams } from 'next-sanity';
import { apiVersion, dataset, projectId } from './env';

const client = projectId
  ? createClient({
      projectId,
      dataset,
      apiVersion,
      // Not the CDN: right after a publish the webhook rebuilds pages, and the CDN can still hand back the old
      // copy, which would then be cached for another 5 minutes. Next's own cache keeps request counts low.
      useCdn: false,
      token: process.env.SANITY_API_READ_TOKEN || undefined,
      perspective: 'published',
    })
  : null;

// Preview (Settings → Preview, executives only): drafts over published, never cached. Needs a token, since
// drafts aren't public even in a public dataset.
const previewToken = process.env.SANITY_API_READ_TOKEN || process.env.SANITY_API_WRITE_TOKEN;
const previewClient = client && previewToken ? client.withConfig({ token: previewToken, perspective: 'drafts' }) : null;

/** Draft mode is on for this request (/api/preview). False outside a request, e.g. at build time. */
async function previewing() {
  try { return (await draftMode()).isEnabled; } catch { return false; }
}

/** GROQ fetch, cached and revalidated on publish by the /api/revalidate webhook (and every 5 min as a safety net). */
export async function sanityFetch<T>(query: string, params: QueryParams = {}): Promise<T | null> {
  if (!client) return null;
  if (previewClient && (await previewing())) {
    try { return await previewClient.fetch<T>(query, params, { cache: 'no-store' }); } catch (err) { console.error('[sanity] preview query failed', err); return null; }
  }
  try {
    return await client.fetch<T>(query, params, { next: { revalidate: 300, tags: ['sanity'] } });
  } catch (err) {
    console.error('[sanity] query failed', err);
    return null;
  }
}
