import 'server-only';
import { sanityWriteClient } from '@/lib/sanity/write';

/** A sermon as the backoffice edits it (published version, straight from Sanity: no cache). */
export type AdminSermon = {
  _id: string;
  title: string;
  slug?: string;
  date?: string;
  preacher?: string;
  series?: string;
  scripture?: string;
  summary?: string;
  programmeId?: string;
  programmeTitle?: string;
  youtubeId?: string;
  audioUrl?: string;
  audioSizeMb?: number;
  durationSec?: number;
  thumbnailUrl?: string;
  thumbnailAlt?: string;
  telegramPost?: string;
  notes?: string;
};

const FIELDS = `_id, title, "slug": slug.current, date, preacher, series, scripture, summary,
  "programmeId": programme._ref, "programmeTitle": programme->title, youtubeId, audioUrl, audioSizeMb, durationSec,
  "thumbnailUrl": thumbnail.asset->url, "thumbnailAlt": thumbnail.alt, telegramPost, notes`;
const PUBLISHED = `!(_id in path("drafts.**"))`;

export async function adminSermons(): Promise<{ list: AdminSermon[]; error?: string } | null> {
  const client = sanityWriteClient();
  if (!client) return null;
  try {
    return { list: await client.fetch<AdminSermon[]>(`*[_type == "sermon" && ${PUBLISHED}] | order(date desc){ ${FIELDS} }`) };
  } catch (err) {
    return { list: [], error: err instanceof Error ? err.message : 'unknown error' };
  }
}

export async function adminSermon(id: string): Promise<AdminSermon | null> {
  const client = sanityWriteClient();
  if (!client || !/^[\w.-]+$/.test(id)) return null;
  return client.fetch<AdminSermon | null>(`*[_type == "sermon" && _id == $id][0]{ ${FIELDS} }`, { id }).catch(() => null);
}

/** Programmes for the "Preached at" picker, newest first. */
export async function programmeOptions(): Promise<{ _id: string; title: string; start?: string }[]> {
  const client = sanityWriteClient();
  if (!client) return [];
  return client.fetch<{ _id: string; title: string; start?: string }[]>(`*[_type == "programme" && ${PUBLISHED}] | order(start desc){ _id, title, start }`).catch(() => []);
}
