import type { Programme, ProgrammeSeries } from '../types';

/** Programme series, in the order the filter chips show them. The URL uses the key: /programmes/past?series=ppw */
export const SERIES: Record<ProgrammeSeries, { label: string; full: string }> = {
  'teaching-week': { label: 'Teaching Week', full: 'Teaching Week' },
  ppw: { label: 'PPW', full: 'Prayer and Prophetic Week' },
  'workers-retreat': { label: 'Workers’ Retreat', full: 'Workers’ Retreat' },
  'freshers-summit': { label: 'Freshers’ Summit', full: 'Freshers’ Summit' },
  'handover-service': { label: 'Handover Service', full: 'Handover Service' },
  other: { label: 'Other', full: 'Other programmes' },
};

/** For the Studio's radio list. */
export const SERIES_OPTIONS = (Object.keys(SERIES) as ProgrammeSeries[]).map((value) => ({ title: SERIES[value].full, value }));

export const isSeries = (v: unknown): v is ProgrammeSeries => typeof v === 'string' && Object.hasOwn(SERIES, v);

/** Words that give a programme's series away, for programmes entered before Series existed. */
const GUESS: [RegExp, ProgrammeSeries][] = [
  [/teaching\s*week/i, 'teaching-week'],
  [/\bppw\b|prayer\s*(and|&)\s*prophetic/i, 'ppw'],
  [/workers['’]?\s*retreat/i, 'workers-retreat'],
  [/freshers['’]?\s*(summit|orientation)/i, 'freshers-summit'],
  [/hand\s*-?\s*over/i, 'handover-service'],
];

/** The programme's series: the one set in the Studio, else a guess from its type and title, else Other. */
export function seriesOf(p: Pick<Programme, 'series' | 'kind' | 'title'>): ProgrammeSeries {
  if (isSeries(p.series)) return p.series;
  const text = `${p.kind ?? ''} ${p.title ?? ''}`;
  return GUESS.find(([re]) => re.test(text))?.[1] ?? 'other';
}

/** Year the programme started, in Nigeria (a programme on 31 Dec 23:00 UTC is already 1 Jan in Lagos). */
export const lagosYear = (iso: string) => Number(new Intl.DateTimeFormat('en-NG', { year: 'numeric', timeZone: 'Africa/Lagos' }).format(new Date(iso)));

/** Past programmes grouped by year, newest year first and newest programme first inside each year. */
export function groupByYear<T extends Pick<Programme, 'start'>>(list: T[]): { year: number; items: T[] }[] {
  const sorted = [...list].sort((a, b) => new Date(b.start).getTime() - new Date(a.start).getTime());
  const groups: { year: number; items: T[] }[] = [];
  for (const p of sorted) {
    const year = lagosYear(p.start);
    const g = groups.at(-1);
    if (g?.year === year) g.items.push(p);
    else groups.push({ year, items: [p] });
  }
  return groups;
}

/** Other editions of the same series (newest first), never the programme itself. */
export function otherEditions<T extends Pick<Programme, 'slug' | 'series' | 'kind' | 'title' | 'start'>>(all: T[], current: T, n = 6): T[] {
  const s = seriesOf(current);
  if (s === 'other') return [];
  return all
    .filter((p) => p.slug !== current.slug && seriesOf(p) === s)
    .sort((a, b) => new Date(b.start).getTime() - new Date(a.start).getTime())
    .slice(0, n);
}

/** Worth a place on Past Programmes: anything but a one-evening FUTA Prays with nothing to show. */
export const showsOnPast = (p: Pick<Programme, 'kind' | 'photoCount' | 'firstPhoto' | 'flyer'>) =>
  p.kind !== 'FUTA Prays' || Boolean(p.photoCount || p.flyer?.url);
