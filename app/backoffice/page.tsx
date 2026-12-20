import Link from 'next/link';
import { cn } from '@/lib/cn';
import { formatRange } from '@/lib/format';
import { MONTHS_SHORT } from '@/lib/contacts/birthday';
import { inDaysLabel, openedLine } from '@/lib/home/areas';
import { Button, Card, LiveSwitch, NeedsYouList, PageHeader, StatCard, StripeBar } from '@/components/backoffice/ui';
import { Icon } from '@/components/ui/Icon';
import { setLive } from './content/actions';
import { requireExecutive } from './guard';
import { loadHome, type Areas, type HomeData } from './home-data';

export const dynamic = 'force-dynamic';

const DAY = 86_400_000;
const lagosHour = (now: Date) => Number(new Intl.DateTimeFormat('en-NG', { timeZone: 'Africa/Lagos', hour: 'numeric', hour12: false }).format(now));
const shortDate = (iso: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Lagos' }).format(new Date(iso));
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "Good morning, Kayode": Lagos time of day and the first word of the Google name. */
function greeting(name: string | null, now: Date) {
  const hour = lagosHour(now);
  const part = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
  const first = name?.trim().split(/\s+/)[0];
  return `Good ${part}${first ? `, ${first}` : ''}`;
}

/** "3 things need you today. Freshers Summit starts in 4 days." */
function summary(h: HomeData, now: Date) {
  const n = h.needs.length;
  const needs = n ? `${plural(n, 'thing')} need${n === 1 ? 's' : ''} you today.` : 'Nothing needs you today.';
  if (!h.next) return needs;
  const days = Math.max(0, Math.ceil((Date.parse(h.next.start) - now.getTime()) / DAY));
  const when = days === 0 ? 'starts today' : days === 1 ? 'starts tomorrow' : `starts in ${days} days`;
  return `${needs} ${h.next.title} ${when}.`;
}

/**
 * Home (DESIGN-BACKOFFICE.md › Layout › Home): what needs you today, the live switch, four numbers, the
 * next programme and a card for each area. One red highlight: the most urgent number.
 */
export default async function Home() {
  const admin = await requireExecutive();
  const now = new Date();
  const h = await loadHome(admin.sb, now, { areas: true });
  // Inbox if anything is waiting, otherwise To approve if above 0, otherwise no red card.
  const waiting = (label: string) => (h.tiles.find((t) => t.label === label)?.value ?? 0) > 0;
  const brand = waiting('Inbox') ? 'Inbox' : waiting('To approve') ? 'To approve' : null;

  return (
    <div className="grid grid-cols-1 gap-4 min-[48rem]:gap-6 min-[64rem]:grid-cols-12">
      <PageHeader display className="mb-0 min-[48rem]:mb-0 min-[64rem]:col-span-12" title={greeting(admin.name, now)} line={summary(h, now)}
        actions={
          <div className="grid w-full grid-cols-2 gap-2 min-[40rem]:flex min-[40rem]:w-auto min-[40rem]:flex-wrap min-[40rem]:justify-end">
            <Button size="sm" href="/backoffice/newsletters/new" icon="edit">New message</Button>
            <Button size="sm" href="/backoffice/sermons/new" variant="secondary" icon="mic">Add sermon</Button>
            <Button size="sm" href="/backoffice/programmes/new" variant="secondary" icon="calendar_add_on">New programme</Button>
            <Button size="sm" href="/backoffice/scholarships?tab=add" variant="secondary" icon="school">Add opportunity</Button>
          </div>
        } />

      <div className="min-[64rem]:col-span-12">
        <LiveSwitch current={h.live} canSave={h.canSaveLive} action={setLive} />
      </div>

      <ul aria-label="Numbers" className="grid grid-cols-1 gap-4 min-[30rem]:grid-cols-2 min-[48rem]:gap-6 min-[64rem]:col-span-12 min-[64rem]:grid-cols-4">
        {h.tiles.map((t) => (
          <li key={t.label} className="flex">
            <StatCard className="flex-1" label={t.label} value={t.value} line={t.line} href={t.href} brand={brand === t.label} />
          </li>
        ))}
      </ul>

      <Card title="Needs you" titleId="needs-title" className={cn('min-[64rem]:col-span-8', h.handover.show && 'min-[64rem]:row-span-2')}>
        <NeedsYouList needs={h.needs} now={now} />
      </Card>

      <NextProgramme h={h} />
      {h.handover.show ? <Handover done={h.handover.done} total={h.handover.total} /> : null}

      {h.areas && <AreaCards a={h.areas} />}
      {h.areas && <OpportunitiesStrip a={h.areas} />}
    </div>
  );
}

function NextProgramme({ h }: { h: HomeData }) {
  const p = h.next;
  return (
    <Card title="Next programme" titleId="next-title" className="min-[64rem]:col-span-4 min-[64rem]:self-start">
      {p ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <p className="text-bo-title text-balance text-bo-ink">{p.title}</p>
            <p className="text-bo-small text-bo-ink-muted">{formatRange(p.start, p.end)}{p.venue ? ` · ${p.venue}` : ''}</p>
          </div>
          {p.sermonSlots && (
            <StripeBar done={p.sermonSlots.filled} total={p.sermonSlots.total}
              label={`${p.sermonSlots.filled} of ${p.sermonSlots.total} sermon ${p.sermonSlots.total === 1 ? 'slot' : 'slots'} filled`} />
          )}
          <div className="flex flex-wrap gap-2">
            <Button href={p.adminId ? `/backoffice/programmes/${p.adminId}` : '/backoffice/programmes'} variant="secondary">Open</Button>
            <Button href={`/backoffice/newsletters/new?template=announcement&programme=${encodeURIComponent(p.slug)}`} variant="secondary" icon="campaign">Announce it</Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-bo-body text-bo-ink-muted">No programmes coming up.</p>
          <Button href="/backoffice/programmes/new" variant="secondary" icon="calendar_add_on" className="self-start">New programme</Button>
        </div>
      )}
    </Card>
  );
}

function Handover({ done, total }: { done: number; total: number }) {
  return (
    <Card title="Handing over?" titleId="handover-title" className="min-[64rem]:col-span-4">
      <div className="flex flex-col gap-4">
        <p className="flex items-baseline gap-2">
          <span className="text-bo-number-lg text-bo-ink tabular-nums">{done} of {total}</span>
          <span className="text-bo-small text-bo-ink-muted">steps done</span>
        </p>
        <StripeBar done={done} total={total} label="The checklist takes the back office and the lists to the next generation." />
        <Button href="/backoffice/settings/new-generation" variant="secondary" className="self-start">Open checklist</Button>
      </div>
    </Card>
  );
}

const row = 'flex min-h-11 items-center justify-between gap-3 py-2';

function AreaCards({ a }: { a: Areas }) {
  return (
    <>
      <Card title="Content" titleId="area-content" className="flex flex-col min-[64rem]:col-span-4">
        {a.latest.length ? (
          <ul className="divide-y divide-bo-line">
            {a.latest.map((x) => (
              <li key={x.id}>
                <Link href={`/backoffice/${x.type === 'sermon' ? 'sermons' : 'programmes'}/${x.id}`} className={cn(row, 'rounded-bo-sm hover:text-bo-brand-strong')}>
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-bo-body-strong">{x.title}</span>
                    <span className="text-bo-small text-bo-ink-muted">{x.type === 'sermon' ? 'Sermon' : 'Programme'}{x.when ? ` · changed ${shortDate(x.when)}` : ''}</span>
                  </span>
                  <Icon name="chevron_right" size={20} className="text-bo-ink-muted" />
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="text-bo-body text-bo-ink-muted">Programmes and sermons you change show here.</p>}
        <div className="mt-auto flex flex-wrap gap-2 pt-4">
          <Button href="/backoffice/sermons/new" variant="secondary" icon="mic">Add sermon</Button>
          <Button href="/backoffice/programmes" variant="text">Open content</Button>
        </div>
      </Card>

      <Card title="Messages" titleId="area-messages" className="flex flex-col min-[64rem]:col-span-4">
        <dl className="divide-y divide-bo-line">
          <div className="flex flex-col gap-0.5 pb-3">
            <dt className="text-bo-small text-bo-ink-muted">Last sent</dt>
            {a.lastSent ? (
              <dd className="flex min-w-0 flex-col gap-0.5">
                <Link href={`/backoffice/newsletters/${a.lastSent.id}`} className="truncate text-bo-body-strong hover:text-bo-brand-strong">{a.lastSent.subject}</Link>
                <span className="text-bo-small text-bo-ink-muted tabular-nums">Sent to {a.lastSent.sent} · {openedLine(a.lastSent.views, a.lastSent.sent)}</span>
              </dd>
            ) : <dd className="text-bo-body text-bo-ink-muted">Nothing sent yet</dd>}
          </div>
          <div className={row}>
            <dt className="text-bo-body">Drafts</dt>
            <dd className="text-bo-body-strong tabular-nums">{a.drafts ?? '–'}</dd>
          </div>
          <div className={row}>
            <dt className="text-bo-body">Today’s quota</dt>
            <dd className="text-bo-body-strong tabular-nums">{a.left == null ? '–' : `${a.left} left today`}</dd>
          </div>
        </dl>
        <div className="mt-auto flex flex-wrap gap-2 pt-4">
          <Button href="/backoffice/newsletters/new" variant="secondary" icon="edit">New message</Button>
          <Button href="/backoffice/newsletters" variant="text">Open messages</Button>
        </div>
      </Card>

      <Card title="People" titleId="area-people" className="flex flex-col min-[64rem]:col-span-4">
        <dl className="divide-y divide-bo-line">
          <div className="flex items-baseline justify-between gap-3 pb-3">
            <dt className="text-bo-body">New subscribers this month</dt>
            <dd className="text-bo-number-lg tabular-nums">{a.subsThisMonth ?? '–'}</dd>
          </div>
          <div className={row}>
            <dt className="text-bo-body">Seats filled</dt>
            <dd className="text-right text-bo-body-strong tabular-nums">{a.seats.length ? a.seats.map((s) => `${s.label} ${s.filled}/${s.total}`).join(' · ') : '–'}</dd>
          </div>
          <div className={row}>
            <dt className="text-bo-body">Next birthday</dt>
            <dd className="text-right text-bo-body-strong">
              {a.birthday ? (
                <>
                  {a.birthday.name}{a.birthday.others ? ` and ${plural(a.birthday.others, 'other')}` : ''}
                  <span className="block text-bo-small font-normal text-bo-ink-muted">{a.birthday.date.day} {MONTHS_SHORT[a.birthday.date.month - 1]} · {inDaysLabel(a.birthday.inDays)}</span>
                </>
              ) : '–'}
            </dd>
          </div>
        </dl>
        <div className="mt-auto flex flex-wrap gap-2 pt-4">
          <Button href="/backoffice/subscribers" variant="secondary">Open people</Button>
          <Button href="/backoffice/birthdays" variant="text">Birthdays</Button>
        </div>
      </Card>
    </>
  );
}

function OpportunitiesStrip({ a }: { a: Areas }) {
  return (
    <Card title="Opportunities closing next" titleId="area-opps" className="min-[64rem]:col-span-12"
      actions={<Button href="/backoffice/scholarships?tab=review" variant="secondary">Review suggestions ({a.suggestions})</Button>}>
      {a.deadlines.length ? (
        <ul className="grid gap-3 min-[48rem]:grid-cols-3">
          {a.deadlines.map((o) => (
            <li key={o.id}>
              <Link href="/backoffice/scholarships?tab=live" className="flex h-full flex-col gap-1 rounded-bo-lg bg-bo-surface-muted p-4 hover:bg-bo-brand-tint">
                <span className="text-bo-caption text-bo-ink-muted">Closes {shortDate(`${o.deadline.slice(0, 10)}T12:00:00Z`)}</span>
                <span className="break-words text-bo-body-strong">{o.title}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="text-bo-body text-bo-ink-muted">No deadlines coming up.</p>}
    </Card>
  );
}
