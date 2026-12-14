import { lagosDay, utcStamp } from '@/lib/calendar';
import { SITE } from '@/lib/site';
import type { AutoProgramme } from './types';

/** The programme's page on the website. */
export const programmeUrl = (p: Pick<AutoProgramme, 'slug'>) => `${SITE.url}/programmes/${p.slug}`;

/**
 * "Add to Google Calendar": Google's new-event page, filled in. Times are UTC (…Z) so every phone shows
 * them in its own zone; a programme whose time isn't announced is an all-day event. No .ics file.
 */
export function calendarUrl(p: AutoProgramme) {
  const end = p.end ?? new Date(new Date(p.start).getTime() + 3 * 3_600_000).toISOString();
  const dates = p.allDay ? `${lagosDay(p.start)}/${lagosDay(p.end ?? p.start, 1)}` : `${utcStamp(p.start)}/${utcStamp(end)}`;
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `${p.title} (JCCF FUTA)`,
    dates,
    details: [p.summary ?? '', programmeUrl(p)].filter(Boolean).join('\n\n'),
  });
  if (p.venue) params.set('location', `${p.venue}, FUTA, Akure`);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/** Google Maps directions search for a place on or near campus: "<place>, FUTA, Akure". */
export function mapsUrl(place: string) {
  const q = /akure/i.test(place) ? place : `${place}, FUTA, Akure`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}
