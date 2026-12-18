import 'server-only';
import { sanityWriteClient } from '@/lib/sanity/write';
import { isUnlocked, type ProgrammeTypeDef, type Slot } from '@/lib/programmes/programme-types';
import { typeOfProgramme } from '@/lib/programmes/types-data';

export type SlotSermon = {
  _id: string; slotKey: string | null; dayNumber: number | null; title: string; slug: string | null; preacher: string | null; ministerTitle: string | null;
  youtubeId: string | null; audioUrl: string | null; audioSizeMb: number | null; durationSec: number | null; telegramUrl: string | null; notes: string | null;
};
export type GalleryPhoto = { _key: string; url: string; publicId?: string | null; caption?: string | null; width?: number | null; height?: number | null; cover?: boolean | null };
export type AdminProgramme = {
  _id: string; title: string; slug: string | null; kind: string | null; series: string | null; session: string | null; start: string; end: string | null; allDay: boolean;
  venue: string | null; summary: string | null; livestreamUrl: string | null; hidden: boolean; flyerUrl: string | null;
  programmeType: { id: string; slug: string | null } | null; slots: Slot[]; galleryPhotos: GalleryPhoto[]; sermons: SlotSermon[];
};

const PUBLISHED = `!(_id in path("drafts.**"))`;
const FIELDS = `_id, title, "slug": slug.current, kind, series, session, start, end, "allDay": coalesce(allDay, false), venue, summary, livestreamUrl,
  "hidden": coalesce(hidden, false), "flyerUrl": flyer.asset->url, "programmeType": programmeType->{ "id": _id, "slug": slug.current },
  "slots": coalesce(slots[]{ _key, day, date, ministerName, ministerTitle }, []),
  "galleryPhotos": coalesce(galleryPhotos[]{ _key, url, publicId, caption, width, height, cover }, []),
  "sermons": *[_type == "sermon" && programme._ref == ^._id && ${PUBLISHED}] | order(coalesce(dayNumber, 99) asc, datePreached asc){
    _id, slotKey, dayNumber, title, "slug": slug.current, preacher, ministerTitle, youtubeId, audioUrl, audioSizeMb, durationSec, telegramUrl, notes }`;

export async function listProgrammes(): Promise<AdminProgramme[] | null> {
  const c = sanityWriteClient();
  if (!c) return null;
  return c.fetch<AdminProgramme[]>(`*[_type == "programme" && ${PUBLISHED}] | order(start desc){ ${FIELDS} }`);
}

export async function getProgramme(id: string): Promise<AdminProgramme | null> {
  const c = sanityWriteClient();
  if (!c || !/^[\w.-]+$/.test(id) || id.startsWith('drafts.')) return null;
  return c.fetch<AdminProgramme | null>(`*[_type == "programme" && _id == $id][0]{ ${FIELDS} }`, { id });
}

export const dayOf = (iso: string | null | undefined) => (iso ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date(iso)) : '');

/** The programme's type, as the backoffice and the public pages work it out. */
export const typeOf = (p: AdminProgramme, types: ProgrammeTypeDef[]) =>
  typeOfProgramme({ type: p.programmeType?.slug ? types.find((t) => t.slug === p.programmeType!.slug) ?? null : null, kind: p.kind ?? '', title: p.title }, types);

/** The sermon that fills a slot: by slot, else (imported or older ones) by day. */
export const sermonFor = (p: AdminProgramme, slot: Slot) =>
  p.sermons.find((s) => s.slotKey === slot._key) ?? (slot.day ? p.sermons.find((s) => !s.slotKey && s.dayNumber === slot.day) : undefined);

export type ToAdd = { programmeId: string; programme: string; slotKey: string; label: string; date: string };

/** Past slots with no sermon yet, newest first (the Overview's "Sermons to add"). */
export function sermonsToAdd(programmes: AdminProgramme[], types: ProgrammeTypeDef[], today: string): ToAdd[] {
  const out: ToAdd[] = [];
  for (const p of programmes) {
    if (p.hidden) continue;
    const t = typeOf(p, types);
    if (!t?.hasSermons) continue;
    const end = dayOf(p.end ?? p.start);
    p.slots.forEach((s, i) => {
      if (!isUnlocked(t, s, end, today) || sermonFor(p, s)) return;
      const label = t.sermonModel === 'days' && s.day ? `Day ${s.day}` : s.ministerName ? s.ministerName : `Minister ${i + 1}`;
      out.push({ programmeId: p._id, programme: p.title, slotKey: s._key, label, date: s.date ?? end });
    });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}
