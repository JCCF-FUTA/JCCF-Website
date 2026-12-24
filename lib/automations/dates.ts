/**
 * Dates for the automatic emails. A "day" is a Lagos calendar date as 'YYYY-MM-DD' (Lagos is UTC+1 all
 * year, no daylight saving). Pure functions: no clock is read unless `now` is left out.
 */

export type Day = string;

export const lagosDayOf = (d: Date | string = new Date()): Day =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(typeof d === 'string' ? new Date(d) : d);

const toUtc = (day: Day) => new Date(`${day}T00:00:00Z`);
export const addDays = (day: Day, n: number): Day => {
  const t = toUtc(day);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
/** Whole days from a to b (b later → positive). */
export const daysBetween = (a: Day, b: Day) => Math.round((toUtc(b).getTime() - toUtc(a).getTime()) / 86_400_000);
/** 0 = Sunday … 6 = Saturday. */
export const weekday = (day: Day) => toUtc(day).getUTCDay();
/** The UTC instant for a Lagos day and 'HH:MM'. */
export const atLagos = (day: Day, time: string) => new Date(`${day}T${time}:00+01:00`).toISOString();

const fmt = (day: Day, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { ...o, timeZone: 'UTC' }).format(toUtc(day));
/** "Saturday 3 April" */
export const longDay = (day: Day) => fmt(day, { weekday: 'long', day: 'numeric', month: 'long' });
/** "3 April 2027" */
export const dayMonthYear = (day: Day) => fmt(day, { day: 'numeric', month: 'long', year: 'numeric' });
export const monthName = (day: Day) => fmt(day, { month: 'long' });
/** "Saturday" */
export const weekdayName = (day: Day) => fmt(day, { weekday: 'long' });
/** "5:00 PM" in Lagos for an instant. */
export const lagosTime = (iso: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso)).replace(' ', ' ').toUpperCase();

/**
 * Easter Sunday (Gregorian), by the Anonymous Gregorian algorithm (Meeus/Jones/Butcher).
 * 2027-03-28, 2028-04-16, 2029-04-01, 2030-04-21.
 */
export function easterSunday(year: number): Day {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export type HolidayKey = 'good-friday' | 'easter' | 'ascension' | 'pentecost' | 'independence' | 'christmas' | 'boxing-day';
export type Holiday = { key: HolidayKey; name: string; day: Day };

/**
 * The holidays that get a greeting. New Year's Day isn't here: on 1 January the new-year email takes the
 * place of both the new-month email and a holiday greeting.
 */
export function holidaysIn(year: number): Holiday[] {
  const easter = easterSunday(year);
  return [
    { key: 'good-friday', name: 'Good Friday', day: addDays(easter, -2) },
    { key: 'easter', name: 'Easter', day: easter },
    { key: 'ascension', name: 'Ascension Day', day: addDays(easter, 39) },
    { key: 'pentecost', name: 'Pentecost', day: addDays(easter, 49) },
    { key: 'independence', name: 'Independence Day', day: `${year}-10-01` },
    { key: 'christmas', name: 'Christmas', day: `${year}-12-25` },
    { key: 'boxing-day', name: 'Boxing Day', day: `${year}-12-26` },
  ];
}
