/**
 * Home → the area cards (Group 10): small pure helpers, so the tests can check them.
 * Privacy: birthdays show a first name and the day only; Home is inside the back office.
 */
import { addDays, isBirthdayOn, type CalendarDate } from '@/lib/contacts/birthday';

export type BirthdayPerson = { full_name: string | null; birthday_day: number | null; birthday_month: number | null };

/** The first word of a name ("Adaeze Okafor" → "Adaeze"). */
export const firstName = (name: string | null | undefined) => name?.trim().split(/\s+/)[0] ?? '';

/** The next birthday from today (today counts), within a year. Several on one day: the first, plus how many others. */
export function nextBirthday(people: BirthdayPerson[], today: CalendarDate): { name: string; date: CalendarDate; inDays: number; others: number } | null {
  for (let i = 0; i < 366; i++) {
    const on = addDays(today, i);
    const those = people.filter((p) => p.full_name?.trim() && isBirthdayOn(p.birthday_day, p.birthday_month, on));
    if (those.length) return { name: firstName(those[0].full_name), date: on, inDays: i, others: those.length - 1 };
  }
  return null;
}

/** "12 of 40 opened (30%)": a percentage never appears without its count. */
export function openedLine(views: number, sent: number): string {
  if (!sent) return 'Not sent yet';
  return `${views} of ${sent} opened (${Math.round((views / sent) * 100)}%)`;
}

/** "Today", "Tomorrow", "In 5 days". */
export const inDaysLabel = (n: number) => (n <= 0 ? 'Today' : n === 1 ? 'Tomorrow' : `In ${n} days`);
