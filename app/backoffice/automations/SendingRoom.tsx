import { forecast, type Forecast } from '@/lib/automations/forecast';
import { Notice } from '../ui';

const shortDay = (d: string) => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${d.slice(0, 10)}T00:00:00Z`));
const n = (v: number, one: string, many = `${one}s`) => `${v} ${v === 1 ? one : many}`;

export { forecast };

/** The next 14 days of planned emails against the daily limit, with what moves or is dropped on a full day. */
export function SendingRoom({ f, limitText }: { f: Forecast | null; limitText: string }) {
  if (!f) return <p className="text-body-md text-on-surface-variant">The plan couldn’t be worked out just now. Reload the page to try again.</p>;
  const max = Math.max(f.limit, ...f.days.map((d) => d.used + d.emails), 1);
  const full = f.days.filter((d) => d.moves.length || d.drops.length);
  return (
    <div className="flex flex-col gap-4">
      <p className="text-body-md text-on-surface-variant">
        Planned emails for the next 14 days against the daily limit of {limitText}. Newsletters waiting in the queue use whatever is left each day.
        {f.test ? ' Counted as if test mode were off: while it’s on, only the executives get copies.' : ''}{f.paused ? ' Everything is paused, so nothing is counted.' : ''}
      </p>
      {f.notes.map((n) => <Notice key={n} tone="warn">{n}</Notice>)}
      {full.length > 0 && (
        <Notice tone={full.some((d) => d.drops.length) ? 'error' : 'warn'} title={`${n(full.length, 'day goes', 'days go')} over the limit`}>
          The most urgent emails go first (the day-of and 2–3 day reminders, then other reminders, recaps and birthdays, the Saturday email, then greetings). Details under each day.
        </Notice>
      )}
      <ul className="flex flex-col gap-2" aria-label="Planned emails per day, next 14 days">
        {f.days.map((d, i) => {
          const over = d.moves.length > 0 || d.drops.length > 0;
          return (
            <li key={d.day} className="flex flex-col gap-1">
              <div className="grid grid-cols-[6.5rem_1fr_5.5rem] items-center gap-3 text-body-sm tabular-nums">
                <span className={i === 0 ? 'font-semibold' : 'text-on-surface-variant'}>{i === 0 ? 'Today' : shortDay(d.day)}</span>
                <span className="relative h-3 rounded-full bg-surface-container" title={d.parts.map((p) => `${p.label}: ${p.people}`).join('\n') || 'Nothing planned'}>
                  {d.used > 0 && <span className="absolute inset-y-0 left-0 rounded-full bg-outline" style={{ width: `${Math.min(100, (d.used / max) * 100)}%` }} />}
                  <span className={`absolute inset-y-0 rounded-full ${d.drops.length ? 'bg-error' : over ? 'bg-tertiary' : 'bg-primary'}`} style={{ left: `${Math.min(100, (d.used / max) * 100)}%`, width: `${Math.min(100 - (d.used / max) * 100, (d.emails / max) * 100)}%` }} />
                  <span className="absolute inset-y-[-3px] w-px bg-on-surface-variant" style={{ left: `${(f.limit / max) * 100}%` }} aria-hidden="true" />
                </span>
                <span className="text-right">{d.emails}{d.used ? ` + ${d.used} sent` : ''}</span>
              </div>
              {d.parts.length > 0 && <p className="text-body-sm text-on-surface-variant medium:pl-[7.25rem]">{d.parts.map((p) => `${p.label}: ${p.people}`).join(' · ')}</p>}
              {over && (
                <ul className="flex flex-col gap-0.5 text-body-sm medium:pl-[7.25rem]">
                  {d.moves.map((m) => <li key={m} className="text-on-surface">Moves: {m}</li>)}
                  {d.drops.map((m) => <li key={m} className="font-semibold text-error">Dropped: {m}</li>)}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

