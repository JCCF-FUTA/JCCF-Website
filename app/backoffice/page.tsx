import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getStaff } from '@/lib/supabase/server';
import { getFellowships, getUpcomingProgrammes } from '@/lib/data';
import { formatRange, naira } from '@/lib/format';
import { integrations } from '@/lib/integrations';
import { Icon } from '@/components/ui/Icon';
import { can, getAdmin, PREVIEW } from './guard';
import { AdminButton, Panel, StatusPill } from './ui';

export const dynamic = 'force-dynamic';

type Count = { count: number | null; error: unknown };
const n = (r: Count | null | undefined) => (r && !r.error ? r.count ?? 0 : null);

export default async function Overview() {
  const admin = await getAdmin();
  if (!admin) {
    if (!integrations.supabaseAuth && !PREVIEW) return <p className="text-body-lg">Supabase is not configured yet. See the README.</p>;
    const staff = await getStaff();
    if (!staff) redirect('/backoffice/login');
    return <p className="max-w-prose text-body-lg">You are signed in as {staff.user.email}, but this account has no site role yet. Ask a site owner to add you.</p>;
  }
  const { sb, role } = admin;
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
  const thirtyDays = new Date(Date.now() - 30 * 86_400_000).toISOString();

  const [fellowships, upcoming, subs, newSubs, messages, prayer, payments, unsynced] = await Promise.all([
    getFellowships(),
    getUpcomingProgrammes(),
    sb && can(role, 'subscribers') ? sb.from('newsletter_subscribers').select('id', { count: 'exact', head: true }) : null,
    sb && can(role, 'subscribers') ? sb.from('newsletter_subscribers').select('id', { count: 'exact', head: true }).gte('created_at', thirtyDays) : null,
    sb && can(role, 'messages') ? sb.from('contact_messages').select('id', { count: 'exact', head: true }).eq('handled', false) : null,
    sb && can(role, 'prayer') ? sb.from('prayer_requests').select('id', { count: 'exact', head: true }).eq('prayed_for', false) : null,
    sb && can(role, 'payments') ? sb.from('payments').select('amount_kobo').gte('paid_at', monthStart) : null,
    sb && can(role, 'newsletters') ? sb.from('newsletter_subscribers').select('id', { count: 'exact', head: true }).is('brevo_synced_at', null) : null,
  ]);
  const monthTotal = payments && !payments.error ? payments.data.reduce((s, p) => s + p.amount_kobo, 0) : null;

  const withSchedule = fellowships.filter((f) => f.meetings.length > 0 && !f.placeholder).length;
  const noContact = fellowships.filter((f) => !f.phone && !f.email && !f.whatsapp);
  const noLogo = fellowships.filter((f) => !f.logo?.url);
  const noPhoto = fellowships.filter((f) => !f.photos?.length);

  const stats = [
    can(role, 'subscribers') && { label: 'Newsletter subscribers', value: n(subs), note: n(newSubs) != null ? `${n(newSubs)} joined in the last 30 days` : undefined, href: '/backoffice/subscribers' },
    can(role, 'messages') && { label: 'Messages to answer', value: n(messages), href: '/backoffice/messages' },
    can(role, 'prayer') && { label: 'Prayer requests waiting', value: n(prayer), href: '/backoffice/prayer' },
    can(role, 'payments') && { label: 'Given this month', value: monthTotal == null ? null : naira(monthTotal / 100), href: '/backoffice/payments' },
  ].filter(Boolean) as { label: string; value: number | string | null; note?: string; href: string }[];

  const services = [
    { name: 'Supabase', what: 'Forms, subscribers, staff login', on: integrations.supabaseAuth },
    { name: 'Sanity', what: 'Programmes, news, leaders, fellowships', on: integrations.sanity },
    { name: 'Sanity write token', what: 'Editing fellowships here', on: integrations.sanityWrite },
    { name: 'Resend', what: 'Staff alerts, “you’re subscribed” email', on: integrations.resend },
    { name: 'Brevo', what: 'Newsletter list and sending', on: integrations.brevo },
    { name: 'Paystack', what: 'Online giving', on: integrations.paystack },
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
        {can(role, 'fellowships') && (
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
                {can(role, 'content') && <AdminButton href="/studio/structure/programme" variant="text" icon="edit">Edit programmes</AdminButton>}
              </div>
            </div>
          ) : <p className="text-body-md text-on-surface-variant">No upcoming programmes. Add one in Pages &amp; content.</p>}
        </Panel>

        {can(role, 'newsletters') && (
          <Panel title="Newsletter" action={<AdminButton href="https://app.brevo.com/" icon="open_in_new" variant="outlined" external>Brevo</AdminButton>}>
            <p className="text-body-md">Newsletters are written and sent in Brevo. Sign-ups from the website join its list automatically.</p>
            {!!n(unsynced) && <p className="mt-2 text-body-md text-on-tertiary-container">{n(unsynced)} sign-up{n(unsynced) === 1 ? '' : 's'} waiting to reach Brevo. <a href="/backoffice/newsletters" className="font-semibold underline">Send them</a></p>}
            {!integrations.brevo && <p className="mt-3 text-body-sm text-on-surface-variant">Brevo isn’t connected yet (see Services).</p>}
          </Panel>
        )}

        <Panel title="Services" className={can(role, 'newsletters') ? 'expanded:col-span-2' : 'expanded:col-span-3'}>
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
