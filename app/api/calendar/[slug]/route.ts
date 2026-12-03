import { getProgramme } from '@/lib/data';
import { toPlainText } from '@/lib/content/blocks';
import { SITE } from '@/lib/site';
import { lagosDay as day, programmeEnd, utcStamp as stamp } from '@/lib/calendar';

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');

/** An .ics file for one programme, for Apple Calendar and Outlook (the calendar icons open Google Calendar instead). */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = await getProgramme(slug);
  if (!p) return new Response('Not found', { status: 404 });
  const end = programmeEnd(p);
  const url = `${SITE.url}/programmes/${p.slug}`;
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//JCCF FUTA//Programmes//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${p.slug}@jccffuta.org`,
    `DTSTAMP:${stamp(new Date().toISOString())}`,
    ...(p.allDay
      ? [`DTSTART;VALUE=DATE:${day(p.start)}`, `DTEND;VALUE=DATE:${day(p.end ?? p.start, 1)}`]
      : [`DTSTART:${stamp(p.start)}`, `DTEND:${stamp(end)}`]),
    `SUMMARY:${esc(`${p.title} (JCCF FUTA)`)}`,
    p.venue ? `LOCATION:${esc(p.venue)}` : '',
    `DESCRIPTION:${esc(`${p.summary ?? toPlainText(p.body).slice(0, 300)}\n\n${url}`)}`,
    `URL:${url}`,
    'BEGIN:VALARM', p.allDay ? 'TRIGGER:-PT12H' : 'TRIGGER:-PT1H', 'ACTION:DISPLAY', `DESCRIPTION:${esc(p.title)}`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].filter(Boolean).join('\r\n');
  return new Response(ics, {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': `attachment; filename="${p.slug}.ics"`,
      'Cache-Control': 'public, max-age=300',
    },
  });
}
