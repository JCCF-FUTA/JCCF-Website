import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { sanityWriteClient } from '@/lib/sanity/write';

/** The Join guide fields that hold this semester's dates. */
const DATE_FIELDS = ['applicationWindow', 'timing'] as const;

const sameDates = (a: Record<string, unknown> | null, b: Record<string, unknown> | null) =>
  DATE_FIELDS.every((f) => JSON.stringify(a?.[f] ?? null) === JSON.stringify(b?.[f] ?? null));

/**
 * When the Join guide's semester dates last changed: the newest publish (Settings → History) that changed
 * them, else when the Join guide document itself was last saved. Null when there's no Join guide yet;
 * undefined when it can't be told (no Sanity and no history).
 */
export async function joinDatesChanged(sb: SupabaseClient | null): Promise<string | null | undefined> {
  if (sb) {
    const { data, error } = await sb.from('content_versions').select('created_at, before, after, undone_at').eq('doc_id', 'joinGuide').order('created_at', { ascending: false }).limit(50);
    if (!error) {
      const hit = (data ?? []).find((v) => !v.undone_at && !sameDates(v.before as Record<string, unknown> | null, v.after as Record<string, unknown> | null));
      if (hit) return hit.created_at as string;
    }
  }
  const client = sanityWriteClient();
  if (!client) return undefined;
  const doc = await client.fetch<{ _updatedAt?: string; applicationWindow?: string } | null>(`*[_id == "joinGuide"][0]{ _updatedAt, applicationWindow }`).catch(() => undefined);
  if (doc === undefined) return undefined;
  return doc?.applicationWindow ? doc._updatedAt ?? null : null;
}
