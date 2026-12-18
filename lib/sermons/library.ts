/**
 * The Sermons page library: filters by programme type, session and minister, plus search, kept in the URL
 * (?type=&session=&minister=&q=&programme=). Pure.
 */
import type { Sermon } from '../types';

export type LibraryItem = {
  slug: string; title: string; date: string; minister: string; ministerName: string; typeName: string | null; session: string | null;
  programmeSlug: string | null; programmeTitle: string | null; day: number | null; audio: boolean; video: boolean; telegram: boolean; notes: boolean;
};
export type LibraryFilters = { type: string; session: string; minister: string; q: string; programme: string };

/** "2025/2026" from the programme, else the academic session the date falls in (it starts in October). */
export function sessionOf(s: Pick<Sermon, 'date'> & { programme?: { session?: string | null } }): string | null {
  if (s.programme?.session) return s.programme.session;
  const d = new Date(s.date);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getUTCFullYear();
  return d.getUTCMonth() >= 9 ? `${y}/${y + 1}` : `${y - 1}/${y}`;
}

export function toLibrary(sermons: Sermon[], typeName: (s: Sermon) => string | null): LibraryItem[] {
  return sermons.map((s) => ({
    slug: s.slug, title: s.title, date: s.date, minister: [s.ministerTitle, s.preacher].filter(Boolean).join(' '), ministerName: s.preacher ?? '',
    typeName: typeName(s), session: sessionOf(s), programmeSlug: s.programme?.slug ?? null, programmeTitle: s.programme?.title ?? null, day: s.dayNumber ?? null,
    audio: !!s.audioUrl, video: !!s.youtubeId, telegram: !!s.telegramUrl, notes: !!s.notes,
  }));
}

const norm = (s: string) => s.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

export function filterLibrary(items: LibraryItem[], f: LibraryFilters): LibraryItem[] {
  const words = norm(f.q).split(' ').filter(Boolean);
  return items.filter((i) =>
    (!f.type || i.typeName === f.type) && (!f.session || i.session === f.session) && (!f.minister || i.ministerName === f.minister)
    && (!f.programme || i.programmeSlug === f.programme)
    && words.every((w) => norm(`${i.title} ${i.minister} ${i.programmeTitle ?? ''}`).includes(w)));
}

/** The choices each filter offers: only values that have sermons, newest session first. */
export function filterOptions(items: LibraryItem[]) {
  const uniq = (xs: (string | null)[]) => [...new Set(xs.filter((x): x is string => !!x))];
  return {
    types: uniq(items.map((i) => i.typeName)).sort(),
    sessions: uniq(items.map((i) => i.session)).sort().reverse(),
    ministers: uniq(items.map((i) => i.ministerName)).sort((a, b) => a.localeCompare(b)),
  };
}
