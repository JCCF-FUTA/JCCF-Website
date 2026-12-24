import Link from 'next/link';
import { Icon } from '@/components/ui/Icon';
import { joinDatesChanged } from '@/lib/admin-content/join-dates';
import { JOIN_DATES_STALE_DAYS } from '@/lib/home/needs';
import { integrations } from '@/lib/integrations';
import { requireExecutive } from '../guard';
import { Notice, PageTitle } from '../ui';

export const dynamic = 'force-dynamic';

type Place = { title: string; where: string; icon: string; href: string };

const day = (iso: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));

/** The everyday settings, for every executive. Blog and Fellowships are under Content now. */
const PLACES: Place[] = [
  { title: 'New generation', where: 'Hand over to the next generation: eight steps, each recorded with who did it', icon: 'groups_3', href: '/backoffice/settings/new-generation' },
  { title: 'Website', where: 'Stream times, the Home page’s featured programme, numbers and pinned sermon, contact details and social links', icon: 'web', href: '/backoffice/settings/site' },
  { title: 'Give', where: 'The bank account on the Give page and the Home page', icon: 'volunteer_activism', href: '/backoffice/settings/give' },
  { title: 'Join guide', where: 'The Join JCCF page: who can apply, the steps, questions and this semester’s dates', icon: 'handshake', href: '/backoffice/settings/join' },
  { title: 'History', where: 'Every publish, delete and checklist step, with Undo', icon: 'history', href: '/backoffice/settings/history' },
  { title: 'Emails', where: 'Edit the Boxing Day automatic greeting and restore saved versions', icon: 'mail', href: '/backoffice/settings/emails' },
  { title: 'Birthdays', where: 'Private dates and email addresses for advisers and patrons', icon: 'cake', href: '/backoffice/birthdays' },
];

/** Settings → Advanced: rarely changed, admins only. */
const ADVANCED: Place[] = [
  { title: 'Programme types', where: 'Which sermon slots each kind of programme gets', icon: 'calendar_month', href: '/backoffice/settings/programme-types' },
  { title: 'Units', where: 'The units students can join, on the About page', icon: 'diversity_3', href: '/backoffice/settings/units' },
  { title: 'Advisers & patrons', where: 'The Leadership page’s advisers and patrons (the Executive comes from People → Lists)', icon: 'person', href: '/backoffice/leaders' },
];

function Cards({ places, notes = {} }: { places: Place[]; notes?: Record<string, React.ReactNode> }) {
  return (
    <ul className="grid gap-3 medium:grid-cols-2 expanded:grid-cols-3">
      {places.map((p) => (
        <li key={p.href}>
          <Link href={p.href} className="flex h-full min-h-12 items-start gap-3 rounded-bo-xl border border-bo-line bg-bo-surface p-5 transition-colors hover:bg-bo-surface-muted">
            <Icon name={p.icon} size={24} className="mt-0.5 shrink-0 text-bo-ink-muted" />
            <span className="flex flex-col gap-0.5">
              <span className="font-semibold">{p.title}</span>
              <span className="text-bo-body text-bo-ink-muted">{p.where}</span>
              {notes[p.href]}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { sb, isAdmin } = await requireExecutive();
  const sp = await searchParams;
  const changed = await joinDatesChanged(sb).catch(() => undefined);
  const stale = changed !== undefined && (!changed || Date.now() - Date.parse(changed) > JOIN_DATES_STALE_DAYS * 86_400_000);
  const joinNote = changed === undefined ? null : (
    <span className={stale ? 'text-bo-small font-semibold text-bo-warning' : 'text-bo-small text-bo-ink-muted'}>
      {changed ? `Semester dates last changed ${day(changed)}` : 'Semester dates not filled in yet'}{stale ? ' · check this semester’s dates' : ''}
    </span>
  );

  return (
    <div className="flex flex-col gap-6">
      <PageTitle title="Settings" intro="Website settings save as a draft first: preview it, then publish. Every publish can be undone from History. The live banner is on Home." />
      {sp.error && <Notice tone="warn" title="That didn’t work">{sp.error}</Notice>}
      {!integrations.sanity && (
        <Notice tone="warn" title="Sanity isn’t connected yet">
          The site is showing its built-in content (lib/content/seed.ts and content/fellowships.csv). Once Sanity is set up (see the README), everything here can be edited.
        </Notice>
      )}

      <Cards places={PLACES} notes={joinNote ? { '/backoffice/settings/join': joinNote } : {}} />

      {isAdmin && (
        <>
          <details className="group rounded-bo-xl border border-bo-line bg-bo-surface">
            <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-5 text-bo-body-strong font-semibold">
              <Icon name="tune" size={20} className="text-bo-ink-muted" /> Advanced
              <span className="text-bo-body font-normal text-bo-ink-muted">Programme types, units, advisers & patrons</span>
              <Icon name="keyboard_arrow_down" size={20} className="ml-auto transition-transform group-open:rotate-180" />
            </summary>
            <div className="px-5 pb-5"><Cards places={ADVANCED} /></div>
          </details>
          <details className="group rounded-bo-xl border border-bo-line bg-bo-surface">
            <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-5 text-bo-body-strong font-semibold">
              <Icon name="dns" size={20} className="text-bo-ink-muted" /> System
              <span className="text-bo-body font-normal text-bo-ink-muted">Services, keys and sending setup</span>
              <Icon name="keyboard_arrow_down" size={20} className="ml-auto transition-transform group-open:rotate-180" />
            </summary>
            <div className="flex flex-col gap-3 px-5 pb-5">
              <p className="text-bo-body text-bo-ink-muted">Which services are connected, what each key does, and how sending is set up. Admins only.</p>
              <Link href="/backoffice/settings/system" className="inline-flex h-12 items-center gap-1 self-start text-bo-nav font-semibold text-bo-brand-strong">Open System <Icon name="arrow_forward" size={20} /></Link>
            </div>
          </details>
        </>
      )}
    </div>
  );
}
