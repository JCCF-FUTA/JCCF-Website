import 'server-only';
import { cache } from 'react';
import { sanityFetch } from './sanity/client';
import * as Q from './sanity/queries';
import * as seed from './content/seed';
import { localFellowships } from './content/fellowships-local';
import { isPast } from './format';
import { integrations } from './integrations';
import { SHOW_SAMPLES } from './site';
import { DAYS } from './types';
import type {
  ExecutiveGeneration, Fellowship, GalleryAlbum, GiveSettings, Img, Leader, Post, Programme, Sermon, SiteSettings, Unit,
} from './types';
import { DEFAULT_OFFICE_ORDER, sortMembers, type OfficeEntry } from './leadership/offices';
import { FROM_CONSTITUTION } from './leadership/constitution';
import { ILLUSTRATIONS, JOIN_GUIDE_SEED, type JoinGuide } from './join/guide';
import type { PortableTextBlock } from 'next-sanity';
import photoManifest from '../content/photos.json';

const FELLOWSHIP_PHOTOS: Record<string, Img[]> = photoManifest.fellowships;

/**
 * One place every page reads content from.
 * Sanity when configured; the seed content otherwise (or when a Sanity query fails / returns nothing).
 */
async function fromCms<T>(query: string, fallback: T, params?: Record<string, string>): Promise<T> {
  if (!integrations.sanity) return fallback;
  const data = await sanityFetch<T>(query, params);
  if (data == null || (Array.isArray(data) && data.length === 0)) return fallback;
  return data;
}

/** Drop unconfirmed sample items in production (ANTI-SLOP: never ship invented content). */
const real = <T extends { placeholder?: boolean }>(items: T[]) => (SHOW_SAMPLES ? items : items.filter((i) => !i.placeholder));

/**
 * Every fellowship goes through here, from Sanity or the local sheet. `meetingDays` is always
 * derived from `meetings`, so the two never disagree. A fellowship's name is real (constitution);
 * an unconfirmed schedule is not shown in production.
 */
function fellowshipForDisplay(f: Fellowship): Fellowship {
  const meetings = SHOW_SAMPLES || !f.placeholder ? (f.meetings ?? []).filter((m) => DAYS.includes(m.day)) : [];
  const meetingDays = DAYS.filter((d) => meetings.some((m) => m.day === d));
  // Photos: the Studio's, else the ones `npm run photos` made from "Fellowship info/Fellowship images"
  const local = FELLOWSHIP_PHOTOS[f.slug] ?? [];
  const photos = f.photos?.length ? f.photos : local.length ? local : f.image ? [f.image] : [];
  return { ...f, meetings, meetingDays, venue: meetings.length || !f.placeholder ? f.venue : undefined, photos, image: f.image ?? photos[0] };
}

const clean = <T extends object>(o: T): T =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined)) as T;

export const getSiteSettings = cache(async (): Promise<SiteSettings> => {
  const cms = integrations.sanity ? await sanityFetch<Partial<SiteSettings>>(Q.SITE_SETTINGS_QUERY) : null;
  if (!cms) return seed.SITE_SETTINGS;
  const merged = { ...seed.SITE_SETTINGS, ...clean(cms) };
  merged.socials = { ...seed.SITE_SETTINGS.socials, ...clean(cms.socials ?? {}) };
  if (!cms.stats?.length) merged.stats = seed.SITE_SETTINGS.stats;
  if (!cms.liveWindows?.length) merged.liveWindows = seed.SITE_SETTINGS.liveWindows;
  return merged;
});

export const getGiveSettings = cache(async (): Promise<GiveSettings> => {
  const cms = integrations.sanity ? await sanityFetch<Partial<GiveSettings>>(Q.GIVE_SETTINGS_QUERY) : null;
  if (!cms) return seed.GIVE_SETTINGS;
  return { ...seed.GIVE_SETTINGS, ...clean(cms) };
});

export const getFellowships = cache(async (): Promise<Fellowship[]> =>
  (await fromCms(Q.FELLOWSHIPS_QUERY, localFellowships())).filter((f) => f.status !== 'inactive').map(fellowshipForDisplay));

/**
 * How many fellowships JCCF has, for every place the site states the number: the live count of
 * fellowship documents in Sanity, or FELLOWSHIP_COUNT_FALLBACK (26) when Sanity has none or can't be reached.
 */
export const getFellowshipCount = cache(async (): Promise<number> => {
  const n = integrations.sanity ? await sanityFetch<number>(Q.FELLOWSHIP_COUNT_QUERY) : null;
  return typeof n === 'number' && n > 0 ? n : seed.FELLOWSHIP_COUNT_FALLBACK;
});

export const getFellowship = cache(async (slug: string): Promise<Fellowship | null> => {
  if (integrations.sanity) {
    const f = await sanityFetch<Fellowship>(Q.FELLOWSHIP_QUERY, { slug });
    if (f) return fellowshipForDisplay(f);
  }
  const f = localFellowships().find((x) => x.slug === slug && x.status !== 'inactive');
  return f ? fellowshipForDisplay(f) : null;
});

export const getProgrammes = cache(async (): Promise<Programme[]> =>
  real([...(await fromCms(Q.PROGRAMMES_QUERY, seed.PROGRAMMES))]).sort((a, b) => a.start.localeCompare(b.start)));

export const getProgramme = cache(async (slug: string): Promise<Programme | null> => {
  if (integrations.sanity) {
    const p = await sanityFetch<Programme>(Q.PROGRAMME_QUERY, { slug });
    if (p) return p;
  }
  return real(seed.PROGRAMMES).find((p) => p.slug === slug) ?? null;
});

export async function getUpcomingProgrammes(now = Date.now()) {
  return (await getProgrammes()).filter((p) => !isPast(p, now));
}

export async function getPastProgrammes(now = Date.now()) {
  return (await getProgrammes()).filter((p) => isPast(p, now)).reverse();
}

/**
 * The programme the Home countdown points at (PRD F4): the CMS-featured one while it hasn't ended,
 * otherwise the next featured programme, otherwise the next upcoming programme.
 */
export async function getFeaturedProgramme(now = Date.now()): Promise<Programme | null> {
  const [settings, upcoming] = await Promise.all([getSiteSettings(), getUpcomingProgrammes(now)]);
  return (
    upcoming.find((p) => p.slug === settings.featuredProgrammeSlug) ??
    upcoming.find((p) => p.featured) ??
    upcoming[0] ??
    null
  );
}

export const getLeaders = cache(async (): Promise<Leader[]> => real(await fromCms(Q.LEADERS_QUERY, seed.LEADERS)));

/** Before any generation is in Sanity, development shows the seed's sample executive as the 29th (marked Sample), and the past officers the constitution names. */
function sampleGenerations(): ExecutiveGeneration[] {
  const members = seed.LEADERS.filter((l) => l.group !== 'adviser')
    .map((l) => ({ office: l.office, fullName: l.name, placeholder: l.placeholder }));
  const named = [...new Set(FROM_CONSTITUTION.map((c) => c.number))].map((number) => ({
    number, isCurrent: false, members: FROM_CONSTITUTION.filter((c) => c.number === number).map(({ office, fullName }) => ({ office, fullName })),
  }));
  return [{ number: 29, session: '2026/2027', isCurrent: true, members, placeholder: true }, ...named];
}

/**
 * Household Executive generations, newest first, each one's officers in office order (Studio's "Office
 * order", else the constitution's). `current` is the one marked current; none is guessed when unmarked.
 */
export const getGenerations = cache(async (): Promise<{ current: ExecutiveGeneration | null; past: ExecutiveGeneration[]; all: ExecutiveGeneration[] }> => {
  const [gens, order] = integrations.sanity
    ? await Promise.all([sanityFetch<ExecutiveGeneration[]>(Q.GENERATIONS_QUERY), sanityFetch<OfficeEntry[]>(Q.OFFICE_ORDER_QUERY)])
    : [null, null];
  const offices = order?.length ? order : DEFAULT_OFFICE_ORDER;
  const list = (gens?.length ? gens : SHOW_SAMPLES ? sampleGenerations() : [])
    .map((g) => ({ ...g, members: sortMembers(g.members.map((m) => clean({ ...m, photo: m.photo?.url ? m.photo : undefined })), offices) }));
  const current = list.find((g) => g.isCurrent) ?? null;
  return { current, past: list.filter((g) => g !== current), all: list };
});

export const getPosts = cache(async (): Promise<Post[]> => real(await fromCms(Q.POSTS_QUERY, seed.POSTS)));

export const getPost = cache(async (slug: string): Promise<Post | null> => {
  if (integrations.sanity) {
    const p = await sanityFetch<Post>(Q.POST_QUERY, { slug });
    if (p) return p;
  }
  return real(seed.POSTS).find((p) => p.slug === slug) ?? null;
});

export const getUnits = cache(async (): Promise<Unit[]> => fromCms(Q.UNITS_QUERY, seed.UNITS));

/** Sermons with audio or notes. No sample sermons: without Sanity there are none (never invent content). */
export const getSermons = cache(async (): Promise<Sermon[]> => fromCms(Q.SERMONS_QUERY, [] as Sermon[]));
export const getSermon = cache(async (slug: string): Promise<Sermon | null> => fromCms<Sermon | null>(Q.SERMON_QUERY, null, { slug }));

export const getGallery = cache(async (): Promise<GalleryAlbum[]> => fromCms(Q.GALLERY_QUERY, seed.GALLERY));

/** Portable Text with at least one word in it (an emptied Studio field leaves empty blocks behind). */
const hasText = (b?: PortableTextBlock[] | null) =>
  Boolean(b?.some((x) => ((x as { children?: { text?: string }[] }).children ?? []).some((c) => c.text?.trim())));

/**
 * The fellowship registration guide: Studio's "Join JCCF guide", else the constitution seed (lib/join/guide.ts).
 * Intro, requirements, steps and questions fall back to the seed while empty in Studio. The fields the
 * constitution doesn't cover come from Studio only, and stay undefined (hidden) until someone writes them.
 */
export const getJoinGuide = cache(async (): Promise<JoinGuide> => {
  const cms = integrations.sanity ? await sanityFetch<Partial<JoinGuide> | null>(Q.JOIN_GUIDE_QUERY) : null;
  const seedOr = <K extends 'requirements' | 'steps' | 'faq'>(k: K): JoinGuide[K] => (cms?.[k]?.length ? cms[k]! : JOIN_GUIDE_SEED[k]);
  const text = (v?: string | null) => v?.trim() || undefined;
  return {
    intro: text(cms?.intro) ?? JOIN_GUIDE_SEED.intro,
    timing: cms ? text(cms.timing) : JOIN_GUIDE_SEED.timing,
    requirements: seedOr('requirements').map((r) => ({ ...r, items: (r.items ?? []).filter((i) => i?.trim()) })).filter((r) => r.title && r.items.length),
    steps: seedOr('steps').filter((st) => st.title).map((st) => ({
      ...st,
      illustration: ILLUSTRATIONS.includes(st.illustration) ? st.illustration : 'checklist',
      documents: (st.documents ?? []).filter((d) => d?.trim()),
    })),
    faq: seedOr('faq'),
    applicationWindow: text(cms?.applicationWindow),
    whereToApply: text(cms?.whereToApply),
    universityRegistration: hasText(cms?.universityRegistration) ? cms!.universityRegistration : undefined,
    renewal: hasText(cms?.renewal) ? cms!.renewal : undefined,
  };
});
