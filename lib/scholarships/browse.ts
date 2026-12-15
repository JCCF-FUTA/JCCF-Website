/**
 * The /scholarships filters, kept in the URL (?type=&level=&field=&closing=30). Pure.
 */
import { TYPES, type OpportunityType } from './filter';

/** The safety line: on the page, in the Monday email and in the confirmation. */
export const SAFETY = 'Genuine scholarships never ask you to pay to apply. Always apply on the sponsor’s own website. Never share your password.';

export type Filters = { type: OpportunityType | ''; level: string; field: 'stem' | 'all' | ''; closing: boolean };
export const LEVEL_OPTIONS = ['100L', '200L', '300L', '400L', '500L'] as const;

export function readFilters(sp: Record<string, string | string[] | undefined>): Filters {
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k][0] : sp[k]) ?? '';
  const type = one('type');
  const level = one('level');
  const field = one('field');
  return {
    type: (TYPES as string[]).includes(type) ? (type as OpportunityType) : '',
    level: (LEVEL_OPTIONS as readonly string[]).includes(level) || level === 'Any' ? level : '',
    field: field === 'stem' || field === 'all' ? field : '',
    closing: one('closing') === '30',
  };
}

/** Whole days from `today` to `deadline` (0 = closes today). */
export const daysLeft = (deadline: string, today: string) => Math.round((Date.parse(`${deadline.slice(0, 10)}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);

type Item = { type: OpportunityType; levels: string[]; fields: 'stem' | 'all' | null; deadline: string | null; rolling: boolean };

/**
 * Level: open to that level, or to any level. Field "STEM": STEM-only and all-programme ones (a STEM student
 * can apply to both); "All programmes": the ones open to every course. Closing soon: a deadline in the next 30 days.
 */
export function applyFilters<T extends Item>(list: T[], f: Filters, today: string): T[] {
  return list.filter((o) => {
    if (f.type && o.type !== f.type) return false;
    if (f.level && f.level !== 'Any' && !(o.levels.includes(f.level) || o.levels.includes('Any') || !o.levels.length)) return false;
    if (f.level === 'Any' && !o.levels.includes('Any')) return false;
    if (f.field === 'all' && o.fields === 'stem') return false;
    if (f.closing && (!o.deadline || daysLeft(o.deadline, today) > 30 || daysLeft(o.deadline, today) < 0)) return false;
    return true;
  });
}

/** Watchlist entries that usually open in the next two months (after this one). */
export function opensSoon<T extends { opening_months: number[] }>(list: T[], today: string): T[] {
  const m = Number(today.slice(5, 7));
  const next = [(m % 12) + 1, ((m + 1) % 12) + 1];
  return list.filter((w) => w.opening_months.some((x) => next.includes(x)));
}

export const toQuery = (f: Partial<Filters>) => {
  const q = new URLSearchParams();
  if (f.type) q.set('type', f.type);
  if (f.level) q.set('level', f.level);
  if (f.field) q.set('field', f.field);
  if (f.closing) q.set('closing', '30');
  const s = q.toString();
  return s ? `?${s}` : '';
};
