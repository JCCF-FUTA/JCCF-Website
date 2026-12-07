import Link from 'next/link';
import { Icon } from '@/components/ui/Icon';
import { addDays, birthdayInYear, dateKey, isBirthdayOn, longDate, MONTHS, type CalendarDate } from '@/lib/contacts/birthday';
import type { PersonWithRoles } from '@/lib/contacts/data';
import { Empty, Notice, Panel } from '../ui';

const DAYS_AHEAD = 30;

/** "Committee of Presidents · President", current lists first; past ones marked. */
function Roles({ p }: { p: PersonWithRoles }) {
  if (!p.roles.length) return <span className="text-on-surface-variant">Not on a list</span>;
  const shown = p.roles.slice(0, 2);
  return (
    <span className="text-on-surface-variant">
      {shown.map((r, i) => (
        <span key={i}>
          {i > 0 && '; '}
          {[r.position, r.list].filter(Boolean).join(', ')}{!r.is_current && ' (past)'}
        </span>
      ))}
      {p.roles.length > 2 && ` and ${p.roles.length - 2} more`}
    </span>
  );
}

function Person({ p, note }: { p: PersonWithRoles; note?: string }) {
  return (
    <li className="flex flex-col py-2 text-body-md">
      <span>
        <Link href={`/backoffice/contacts/person/${p.id}`} className="font-semibold text-primary">{p.full_name}</Link>
        {note && <span className="text-on-surface-variant"> · {note}</span>}
      </span>
      <Roles p={p} />
    </li>
  );
}

/** Today, the next 30 days by date, and every month. `today` is a Lagos calendar date. */
export function BirthdaysView({ people, missing, today }: { people: PersonWithRoles[]; missing: number; today: CalendarDate }) {
  const on = (d: typeof today) => people.filter((p) => isBirthdayOn(p.birthday_day, p.birthday_month, d));
  const todays = on(today);
  const upcoming = Array.from({ length: DAYS_AHEAD }, (_, i) => addDays(today, i + 1))
    .map((d, i) => ({ d, inDays: i + 1, people: on(d) }))
    .filter((g) => g.people.length);

  // Month by month, starting with this month. 29 February people say where they're kept this year.
  const months = Array.from({ length: 12 }, (_, i) => ((today.month - 1 + i) % 12) + 1).map((m) => {
    const year = m < today.month ? today.year + 1 : today.year;
    return {
      m, year,
      people: people.filter((p) => p.birthday_month === m).sort((a, b) => a.birthday_day! - b.birthday_day! || a.full_name.localeCompare(b.full_name)),
    };
  });

  return (
    <div className="flex flex-col gap-6">
      {missing > 0 && (
        <Notice title={`${missing} ${missing === 1 ? 'person has' : 'people have'} no birthday on file`}>
          <Link href="/backoffice/contacts?birthday=missing" className="font-semibold text-primary underline">See who</Link> and add theirs from their contact page.
        </Notice>
      )}

      <Panel title={`Today, ${longDate(today)}`}>
        {todays.length ? <ul className="divide-y divide-outline-variant">{todays.map((p) => <Person key={p.id} p={p} />)}</ul> : <Empty>No birthdays today.</Empty>}
      </Panel>

      <Panel title={`The next ${DAYS_AHEAD} days`}>
        {!upcoming.length ? <Empty>No birthdays in the next {DAYS_AHEAD} days.</Empty> : (
          <div className="flex flex-col gap-4">
            {upcoming.map((g) => (
              <section key={dateKey(g.d)} aria-label={longDate(g.d)}>
                <h3 className="flex items-baseline gap-2 text-title-sm font-semibold">
                  <Icon name="cake" size={20} className="self-center text-primary" /> {longDate(g.d)}
                  <span className="text-body-md font-normal text-on-surface-variant">{g.inDays === 1 ? 'tomorrow' : `in ${g.inDays} days`}</span>
                </h3>
                <ul className="divide-y divide-outline-variant pl-7">{g.people.map((p) => <Person key={p.id} p={p} />)}</ul>
              </section>
            ))}
          </div>
        )}
      </Panel>

      <section aria-labelledby="months-title" className="flex flex-col gap-4">
        <h2 id="months-title" className="text-title-lg font-semibold">Month by month</h2>
        <nav aria-label="Months" className="flex flex-wrap gap-1">
          {months.map(({ m, people: ps }) => (
            <a key={m} href={`#month-${m}`} className="inline-flex h-10 items-center rounded-full border border-outline-variant bg-surface px-3 text-label-lg font-semibold hover:bg-surface-container">
              {MONTHS[m - 1].slice(0, 3)} <span className="ml-1 font-normal text-on-surface-variant tabular-nums">{ps.length}</span>
            </a>
          ))}
        </nav>
        <div className="grid gap-4 medium:grid-cols-2">
          {months.map(({ m, year, people: ps }) => (
            <Panel key={m} title={`${MONTHS[m - 1]} ${year}`}>
              <div id={`month-${m}`} className="-mt-2 scroll-mt-24">
                {!ps.length ? <p className="text-body-md text-on-surface-variant">No birthdays.</p> : (
                  <ul className="divide-y divide-outline-variant">
                    {ps.map((p) => {
                      const kept = birthdayInYear(p.birthday_day!, p.birthday_month!, year);
                      const leapNote = kept.day !== p.birthday_day ? `29 Feb, kept on 28 Feb in ${year}` : undefined;
                      return <Person key={p.id} p={p} note={leapNote ?? `${p.birthday_day} ${MONTHS[m - 1].slice(0, 3)}`} />;
                    })}
                  </ul>
                )}
              </div>
            </Panel>
          ))}
        </div>
      </section>
    </div>
  );
}
