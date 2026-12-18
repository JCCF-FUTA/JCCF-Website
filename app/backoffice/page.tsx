import Link from 'next/link';
import { getFellowships, getUpcomingProgrammes } from '@/lib/data';
import { formatRange } from '@/lib/format';
import { integrations } from '@/lib/integrations';
import { Icon } from '@/components/ui/Icon';
import { requireExecutive } from './guard';
import { unreadCount } from './messages/data';
import { AdminButton, Panel, StatusPill } from './ui';
import { dayOf, listProgrammes, sermonsToAdd } from './programmes/data';
import { getProgrammeTypes } from '@/lib/programmes/types-data';
import { formatLongDate } from '@/lib/format';

export const dynamic = 'force-dynamic';

type Count = { count: number | null; error: unknown };
const n = (r: Count | null | undefined) => (r && !r.error ? r.count ?? 0 : null);

export default async function Overview() {
  const { sb } = await requireExecutive();
  const thirtyDays = new Date(Date.now() - 30 * 86_400_000).toISOString();

  const [fellowships, upcoming, subs, newSubs, messages, prayer, testimonies, programmes, types] = await Promise.all([
    getFellowships(),
    getUpcomingProgrammes(),
    sb ? sb.from('newsletter_subscribers').select('id', { count: 'exact', head: true }).eq('status', 'active').eq('on_newsletter', true) : null,
    sb ? sb.from('newsletter_subscribers').select('id', { count: 'exact', head: true }).eq('status', 'active').eq('on_newsletter', true).gte('created_at', thirtyDays) : null,
    sb ? unreadCount(sb).then((count): Count => ({ count, error: count === null })) : null,
    sb ? sb.from('prayer_requests').select('id', { count: 'exact', head: true }).eq('prayed_for', false) : null,
    sb ? sb.from('testimonies').select('id', { count: 'exact', head: true }).eq('status', 'pending').is('deleted_at', null) : null,
    listProgrammes().catch(() => null),
    getProgrammeTypes(),
  ]);
  const toAdd = programmes ? sermonsToAdd(programmes, types, dayOf(new Date().toISOString())) : [];

  const withSchedule = fellowships.filter((f) => f.meetings.length > 0 && !f.placeholder).length;
  const noContact = fellowships.filter((f) => !f.phone && !f.email && !f.whatsapp);
  const noLogo = fellowships.filter((f) => !f.logo?.url);
  const noPhoto = fellowships.filter((f) => !f.photos?.length);

  const stats = [
    { label: 'Newsletter subscribers', value: n(subs), note: n(newSubs) != null ? `${n(newSubs)} joined in the last 30 days` : undefined, href: '/backoffice/subscribers' },
    { label: 'Unread messages', value: n(messages), href: '/backoffice/messages' },
    { label: 'Prayer requests waiting', value: n(prayer), href: '/backoffice/prayer' },
    { label: 'Testimonies to review', value: n(testimonies), href: '/backoffice/testimonies' },
  ].filter(Boolean) as { label: string; value: number | string | null; note?: string; href: string }[];

  const services = [
    { name: 'Supabase', what: 'Forms, subscribers, backoffice sign-in', on: integrations.supabaseAuth },
    { name: 'Sanity', what: 'Programmes, news, leaders, fellowships', on: integrations.sanity },
    { name: 'Sanity write token', what: 'Editing fellowships here', on: integrations.sanityWrite },
    { name: 'Resend', what: 'New-message alerts, “you’re subscribed” email', on: integrations.resend },
    { name: 'Brevo', what: 'Delivers newsletters', on: integrations.brevo },
    { name: 'Turnstile', what: 'Spam check on forms', on: integrations.turnstile },
  ];

  const next = upcoming[0];
  const greeting = new Intl.DateTimeFormat('en-NG', { timeZone: 'Africa/Lagos', hour: 'numeric', hour12: false }).format(new Date());
  const hour = Number(greeting);

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-headline-sm font-semibold">Good {hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}</h1>
        <p className="text-body-lg text-on-surface-variant">What needs attention on the JCCF FUTA website today.</p>
      </div>

      {stats.length > 0 && (
        <ul className="grid gap-4 medium:grid-cols-2 expanded:grid-cols-4">
          {stats.map((s) => (
            <li key={s.label}>
              <Link href={s.href} className="flex h-full flex-col gap-1 rounded-2xl border border-outline-variant bg-surface p-5 transition-colors hover:bg-surface-container">
                <span className="text-body-md text-on-surface-variant">{s.label}</span>
                <span className="font-display text-display-sm leading-none tabular-nums">{s.value ?? '—'}</span>
                {s.note && <span className="text-body-sm text-on-surface-variant">{s.note}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}

      <div className="grid gap-6 expanded:grid-cols-3">
        {(
          <Panel title="Fellowship directory" className="expanded:col-span-2"
            action={<AdminButton href="/backoffice/fellowships/new" icon="add" variant="outlined">Add fellowship</AdminButton>}>
            <div className="mb-5 flex items-end gap-3">
              <span className="font-display text-display-sm leading-none tabular-nums">{withSchedule}/{fellowships.length}</span>
              <span className="pb-1 text-body-md text-on-surface-variant">fellowships have confirmed meeting times</span>
            </div>
            <div className="mb-5 h-2 overflow-hidden rounded-full bg-surface-container-high" aria-hidden="true">
              <div className="h-full rounded-full bg-primary" style={{ width: `${fellowships.length ? (withSchedule / fellowships.length) * 100 : 0}%` }} />
            </div>
            <ul className="grid gap-3 text-body-md medium:grid-cols-3">
              {[
                { label: 'No contact details', list: noContact },
                { label: 'No logo', list: noLogo },
                { label: 'No photos', list: noPhoto },
              ].map((g) => (
                <li key={g.label} className="rounded-xl bg-surface-container-low p-3">
                  <p className="font-semibold">{g.list.length} · {g.label}</p>
                  <p className="mt-1 line-clamp-2 text-body-sm text-on-surface-variant">{g.list.map((f) => f.shortName ?? f.name).join(', ') || 'None'}</p>
                </li>
              ))}
            </ul>
            <Link href="/backoffice/fellowships" className="mt-4 inline-flex h-10 items-center gap-1 text-label-lg font-semibold text-primary">Manage fellowships <Icon name="arrow_forward" size={20} /></Link>
          </Panel>
        )}

        <Panel title="Next programme">
          {next ? (
            <div className="flex flex-col gap-2">
              <p className="text-title-md font-semibold">{next.title}</p>
              <p className="text-body-md text-on-surface-variant">{formatRange(next.start, next.end)}{next.venue ? ` · ${next.venue}` : ''}</p>
              <p className="text-body-md text-on-surface-variant">{upcoming.length - 1} more coming up.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <AdminButton href={`/programmes/${next.slug}`} variant="outlined" icon="visibility" external>View</AdminButton>
                <AdminButton href="/backoffice/programmes" variant="text" icon="edit">Edit programmes</AdminButton>
              </div>
            </div>
          ) : <p className="text-body-md text-on-surface-variant">No upcoming programmes. Add one in Programmes &amp; Sermons.</p>}
        </Panel>

        {programmes && (
          <Panel title="Sermons to add" className="expanded:col-span-2"
            action={<AdminButton href="/backoffice/programmes/import" icon="upload" variant="outlined">Import a file</AdminButton>}>
            {toAdd.length === 0 ? (
              <p className="text-body-md text-on-surface-variant">Every past sermon slot has its sermon. Nothing to add.</p>
            ) : (
              <>
                <p className="mb-3 text-body-md text-on-surface-variant">{toAdd.length} {toAdd.length === 1 ? 'sermon has' : 'sermons have'} been preached but not added yet.</p>
                <ul className="flex flex-col divide-y divide-outline-variant">
                  {toAdd.slice(0, 6).map((x) => (
                    <li key={`${x.programmeId}-${x.slotKey}`}>
                      <Link href={`/backoffice/programmes/${x.programmeId}#slot-${x.slotKey}`} className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-0.5 py-2.5 hover:text-primary">
                        <span><span className="font-semibold">{x.programme}</span> · {x.label}</span>
                        <span className="text-body-sm text-on-surface-variant">{formatLongDate(`${x.date}T12:00:00+01:00`)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
                {toAdd.length > 6 && <Link href="/backoffice/programmes" className="mt-3 inline-flex h-10 items-center gap-1 text-label-lg font-semibold text-primary">See all {toAdd.length} <Icon name="arrow_forward" size={20} /></Link>}
              </>
            )}
          </Panel>
        )}

        {(
          <Panel title="Newsletter" action={<AdminButton href="/backoffice/newsletters" icon="edit" variant="outlined">Write one</AdminButton>}>
            <p className="text-body-md">Newsletters are written, tested and sent from this backoffice. Brevo delivers them in the background.</p>
            {!integrations.brevo && <p className="mt-3 text-body-sm text-on-surface-variant">Brevo isn’t connected yet (see Services).</p>}
          </Panel>
        )}

        <Panel title="Services" className="expanded:col-span-2">
          <ul className="grid gap-x-6 gap-y-3 medium:grid-cols-2">
            {services.map((s) => (
              <li key={s.name} className="flex items-center justify-between gap-3 border-b border-outline-variant pb-3">
                <span><span className="font-semibold">{s.name}</span><span className="block text-body-sm text-on-surface-variant">{s.what}</span></span>
                <StatusPill tone={s.on ? 'ok' : 'off'}>{s.on ? 'Connected' : 'Not set up'}</StatusPill>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-body-sm text-on-surface-variant">Keys go in Vercel → Settings → Environment variables. The README explains each one.</p>
        </Panel>
      </div>
    </div>
  );
}
