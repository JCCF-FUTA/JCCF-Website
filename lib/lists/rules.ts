/**
 * What each of the seven lists records, and its seat rule. Pure. The database enforces the same rules
 * (migration 0009: the `seat` column, set by a trigger, and one partial unique index per list); the app
 * checks first so an executive gets a plain choice instead of an error.
 *
 *  - Committee of Presidents: one President per fellowship per session.
 *  - Committee of General Secretaries: one General Secretary per fellowship per session.
 *  - Household Executives: one person per office per session.
 *  - JCCF Unit Assistants: one assistant per unit per session.
 *  - School Officials: one current holder per position (one Vice-Chancellor).
 *  - Alumni, Fathers of the Land: no seats; the same person isn't added twice the same way.
 */
import type { ListSlug } from '@/lib/contacts/fields';

/** lib/lists/catalog.ts HOUSEHOLD: the Household Executive on a committee. Never a fellowship seat. */
export const HOUSEHOLD_ID = 'jccf-household';

export type SeatBy = 'fellowship' | 'office' | 'unit' | 'position' | null;

export type ListRule = {
  slug: ListSlug;
  /** The seat code used in the database's `seat` column. */
  code: string | null;
  seatBy: SeatBy;
  /** Memberships belong to a session (current/past comes from it). */
  usesSession: boolean;
  usesFellowship: boolean;
  /** Free-text position (Alumni: the position they held; School Officials: the post). */
  usesPosition: boolean;
  usesTitle: boolean;
  /** One person, the seat's holder, called… */
  holder: string;
  /** "President" on the COP, "General Secretary" on the COGS. */
  fixedPosition?: string;
  photos?: boolean;
  /** Current/past comes from the is_current flag, not a session. */
  ownCurrentFlag?: boolean;
};

export const RULES: Record<ListSlug, ListRule> = {
  'committee-of-presidents': { slug: 'committee-of-presidents', code: 'cop', seatBy: 'fellowship', usesSession: true, usesFellowship: true, usesPosition: false, usesTitle: false, holder: 'President', fixedPosition: 'President' },
  'committee-of-general-secretaries': { slug: 'committee-of-general-secretaries', code: 'cogs', seatBy: 'fellowship', usesSession: true, usesFellowship: true, usesPosition: false, usesTitle: false, holder: 'General Secretary', fixedPosition: 'General Secretary' },
  'household-executives': { slug: 'household-executives', code: 'hx', seatBy: 'office', usesSession: true, usesFellowship: true, usesPosition: false, usesTitle: false, holder: 'officer', photos: true },
  'jccf-unit-assistants': { slug: 'jccf-unit-assistants', code: 'ua', seatBy: 'unit', usesSession: true, usesFellowship: true, usesPosition: false, usesTitle: false, holder: 'assistant' },
  alumni: { slug: 'alumni', code: null, seatBy: null, usesSession: true, usesFellowship: true, usesPosition: true, usesTitle: false, holder: 'person' },
  'fathers-of-the-land': { slug: 'fathers-of-the-land', code: null, seatBy: null, usesSession: false, usesFellowship: false, usesPosition: false, usesTitle: true, holder: 'person', ownCurrentFlag: true },
  'school-officials': { slug: 'school-officials', code: 'so', seatBy: 'position', usesSession: false, usesFellowship: false, usesPosition: true, usesTitle: true, holder: 'holder', ownCurrentFlag: true },
};

export const ruleFor = (slug: string): ListRule | null => (slug in RULES ? RULES[slug as ListSlug] : null);

/** The parts of a membership a seat is made from. */
export type SeatParts = {
  session_id?: string | null;
  fellowship_id?: string | null;
  office_id?: string | null;
  unit_id?: string | null;
  position?: string | null;
  is_current?: boolean | null;
  deleted_at?: string | null;
};

/**
 * The seat a membership fills, or null (no seat rule, removed, or a part is still missing).
 * Must give the same text as public.member_seat() in migration 0009.
 */
export function seatKey(slug: string, m: SeatParts): string | null {
  const r = ruleFor(slug);
  if (!r?.code || m.deleted_at) return null;
  switch (r.seatBy) {
    case 'fellowship': return m.session_id && m.fellowship_id && m.fellowship_id !== HOUSEHOLD_ID ? `${r.code}|${m.session_id}|${m.fellowship_id}` : null;
    case 'office': return m.session_id && m.office_id ? `${r.code}|${m.session_id}|${m.office_id}` : null;
    case 'unit': return m.session_id && m.unit_id ? `${r.code}|${m.session_id}|${m.unit_id}` : null;
    case 'position': {
      const p = (m.position ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
      return m.is_current && p ? `${r.code}|${p}` : null;
    }
    default: return null;
  }
}

/** Seats taken by more than one membership: seat → the memberships in it. */
export function clashes<T extends SeatParts & { id: string }>(slug: string, members: T[]): Map<string, T[]> {
  const by = new Map<string, T[]>();
  for (const m of members) {
    const k = seatKey(slug, m);
    if (k) by.set(k, [...(by.get(k) ?? []), m]);
  }
  for (const [k, v] of by) if (v.length < 2) by.delete(k);
  return by;
}

/** Which required parts are missing for a seat (for "Needs your attention"). */
export function missingParts(slug: string, m: SeatParts): ('session' | 'fellowship' | 'office' | 'unit')[] {
  const r = ruleFor(slug);
  if (!r || m.deleted_at) return [];
  const out: ('session' | 'fellowship' | 'office' | 'unit')[] = [];
  if (r.usesSession && r.seatBy && !m.session_id) out.push('session');
  if (r.seatBy === 'fellowship' && !m.fellowship_id) out.push('fellowship');
  if (r.seatBy === 'office' && !m.office_id) out.push('office');
  if (r.seatBy === 'unit' && !m.unit_id) out.push('unit');
  return out;
}
