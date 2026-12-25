import { StatusChip } from '@/components/ui/Chip';
import { LinkButton } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { daysLeft } from '@/lib/scholarships/browse';
import { TYPE_LABEL } from '@/lib/scholarships/filter';
import type { PublicOpportunity } from '@/lib/scholarships/public';

const date = (d: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d.slice(0, 10)}T00:00:00Z`));

/** "Closes in 9 days" within two weeks (red at 7 days or fewer), else the date; "Rolling"; or when it opens. */
function Countdown({ o, today }: { o: PublicOpportunity; today: string }) {
  if (o.opens_on && o.opens_on.slice(0, 10) > today) return <p className="text-label-lg font-semibold text-on-surface-variant">Opens {date(o.opens_on)}</p>;
  if (o.rolling || !o.deadline) return <p className="text-label-lg font-semibold text-on-surface-variant">Rolling</p>;
  const n = daysLeft(o.deadline, today);
  if (n > 14) return <p className="text-label-lg font-semibold text-on-surface">Closes {date(o.deadline)}</p>;
  return (
    <p className={cn('text-label-lg font-semibold tabular-nums', n <= 7 ? 'text-error' : 'text-on-surface')}>
      {n === 0 ? 'Closes today' : n === 1 ? 'Closes tomorrow' : `Closes in ${n} days`}
      <span className="font-normal text-on-surface-variant"> · {date(o.deadline)}</span>
    </p>
  );
}

/** "Last checked: 3 days ago", from the watcher. */
export function checkedAgo(iso: string | null | undefined, now = Date.now()): string | null {
  if (!iso) return null;
  const days = Math.floor((now - Date.parse(iso)) / 86_400_000);
  return `Last checked: ${days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`}`;
}

/** One open opportunity on /scholarships. Our own summary, and the sponsor's link only. */
export function OpportunityCard({ o, today }: { o: PublicOpportunity; today: string }) {
  const facts = [
    ['Level', o.levels.length ? (o.levels.includes('Any') ? 'Any level' : o.levels.join(', ')) : null],
    ['Field', o.fields === 'stem' ? 'STEM' : o.fields === 'all' ? 'All programmes' : o.field_of_study ?? null],
    ['Minimum CGPA', o.min_cgpa],
    ['Amount', o.amount],
  ].filter((f): f is [string, string] => !!f[1]);
  const needs = [
    ['Who can apply', o.key_requirements?.trim() || null],
    ['Documents', o.documents_required?.trim() || null],
    ['How to apply', o.how_to_apply?.trim() || null],
    ['Notes', o.eligibility_notes?.trim() || null],
  ].filter((f): f is [string, string] => !!f[1]);
  return (
    <article data-snow="card" className="flex flex-col gap-4 rounded-2xl border border-outline-variant bg-surface p-5 medium:p-6">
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
      <div className="flex flex-col gap-3">
        <h4 className="text-label-lg font-semibold">What you’ll need</h4>
        {needs.length > 0 && (
          <dl className="flex flex-col gap-3">
            {needs.map(([k, v]) => (
              <div key={k} className="flex flex-col gap-0.5">
                <dt className="text-label-md font-semibold text-on-surface-variant">{k}</dt>
                <dd className="text-body-md text-on-surface-variant">{v}</dd>
              </div>
            ))}
          </dl>
        )}
        <p className="text-body-md text-on-surface-variant">Always check the sponsor’s page before you apply. Requirements can change.</p>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <LinkButton href={o.official_url} external trailingIcon="north_east" rel="noopener nofollow noreferrer" target="_blank">
          Apply on the official site
        </LinkButton>
        {checkedAgo(o.last_checked_at) && <p className="text-body-sm text-on-surface-variant">{checkedAgo(o.last_checked_at)}</p>}
      </div>
    </article>
  );
}
