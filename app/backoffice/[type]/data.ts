import 'server-only';
import { SPECS, type ContentSpec } from '@/lib/admin-content/specs';
import { sanityWriteClient } from '@/lib/sanity/write';

export type AdminDoc = Record<string, unknown> & { _id: string; _updatedAt?: string };

const PUBLISHED = `!(_id in path("drafts.**"))`;
/** Draft changes made in the Studio and not published yet. */
const HAS_DRAFT = `"hasDraft": defined(*[_id == "drafts." + ^._id][0]._id)`;

export const specFor = (key: string): ContentSpec | null => (Object.hasOwn(SPECS, key) ? SPECS[key] : null);

/** Every published document of a type, whole (lists are short: tens to a few hundred). Null without a write token. */
export async function listDocs(spec: ContentSpec): Promise<{ list: AdminDoc[]; error?: string } | null> {
  const client = sanityWriteClient();
  if (!client) return null;
  try {
    return { list: await client.fetch<AdminDoc[]>(`*[_type == $type && ${PUBLISHED}] | order(${spec.order}){ ..., ${HAS_DRAFT} }`, { type: spec.type }) };
  } catch (err) {
    return { list: [], error: err instanceof Error ? err.message : 'unknown error' };
  }
}

export async function getDoc(spec: ContentSpec, id: string): Promise<AdminDoc | null> {
  const client = sanityWriteClient();
  if (!client || !/^[\w.-]+$/.test(id) || id.startsWith('drafts.')) return null;
  return client.fetch<AdminDoc | null>(`*[_type == $type && _id == $id][0]{ ..., ${HAS_DRAFT} }`, { type: spec.type, id });
}
