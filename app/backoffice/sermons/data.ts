import 'server-only';
import { byShownDateDesc } from '@/lib/sermons/dates';
import { sanityWriteClient } from '@/lib/sanity/write';

/** A sermon as the backoffice edits it (published version, straight from Sanity: no cache). */
export type AdminSermon = {
  _id: string;
  title: string;
  slug?: string;
  /** Date added (uploaded). */
  date?: string;
  datePreached?: string;
  /** The linked programme's start, used when there is no date preached. */
  programmeStart?: string;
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
  telegramUrl?: string;
  notes?: string;
};

const FIELDS = `_id, title, "slug": slug.current, date, datePreached, "programmeStart": programme->start, preacher, series, scripture, summary,
  "programmeId": programme._ref, "programmeTitle": programme->title, youtubeId, audioUrl, audioSizeMb, durationSec,
  "thumbnailUrl": thumbnail.asset->url, "thumbnailAlt": thumbnail.alt, telegramPost, telegramUrl, notes`;
const PUBLISHED = `!(_id in path("drafts.**"))`;

export async function adminSermons(): Promise<{ list: AdminSermon[]; error?: string } | null> {
  const client = sanityWriteClient();
  if (!client) return null;
  try {
    // Newest first by the date the site shows (lib/sermons/dates.ts).
    const list = await client.fetch<AdminSermon[]>(`*[_type == "sermon" && ${PUBLISHED}]{ ${FIELDS} }`);
    return { list: list.sort(byShownDateDesc) };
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
