import 'server-only';
import { googleCalendarUrl } from '@/lib/calendar';
import { getProgrammes, getSermons } from '@/lib/data';
import { dateParts, formatTime, isPast, programmeLine } from '@/lib/format';
import { SITE } from '@/lib/site';
import { getLatestVideos } from '@/lib/youtube';
import type { AnnouncementFill, ProgrammeCard, SermonCard } from './content';

/**
 * Choices for the editor's Programme and Sermon blocks, from Sanity (and the YouTube channel for
 * sermons). The chosen card's details are copied into the email, so a later edit in Sanity doesn't
 * change an email that was already sent.
 */

/** "1:24:05" → "1 hr 24 min"; "45:10" → "45 min" */
function minutes(duration?: string) {
  if (!duration) return '';
  const parts = duration.split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return '';
  const [h, m] = parts.length === 3 ? [parts[0], parts[1]] : [0, parts[0]];
  if (!h && !m) return '';
  return h ? `${h} hr${m ? ` ${m} min` : ''}` : `${m} min`;
}

const titleMonth = (m: string) => m.charAt(0) + m.slice(1).toLowerCase();

export type CardOptions = {
  programmes: (ProgrammeCard & { upcoming: boolean; fill: AnnouncementFill })[];
  sermons: (SermonCard & { date: string })[];
};

export async function cardOptions(): Promise<CardOptions> {
  const [all, sermons, videos] = await Promise.all([getProgrammes(), getSermons(), getLatestVideos(12)]);
  const now = Date.now();
  const upcoming = all.filter((p) => !isPast(p, now));
  const past = all.filter((p) => isPast(p, now)).reverse().slice(0, 6);

  const programmes = [...upcoming, ...past].map((p) => {
    const d = dateParts(p.start);
    const url = `${SITE.url}/programmes/${p.slug}`;
    return {
      slug: p.slug, title: p.title, day: d.day, month: d.month, line: programmeLine(p), url, upcoming: !isPast(p, now),
      fill: {
        weekday: d.weekday, date: `${d.day} ${titleMonth(d.month)}`, title: p.title,
        time: p.allDay ? '' : formatTime(p.start), venue: p.venue ?? '',
        buttonLabel: 'Add to Google Calendar', buttonUrl: googleCalendarUrl(p), url,
      },
    };
  });

  const byVideo = new Map(videos.map((v) => [v.id, v]));
  const fromSanity = [...sermons].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20).map((s) => ({
    title: s.title,
    preacher: s.preacher ?? '',
    duration: minutes(s.youtubeId ? byVideo.get(s.youtubeId)?.duration : undefined),
    youtubeId: s.youtubeId ?? '',
    url: `${SITE.url}/media/${s.slug}`,
    audioUrl: s.audioUrl ? `${SITE.url}/media/${s.slug}` : '',
    date: s.date,
  }));
  const linked = new Set(fromSanity.map((s) => s.youtubeId).filter(Boolean));
  const fromYouTube = videos.filter((v) => !linked.has(v.id)).map((v) => ({
    title: v.title, preacher: '', duration: minutes(v.duration), youtubeId: v.id,
    url: `https://www.youtube.com/watch?v=${v.id}`, audioUrl: '', date: v.published,
  }));
  return { programmes, sermons: [...fromSanity, ...fromYouTube] };
}
