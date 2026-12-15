import { StatusChip } from '@/components/ui/Chip';
import { LinkButton } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { daysLeft } from '@/lib/scholarships/browse';
import { TYPE_LABEL } from '@/lib/scholarships/filter';
import type { PublicOpportunity } from '@/lib/scholarships/public';

const date = (d: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d.slice(0, 10)}T00:00:00Z`));

/** "Closes in 9 days" (red at 7 days or fewer), "Closes today", "Rolling", or when it opens. */
function Countdown({ o, today }: { o: PublicOpportunity; today: string }) {
  if (o.opens_on && o.opens_on.slice(0, 10) > today) return <p className="text-label-lg font-semibold text-on-surface-variant">Opens {date(o.opens_on)}</p>;
  if (o.rolling || !o.deadline) return <p className="text-label-lg font-semibold text-on-surface-variant">Rolling: no fixed deadline</p>;
  const n = daysLeft(o.deadline, today);
  const urgent = n <= 7;
  return (
    <p className={cn('text-label-lg font-semibold tabular-nums', urgent ? 'text-error' : 'text-on-surface')}>
      {n === 0 ? 'Closes today' : n === 1 ? 'Closes tomorrow' : `Closes in ${n} days`}
      <span className="font-normal text-on-surface-variant"> · {date(o.deadline)}</span>
    </p>
  );
}

/** One open opportunity on /scholarships. Our own summary, and the sponsor's link only. */
export function OpportunityCard({ o, today }: { o: PublicOpportunity; today: string }) {
  const facts = [
    ['Level', o.levels.length ? (o.levels.includes('Any') ? 'Any level' : o.levels.join(', ')) : null],
    ['Field', o.fields === 'stem' ? 'STEM' : o.fields === 'all' ? 'All programmes' : null],
    ['Minimum CGPA', o.min_cgpa],
    ['Amount', o.amount],
  ].filter((f): f is [string, string] => !!f[1]);
  return (
    <article className="flex flex-col gap-4 rounded-2xl border border-outline-variant bg-surface p-5 medium:p-6">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <StatusChip kind="neutral">{TYPE_LABEL[o.type]}</StatusChip>
        <Countdown o={o} today={today} />
      </div>
      <div className="flex flex-col gap-1">
        <h3 className="text-title-lg font-semibold text-balance">{o.title}</h3>
        {o.sponsor && <p className="text-body-md text-on-surface-variant">{o.sponsor}</p>}
      </div>
      {facts.length > 0 && (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 medium:grid-cols-4">
          {facts.map(([k, v]) => (
            <div key={k} className="flex flex-col">
              <dt className="text-label-md font-semibold text-on-surface-variant">{k}</dt>
              <dd className="text-body-md">{v}</dd>
            </div>
          ))}
        </dl>
      )}
      <p className="text-body-lg">{o.summary}</p>
      {o.eligibility_notes && <p className="text-body-md text-on-surface-variant">{o.eligibility_notes}</p>}
      <div>
        <LinkButton href={o.official_url} external trailingIcon="north_east" rel="noopener nofollow noreferrer" target="_blank">
          Apply on the official site
        </LinkButton>
      </div>
    </article>
  );
}
