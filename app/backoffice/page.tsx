import Link from 'next/link';
import { Icon } from '@/components/ui/Icon';
import { formatRange } from '@/lib/format';
import { waited, type Need } from '@/lib/home/needs';
import { progressLine } from '@/lib/handover/steps';
import { cn } from '@/lib/cn';
import { requireExecutive } from './guard';
import { loadHome } from './home-data';
import { LiveCard } from './LiveCard';
import { AdminButton } from './ui';

export const dynamic = 'force-dynamic';

const QUICK = [
  { label: 'New message', href: '/backoffice/newsletters/new', icon: 'edit' },
  { label: 'Add sermon', href: '/backoffice/sermons/new', icon: 'mic' },
  { label: 'New programme', href: '/backoffice/programmes/new', icon: 'calendar_add_on' },
  { label: 'Add opportunity', href: '/backoffice/scholarships?tab=add', icon: 'school' },
];

const DAY = 86_400_000;

/** "Good morning, Kayode": the first word of the Google name. */
function greeting(name: string | null, now: Date) {
  const hour = Number(new Intl.DateTimeFormat('en-NG', { timeZone: 'Africa/Lagos', hour: 'numeric', hour12: false }).format(now));
  const part = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
  const first = name?.trim().split(/\s+/)[0];
  return `Good ${part}${first ? `, ${first}` : ''}`;
}

/** Home: what needs you today, the live switch, and the next programme. */
export default async function Home() {
  const admin = await requireExecutive();
  const now = new Date();
  const h = await loadHome(admin.sb, now);
  const days = h.next ? Math.max(0, Math.ceil((Date.parse(h.next.start) - now.getTime()) / DAY)) : null;
  const summary = [
    h.needs.length ? `${h.needs.length} thing${h.needs.length === 1 ? '' : 's'} need${h.needs.length === 1 ? 's' : ''} you` : 'Nothing needs you',
    h.next && days != null ? (days === 0 ? `${h.next.title} is today` : `${days} day${days === 1 ? '' : 's'} to ${h.next.title}`) : '',
  ].filter(Boolean).join(' · ');

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-headline-sm font-semibold text-balance">{greeting(admin.name, now)}</h1>
        <p className="text-body-lg text-on-surface-variant">{summary}.</p>
      </div>

      <nav aria-label="Quick actions" className="grid grid-cols-2 gap-2 medium:flex medium:flex-wrap">
        {QUICK.map((q) => (
          <Link key={q.href} href={q.href} className="state-layer inline-flex min-h-12 items-center gap-2 rounded-full border border-outline-variant bg-surface px-4 text-label-lg font-semibold">
            <Icon name={q.icon} size={20} className="shrink-0" /> {q.label}
          </Link>
        ))}
      </nav>

      <div className="grid gap-6 expanded:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-6">
          <LiveCard current={h.live} canSave={h.canSaveLive} />

          <ul className="grid grid-cols-2 gap-3 large:grid-cols-4">
            {h.tiles.map((t) => (
              <li key={t.label}>
                <Link href={t.href} className="flex h-full flex-col gap-1 rounded-2xl border border-outline-variant bg-surface p-4 transition-colors hover:bg-surface-container">
                  <span className="text-label-lg font-semibold text-on-surface-variant">{t.label}</span>
                  <span className="font-display text-display-sm leading-none tabular-nums">{t.value ?? '–'}</span>
                  {t.line && <span className="text-body-sm text-on-surface-variant">{t.line}</span>}
                </Link>
              </li>
            ))}
          </ul>

          <section aria-labelledby="needs-title" className="flex flex-col gap-3">
            <h2 id="needs-title" className="text-title-lg font-semibold">Needs you</h2>
            {h.needs.length === 0 ? (
              <p className="rounded-2xl border border-outline-variant bg-surface p-6 text-body-lg text-on-surface-variant">Nothing needs you. Thank you.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-outline-variant rounded-2xl border border-outline-variant bg-surface">
                {h.needs.map((n) => <NeedRow key={n.key} n={n} now={now} />)}
              </ul>
            )}
          </section>
        </div>

        <aside className="flex flex-col gap-4">
          <section aria-labelledby="next-title" className="flex flex-col gap-2 rounded-2xl border border-outline-variant bg-surface p-5">
            <h2 id="next-title" className="text-label-lg font-semibold text-on-surface-variant">Next programme</h2>
            {h.next ? (
              <>
                <p className="text-title-md font-semibold text-balance">{h.next.title}</p>
                <p className="text-body-md text-on-surface-variant">{formatRange(h.next.start, h.next.end)}{h.next.venue ? ` · ${h.next.venue}` : ''}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <AdminButton href={h.next.adminId ? `/backoffice/programmes/${h.next.adminId}` : '/backoffice/programmes'} variant="outlined" className="h-12">Open</AdminButton>
                  <AdminButton href={`/backoffice/newsletters/new?template=announcement&programme=${encodeURIComponent(h.next.slug)}`} icon="campaign" className="h-12">Announce it</AdminButton>
                </div>
              </>
            ) : <p className="text-body-md text-on-surface-variant">No programmes coming up. Add the next one in Content.</p>}
          </section>

          <section aria-labelledby="handover-title" className="flex flex-col gap-2 rounded-2xl border border-outline-variant bg-surface p-5">
            <h2 id="handover-title" className="text-title-sm font-semibold">Handing over?</h2>
            <p className="text-body-md text-on-surface-variant">{h.handover.done ? `${progressLine(h.handover.done, h.handover.total)}. ` : ''}Eight steps take the back office and the lists to the next generation.</p>
            <Link href="/backoffice/settings/new-generation" className="inline-flex min-h-12 items-center gap-1 self-start text-label-lg font-semibold text-primary">Open the checklist <Icon name="arrow_forward" size={20} /></Link>
          </section>
        </aside>
      </div>
    </div>
  );
}

const CHIP_TONE: Partial<Record<Need['kind'], string>> = {
  prayer: 'bg-primary-container text-on-primary-container',
  counselling: 'bg-primary-container text-on-primary-container',
  closing: 'bg-tertiary-container text-on-tertiary-container',
  handover: 'bg-tertiary-container text-on-tertiary-container',
};

function NeedRow({ n, now }: { n: Need; now: Date }) {
  const meta = n.note ?? (n.since ? `Waiting ${waited(n.since, now).toLowerCase()}` : '');
  return (
    <li className="flex flex-col gap-2 p-4 min-[40rem]:flex-row min-[40rem]:items-center min-[40rem]:gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className={cn('rounded-full px-2.5 py-0.5 text-label-md font-semibold', CHIP_TONE[n.kind] ?? 'bg-surface-container-high text-on-surface-variant')}>{n.chip}</span>
          {meta && <span className="text-body-sm text-on-surface-variant">{meta}</span>}
        </span>
        <span className="font-semibold break-words">{n.title}</span>
      </div>
      <AdminButton href={n.action.href} variant="outlined" className="h-12 self-start min-[40rem]:self-center">{n.action.label}</AdminButton>
    </li>
  );
}
