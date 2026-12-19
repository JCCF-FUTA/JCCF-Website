/**
 * Programme types (Settings → Programme types; Sanity type "programmeType") and the sermon slots a
 * programme gets from its type. Pure: the backoffice, the import and the public pages share it.
 *
 * - "ministers": one slot per minister; the admin sets how many (Freshers Summit, Workers Retreat).
 * - "days": one minister per sermon day, dated from the start (Day 1 = the start date, e.g. Monday);
 *   the other days are labelled ("Day 6: Evangelism") and have no sermon (PPW, Teaching Week).
 * - "none": no sermons, no ministers list, no livestream (JCCF Pulpit Rotation).
 */
import type { ProgrammeSeries } from '../types';

export type SermonModel = 'ministers' | 'days' | 'none';
export type OffDay = { day: number; label: string };
export type ProgrammeTypeDef = {
  /** Sanity document id once saved in Settings; absent for the built-in defaults. */
  id?: string;
  name: string;
  slug: string;
  hasSermons: boolean;
  sermonModel: SermonModel;
  /** How many days it runs (by-day types), or usually runs. */
  days: number;
  /** By-day types: the days with a sermon. */
  sermonDays: number[];
  /** By-day types: what happens on the days without one. */
  offDays: OffDay[];
  livestreamAllowed: boolean;
  defaultDescription: string;
  /** By-minister types: how many ministers a new programme starts with. */
  defaultMinisters: number;
  /** Groups editions on Past Programmes (lib/programmes/series.ts). */
  series: ProgrammeSeries;
  /** Other names it goes by, for matching spreadsheets and older programmes. */
  aliases: string[];
  /** Kept, with its programmes, but no longer offered for new programmes (e.g. a type that stopped running). */
  retired?: boolean;
};

export const DEFAULT_TYPES: ProgrammeTypeDef[] = [
  {
    name: 'Freshers Summit', slug: 'freshers-summit', hasSermons: true, sermonModel: 'ministers', days: 1, sermonDays: [], offDays: [],
    livestreamAllowed: true, defaultMinisters: 1, series: 'freshers-summit', aliases: ['Freshers’ Summit', 'Freshers\' Summit', 'Freshers Orientation', 'Freshers’ Orientation'],
    defaultDescription: 'For new students: meet the Household, hear the Word together and find a fellowship to call home.',
  },
  {
    name: 'Workers Retreat', slug: 'workers-retreat', hasSermons: true, sermonModel: 'ministers', days: 3, sermonDays: [], offDays: [],
    livestreamAllowed: true, defaultMinisters: 1, series: 'workers-retreat', aliases: ['Workers’ Retreat', 'Workers\' Retreat'],
    defaultDescription: 'A retreat for the workers of the Household and its units.',
  },
  {
    name: 'Prayer & Prophetic Week', slug: 'prayer-and-prophetic-week', hasSermons: true, sermonModel: 'days', days: 7, sermonDays: [1, 2, 3, 4, 5, 7],
    offDays: [{ day: 6, label: 'Evangelism' }], livestreamAllowed: true, defaultMinisters: 1, series: 'ppw', aliases: ['Prayer and Prophetic Week', 'PPW'],
    defaultDescription: 'Seven days of prayer together as one Household.',
  },
  {
    name: 'Teaching Week', slug: 'teaching-week', hasSermons: true, sermonModel: 'days', days: 7, sermonDays: [1, 2, 3, 4, 7],
    offDays: [{ day: 5, label: 'Choir concert' }, { day: 6, label: 'Evangelism' }], livestreamAllowed: true, defaultMinisters: 1, series: 'teaching-week', aliases: [],
    defaultDescription: 'A week of teaching from the Word for the whole Household.',
  },
  {
    name: 'JCCF Pulpit Rotation', slug: 'pulpit-rotation', hasSermons: false, sermonModel: 'none', days: 1, sermonDays: [], offDays: [],
    livestreamAllowed: false, defaultMinisters: 0, series: 'other', aliases: ['Pulpit Rotation', 'Change of Pulpit'],
    defaultDescription: 'For one day, the presidents of our fellowships swap pulpits and minister in one another’s fellowships.',
  },
  {
    // A monthly evening of prayer: no sermons, so no slots, no "sermons to add" and no sermon filter on /media.
    name: 'FUTA Prays', slug: 'futa-prays', hasSermons: false, sermonModel: 'none', days: 1, sermonDays: [], offDays: [],
    livestreamAllowed: false, defaultMinisters: 0, series: 'other', aliases: ['FUTA Prays'],
    defaultDescription: 'The Household prays together for the Federal University of Technology, Akure: its students, staff and management.',
  },
];

/** The types offered when creating a programme: every type except retired ones. */
export const typesForNewProgramme = (types: ProgrammeTypeDef[]) => types.filter((t) => !t.retired);

/** Whether sermons belong to programmes of this type (no type known: yes, as before types existed). */
export const takesSermons = (t: ProgrammeTypeDef | null | undefined) => !t || (t.hasSermons && t.sermonModel !== 'none');

const norm = (s: string) => s.toLowerCase().replace(/[’']/g, '').replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim();

/** The type a name means: its name, web address or any alias, ignoring case, apostrophes and "&"/"and". */
export function findType(name: string | null | undefined, types: ProgrammeTypeDef[]): ProgrammeTypeDef | null {
  const n = norm(String(name ?? ''));
  if (!n) return null;
  return types.find((t) => norm(t.name) === n || norm(t.slug) === n || t.aliases.some((a) => norm(a) === n)) ?? null;
}

// ───── Dates (YYYY-MM-DD, Lagos calendar days) ─────
export type Day = string;
export const isDay = (s: unknown): s is Day => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);
export const addDays = (d: Day, n: number): Day => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (a: Day, b: Day) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
export const weekdayName = (d: Day) => new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));

// ───── Slots ─────
export type Slot = { _key: string; day?: number | null; date?: Day | null; ministerName?: string | null; ministerTitle?: string | null };

/** The date of day `n` of a by-day programme (Day 1 is the start date). */
export const dayDate = (start: Day, n: number): Day => addDays(start, n - 1);

/**
 * The slots a programme should have. `ministers`: how many, for by-minister types. Existing slots keep
 * their minister names (matched by key); by-day dates follow the start date.
 */
export function buildSlots(type: ProgrammeTypeDef, start: Day, ministers: number, existing: Slot[] = []): Slot[] {
  const had = new Map(existing.map((s) => [s._key, s]));
  if (!type.hasSermons || type.sermonModel === 'none') return [];
  if (type.sermonModel === 'days') {
    return type.sermonDays.slice().sort((a, b) => a - b).map((d) => {
      const key = `day-${d}`;
      return { ...had.get(key), _key: key, day: d, date: dayDate(start, d) };
    });
  }
  const n = Math.max(1, Math.min(10, Math.round(ministers || type.defaultMinisters || 1)));
  return Array.from({ length: n }, (_, i) => {
    const key = `minister-${i + 1}`;
    return { ...had.get(key), _key: key, day: had.get(key)?.day ?? null };
  });
}

/** Every day of a by-day programme, with its slot or its "no sermon" label (for greyed rows). */
export function dayPlan(type: ProgrammeTypeDef, start: Day): { day: number; date: Day; sermon: boolean; label: string }[] {
  if (type.sermonModel !== 'days') return [];
  return Array.from({ length: type.days }, (_, i) => {
    const day = i + 1;
    const off = type.offDays.find((o) => o.day === day);
    return { day, date: dayDate(start, day), sermon: type.sermonDays.includes(day), label: off ? `Day ${day}: ${off.label}` : `Day ${day}` };
  });
}

/**
 * When a slot's sermon can be added: by-day, the day after that day; otherwise the day after the programme
 * ends. Planned ministers can be edited any time before.
 */
export function unlocksOn(type: ProgrammeTypeDef, slot: Slot, end: Day): Day {
  return type.sermonModel === 'days' && slot.date ? addDays(slot.date, 1) : addDays(end, 1);
}
export const isUnlocked = (type: ProgrammeTypeDef, slot: Slot, end: Day, today: Day) => today >= unlocksOn(type, slot, end);

/** "Day 3" for a by-day slot, "Minister 2" otherwise. */
export const slotLabel = (type: ProgrammeTypeDef, slot: Slot, index: number) =>
  type.sermonModel === 'days' && slot.day ? `Day ${slot.day}` : `Minister ${index + 1}`;

/** "Prayer & Prophetic Week 2025 · Day 3" for sermon cards. */
export const sermonPlace = (programmeTitle: string | null | undefined, day: number | null | undefined) =>
  [programmeTitle, day ? `Day ${day}` : null].filter(Boolean).join(' · ');

/** "2026/2027" from "2026/27", "2026-2027" or "2026/2027". Null when it isn't a session. */
export function normaliseSession(s: string | null | undefined): string | null {
  const m = /^\s*(\d{4})\s*[/-]\s*(\d{2}|\d{4})\s*$/.exec(String(s ?? ''));
  if (!m) return null;
  const a = Number(m[1]);
  const b = m[2].length === 2 ? Math.floor(a / 100) * 100 + Number(m[2]) : Number(m[2]);
  return b === a + 1 ? `${a}/${b}` : null;
}
