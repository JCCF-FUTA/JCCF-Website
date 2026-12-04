/**
 * Scheduling in Lagos time (UTC+1 all year). The daily job runs between 8 and 9 AM (Vercel Hobby cron:
 * once a day, at an imprecise minute in the hour). On the scheduled day it hands the emails to Brevo
 * with the exact time, so any time after 9 AM is precise. Earlier times go out with the morning run.
 * A schedule for later today is handed over straight away, when you confirm.
 */
export const MIN_LEAD_MINUTES = 10;
export const MAX_DAYS_AHEAD = 60;

/** "2027-01-17" + "18:30" in Lagos → the UTC instant, or null if it isn't a real date and time. */
export function lagosToUtc(date: string, time: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const d = new Date(`${date}T${time}:00+01:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export const lagosToday = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(now);

/** Why a schedule can't be used, or '' if it's fine. */
export function scheduleProblem(date: string, time: string, now = Date.now()) {
  const at = lagosToUtc(date, time);
  if (!at) return 'Choose a date and a time.';
  if (at.getTime() < now + MIN_LEAD_MINUTES * 60_000) return `Choose a time at least ${MIN_LEAD_MINUTES} minutes from now.`;
  if (at.getTime() > now + MAX_DAYS_AHEAD * 86_400_000) return `Choose a date within ${MAX_DAYS_AHEAD} days.`;
  return '';
}

/** Says plainly when it will really go out. */
export function scheduleNote(date: string, time: string, now = new Date()) {
  if (!lagosToUtc(date, time)) return '';
  if (date === lagosToday(now)) return 'Brevo sends it at exactly this time.';
  if (time < '09:00') return 'Times before 9 AM go out with the morning run, between 8 and 9 AM that day.';
  return 'The morning run that day hands it to Brevo, which sends it at exactly this time.';
}
