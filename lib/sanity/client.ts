import 'server-only';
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

/** GROQ fetch, cached and revalidated on publish by the /api/revalidate webhook (and every 5 min as a safety net). */
export async function sanityFetch<T>(query: string, params: QueryParams = {}): Promise<T | null> {
  if (!client) return null;
  try {
    return await client.fetch<T>(query, params, { next: { revalidate: 300, tags: ['sanity'] } });
  } catch (err) {
    console.error('[sanity] query failed', err);
    return null;
  }
}
