/**
 * When to check an opportunity again (next_check_at). Pure.
 * - daily: the deadline is within 21 days, or today is inside its usual window, or the window starts within 30 days;
 * - monthly: it closed this year and its window is more than 3 months away;
 * - weekly: everything else, including windows that can't be read ("Rolling", "Varies").
 * After 3 unreachable checks in a row it's "check by hand": monthly, so it doesn't fill the daily run.
 */
import { addDays, atLagos, daysBetween, type Day } from '@/lib/automations/dates';
import { daysToWindowStart, inWindow, parseWindow } from './window';

export type Cadence = 'daily' | 'weekly' | 'monthly';
export const HAND_CHECK_AFTER = 3;
const DAYS: Record<Cadence, number> = { daily: 1, weekly: 7, monthly: 30 };

export type ScheduleInput = {
  today: Day;
  deadline: Day | null;
  rolling: boolean;
  usualWindow: string | null;
  /** The signal of the check just made. */
  signal: string;
  /** Unreachable checks in a row, counting this one. */
  failCount: number;
};

export function cadence(i: ScheduleInput): Cadence {
  if (i.failCount >= HAND_CHECK_AFTER) return 'monthly';
  const w = parseWindow(i.usualWindow);
  const left = i.deadline ? daysBetween(i.today, i.deadline) : null;
  if (left != null && left >= 0 && left <= 21) return 'daily';
  if (w && (inWindow(w, i.today) || daysToWindowStart(w, i.today) <= 30)) return 'daily';
  const closedThisYear = i.signal === 'closed' || (!!i.deadline && i.deadline < i.today && i.deadline.slice(0, 4) === i.today.slice(0, 4));
  if (closedThisYear && w && daysToWindowStart(w, i.today) > 90) return 'monthly';
  return 'weekly';
}

/** The next check, at 6 AM Lagos (the daily job's time) on the chosen day. */
export function nextCheckAt(i: ScheduleInput): { cadence: Cadence; at: string } {
  const c = cadence(i);
  return { cadence: c, at: atLagos(addDays(i.today, DAYS[c]), '05:30') };
}
