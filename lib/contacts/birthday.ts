/**
 * Birthdays: a day and a month, never a year. Pure helpers shared by the backoffice pages, the
 * spreadsheet import and (later) birthday emails, so every part of the site reads them the same way.
 */

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const;
export const MONTHS_SHORT = MONTHS.map((m) => m.slice(0, 3));

/** Longest the day can be in each month. February allows 29 (it moves to the 28th in other years). */
export const maxDay = (month: number) => (month === 2 ? 29 : [4, 6, 9, 11].includes(month) ? 30 : 31);

export const isBirthday = (day: number | null | undefined, month: number | null | undefined): boolean =>
  Number.isInteger(day) && Number.isInteger(month) && month! >= 1 && month! <= 12 && day! >= 1 && day! <= maxDay(month!);

/** "14 Mar", or "" when there's no birthday. */
export const formatBirthday = (day: number | null | undefined, month: number | null | undefined) =>
  isBirthday(day, month) ? `${day} ${MONTHS_SHORT[month! - 1]}` : '';

/** Sort key: 1 January first, people without a birthday last. */
export const birthdayKey = (day: number | null | undefined, month: number | null | undefined) =>
  isBirthday(day, month) ? month! * 100 + day! : 9999;

/** A month from 3, "03", "March", "Mar" or "Sept" (any case). null when it isn't one. */
export function parseMonth(raw: unknown): number | null {
  const s = String(raw ?? '').trim().toLowerCase().replace(/\.$/, '');
  if (!s) return null;
  if (/^\d{1,2}$/.test(s)) {
    const n = Number(s);
    return n >= 1 && n <= 12 ? n : null;
  }
  if (s === 'sept') return 9;
  const i = MONTHS.findIndex((m) => m.toLowerCase() === s || (s.length === 3 && m.toLowerCase().startsWith(s)));
  return i >= 0 ? i + 1 : null;
}

/** A day of the month from "14", "14th" or 14. null when it isn't one. */
export function parseDay(raw: unknown): number | null {
  const s = String(raw ?? '').trim().toLowerCase().replace(/(st|nd|rd|th)$/, '');
  if (!/^\d{1,2}$/.test(s)) return null;
  const n = Number(s);
  return n >= 1 && n <= 31 ? n : null;
}

/**
 * Day and month from one "birthday" cell. The year, if any, is thrown away. Reads a Date (Excel), ISO
 * "1999-03-14", "14/03/1999" or "14-3" (day first, as written in Nigeria), "14 March", "March 14",
 * "14 Mar 1999". null when it can't be read.
 */
export function parseBirthdayCell(raw: unknown): { day: number; month: number } | null {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) return { day: raw.getUTCDate(), month: raw.getUTCMonth() + 1 };
  const s = String(raw ?? '').trim().replace(/,/g, ' ').replace(/\s+/g, ' ');
  if (!s) return null;
  const ok = (day: number | null, month: number | null) => (day && month && isBirthday(day, month) ? { day, month } : null);

  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(s); // 1999-03-14 (ISO, also what Excel dates become as text)
  if (m) return ok(Number(m[3]), Number(m[2]));
  m = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?$/.exec(s); // 14/03/1999, 14-3, 14.03
  if (m) return ok(Number(m[1]), Number(m[2]));
  m = /^(\d{1,2})(?:st|nd|rd|th)? (?:of )?([a-z]+)\.?(?: \d{2,4})?$/i.exec(s); // 14 March, 14th of Mar 1999
  if (m) return ok(parseDay(m[1]), parseMonth(m[2]));
  m = /^([a-z]+)\.? (\d{1,2})(?:st|nd|rd|th)?(?: \d{2,4})?$/i.exec(s); // March 14, Mar 14 1999
  if (m) return ok(parseDay(m[2]), parseMonth(m[1]));
  return null;
}
