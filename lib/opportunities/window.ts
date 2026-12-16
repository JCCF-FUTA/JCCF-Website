/**
 * "When does it usually open?" from the free-text usual_window: "June-July", "November-January",
 * "April-May (2026 closed 15 May)", "Mid December-early January". Pure.
 * Only the part before any bracket counts (the bracket holds notes, with other dates in them).
 * Returns null when no month can be read ("Rolling", "Varies", "Mid-year"): the watcher then checks weekly.
 */
import { monthIndex } from '@/lib/scholarships/text';
import { parseOpeningMonths } from '@/lib/scholarships/watchlist';
import type { Day } from '@/lib/automations/dates';

export type Window = { months: number[]; start: number };

const MONTH = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i;

export function parseWindow(text: string | null | undefined): Window | null {
  const head = String(text ?? '').split('(')[0];
  const first = MONTH.exec(head);
  if (!first) return null;
  // "December-early January": drop the words between the months so it reads as a range.
  const months = parseOpeningMonths(head.replace(/\b(early|mid|late|end of|start of|beginning of)\s+/gi, ''));
  return months.length ? { months, start: monthIndex(first[1]) } : null;
}

const month = (day: Day) => Number(day.slice(5, 7));
const year = (day: Day) => Number(day.slice(0, 4));

/** Is `today` inside the window? */
export const inWindow = (w: Window | null, today: Day) => !!w && w.months.includes(month(today));

/** Days from `today` to the 1st of the window's next start month (0 when it starts this month). */
export function daysToWindowStart(w: Window, today: Day): number {
  const m = month(today);
  const y = w.start >= m ? year(today) : year(today) + 1;
  const start = Date.UTC(y, w.start - 1, 1);
  const now = Date.UTC(year(today), m - 1, Number(today.slice(8, 10)));
  return Math.max(0, Math.round((start - now) / 86_400_000));
}
