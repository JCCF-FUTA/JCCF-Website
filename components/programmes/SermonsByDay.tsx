import Link from 'next/link';
import { SermonAudio } from '@/components/media/SermonAudio';
import { Icon } from '@/components/ui/Icon';
import { formatLongDate } from '@/lib/format';
import { dayPlan, type ProgrammeTypeDef } from '@/lib/programmes/programme-types';
import { youtubeUrls } from '@/lib/youtube-urls';
import type { Sermon } from '@/lib/types';

const linkClass = 'inline-flex min-h-12 items-center gap-1.5 rounded-full border border-outline-variant px-4 text-label-lg font-semibold text-primary hover:bg-surface-container';

/** One sermon: title (its own page), minister, then the audio player and download, YouTube and Telegram. */
function SermonItem({ x }: { x: Sermon }) {
  const who = [x.ministerTitle, x.preacher].filter(Boolean).join(' ');
  return (
    <li className="flex flex-col gap-3 rounded-xl border border-outline-variant bg-surface-container-lowest p-5">
      <div>
        <h4 className="text-title-md font-semibold"><Link href={`/media/${x.slug}`} className="hover:text-primary">{x.title}</Link></h4>
        <p className="text-body-md text-on-surface-variant">{[who, x.scripture].filter(Boolean).join(' · ')}</p>
      </div>
      {x.audioUrl && <SermonAudio audioUrl={x.audioUrl} title={x.title} sizeMb={x.audioSizeMb} durationSec={x.durationSec} />}
      {(x.youtubeId || x.telegramUrl) && (
        <div className="flex flex-wrap gap-2">
          {x.youtubeId && <a href={youtubeUrls.watch(x.youtubeId)} target="_blank" rel="noopener noreferrer" className={linkClass}><Icon name="play_arrow" size={20} /> Watch on YouTube</a>}
          {x.telegramUrl && <a href={x.telegramUrl} target="_blank" rel="noopener noreferrer" className={linkClass}><Icon name="send" size={20} /> Listen on Telegram</a>}
        </div>
      )}
    </li>
  );
}

/**
 * A programme's sermons. By-day types (Prayer & Prophetic Week, Teaching Week) are grouped by day, with
 * the days without a sermon (Evangelism, Choir concert) shown as quiet labels; others are one list.
 */
export function SermonsByDay({ sermons, type, start, programmeSlug }: { sermons: Sermon[]; type: ProgrammeTypeDef | null; start: string; programmeSlug: string }) {
  if (!sermons.length) return null;
  const startDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date(start));
  const days = type?.sermonModel === 'days' ? dayPlan(type, startDay) : [];
  const unsorted = sermons.filter((x) => !x.dayNumber || !days.some((d) => d.day === x.dayNumber));
  return (
    <div>
      <h2 className="type-headline mb-6 text-headline-md">Sermons</h2>
      {days.length ? (
        <ol className="flex flex-col gap-6">
          {days.map((d) => {
            const list = sermons.filter((x) => x.dayNumber === d.day);
            if (!d.sermon) return <li key={d.day} className="flex flex-wrap items-baseline gap-x-3 border-l-2 border-outline-variant pl-4 text-on-surface-variant"><span className="font-semibold">{d.label}</span><span className="text-body-sm">{formatLongDate(`${d.date}T12:00:00+01:00`)}</span></li>;
            if (!list.length) return null;
            return (
              <li key={d.day} className="flex flex-col gap-3">
                <h3 className="flex flex-wrap items-baseline gap-x-3 text-title-lg font-semibold">Day {d.day}<span className="text-body-md font-normal text-on-surface-variant">{formatLongDate(`${d.date}T12:00:00+01:00`)}</span></h3>
                <ul className="flex flex-col gap-4">{list.map((x) => <SermonItem key={x.slug} x={x} />)}</ul>
              </li>
            );
          })}
        </ol>
      ) : null}
      {unsorted.length > 0 && <ul className={days.length ? 'mt-6 flex flex-col gap-4' : 'flex flex-col gap-4'}>{unsorted.map((x) => <SermonItem key={x.slug} x={x} />)}</ul>}
      <p className="mt-6"><Link href={`/media?programme=${encodeURIComponent(programmeSlug)}`} className="inline-flex min-h-12 items-center gap-1 font-semibold text-primary">All sermons from this programme <Icon name="arrow_forward" size={20} /></Link></p>
    </div>
  );
}
