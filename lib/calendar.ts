import type { Programme } from './types';
import { toPlainText } from './content/blocks';
import { SITE } from './site';

/** 20270125T170000Z (UTC), the format calendar links and .ics files use for timed events */
export const utcStamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** YYYYMMDD in Africa/Lagos, for all-day events */
export const lagosDay = (iso: string, addDays = 0) => {
  const d = new Date(new Date(iso).getTime() + addDays * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: SITE.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d).replace(/-/g, '');
};

/** A programme with no end time is booked for 3 hours. */
export const programmeEnd = (p: Programme) => p.end ?? new Date(new Date(p.start).getTime() + 3 * 3_600_000).toISOString();

/**
 * "Add to calendar": Google Calendar's new-event page, filled in with the programme's title, dates,
 * venue and a link back to the site. The visitor checks it and taps Save (no file download).
 * Apple and Outlook users can still get an .ics file from the programme page (`icsHref`).
 */
export function googleCalendarUrl(p: Programme) {
  const dates = p.allDay
    ? `${lagosDay(p.start)}/${lagosDay(p.end ?? p.start, 1)}`
    : `${utcStamp(p.start)}/${utcStamp(programmeEnd(p))}`;
  const about = p.summary ?? toPlainText(p.body).slice(0, 300);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `${p.title} (JCCF FUTA)`,
    dates,
    details: [about, `${SITE.url}/programmes/${p.slug}`].filter(Boolean).join('\n\n'),
    ctz: SITE.timeZone,
  });
  if (p.venue) params.set('location', p.venue);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/** The same event as an .ics file, for Apple Calendar and Outlook. */
export const icsHref = (p: Programme) => `/api/calendar/${p.slug}`;
