import Link from 'next/link';
import { lagosDayOf } from '@/lib/automations/dates';
import { sendingAllowance } from '@/lib/newsletter/allowance';
import { RESEND_DAILY, RESEND_MONTHLY } from '@/lib/notify';
import { requireExecutive } from '../guard';
import { Budget } from '../newsletters/Budget';
import { forecast, SendingRoom } from '../automations/SendingRoom';
import { Empty, Notice, PageTitle, Panel } from '../ui';
import { AutoNav } from '../automations/AutoNav';

export const dynamic = 'force-dynamic';

const day10 = (v: string) => String(v).slice(0, 10);
const plural = (v: number, one: string, many = `${one}s`) => `${v} ${v === 1 ? one : many}`;

/**
 * Messages → Sending room: one place for everything that shares the daily email limit. Automatic emails
 * planned for the next 14 days, newsletters still going out, and the alert emails' own allowance (Resend).
 */
export default async function SendingRoomPage() {
  const { sb } = await requireExecutive();
  const today = lagosDayOf();
  const [allowance, ahead, resendRes, logRes, sendingRes] = sb ? await Promise.all([
    sendingAllowance(sb),
    forecast(sb).catch((e: Error) => { console.error('[sending] forecast:', e.message); return null; }),
    sb.from('resend_usage').select('day, sent, day_full, month_full').gte('day', `${new Date().toISOString().slice(0, 7)}-01`),
    sb.from('notification_log').select('provider, created_at').eq('provider', 'brevo').gte('created_at', new Date(Date.now() - 86_400_000).toISOString()).limit(500),
    sb.from('campaigns').select('id, subject, status, total_recipients, sent_started_at').in('status', ['scheduled', 'sending']).neq('template', 'automatic').order('created_at').limit(20),
  ]) : [null, null, null, null, null];

  const limit = allowance?.limit ?? 300;
  const resendRows = (resendRes?.data ?? []) as { day: string; sent: number; day_full: boolean; month_full: boolean }[];
  const resendToday = resendRows.find((r) => day10(r.day) === new Date().toISOString().slice(0, 10));
  const resendMonth = resendRows.reduce((t, r) => t + r.sent, 0);
  const resendFull = !!resendToday?.day_full || (resendToday?.sent ?? 0) >= RESEND_DAILY() || resendRows.some((r) => r.month_full) || resendMonth >= RESEND_MONTHLY();
  const backupToday = ((logRes?.data ?? []) as { created_at: string }[]).filter((l) => lagosDayOf(l.created_at) === today).length;
  const going = (sendingRes?.data ?? []) as { id: string; subject: string | null; status: string; total_recipients: number | null }[];

  return (
    <div className="flex flex-col gap-6">
      <AutoNav current="sending" />
      <PageTitle
        title="Sending room"
        intro="Newsletters, automatic emails, announcements and tests all share one daily limit. This shows what’s planned against it, so a big newsletter and a busy day of reminders don’t collide."
        actions={<Budget sb={sb} />}
      />
      {!sb && <Notice tone="warn" title="Supabase isn’t connected">The plan and the counts need the database.</Notice>}

      <Panel title="Newsletters going out">
        {going.length === 0 ? <Empty>No newsletter is waiting to go out.</Empty> : (
          <ul className="flex flex-col divide-y divide-outline-variant">
            {going.map((c) => (
              <li key={c.id}>
                <Link href={`/backoffice/newsletters/${c.id}`} className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 py-2.5 hover:text-primary">
                  <span className="font-semibold">{c.subject || 'Untitled newsletter'}</span>
                  <span className="text-body-sm text-on-surface-variant">{c.status === 'scheduled' ? 'Scheduled' : 'Sending'}{c.total_recipients ? ` · ${plural(c.total_recipients, 'person', 'people')}` : ''}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-body-sm text-on-surface-variant">A newsletter uses whatever room is left each day after the automatic emails, and carries on the next day if it doesn’t fit.</p>
      </Panel>

      <Panel title="Automatic emails, next 14 days">
        <SendingRoom f={ahead} limitText={`${limit}${allowance?.brevoLeft != null && allowance.limit < allowance.cap ? `, which is what Brevo has left (lower than NEWSLETTER_DAILY_CAP, ${allowance.cap})` : `, the lower of NEWSLETTER_DAILY_CAP (${allowance?.cap ?? 300}) and what Brevo reports left`}`} />
      </Panel>

      <Panel title="Alerts and replies (Resend)">
        <p className="mb-4 text-body-md text-on-surface-variant">New-message alerts, “you’re subscribed” notes and the executives’ birthday list go by Resend, which has its own limit. When it’s full, Brevo sends them instead.</p>
        <dl className="grid gap-4 medium:grid-cols-3">
          <div><dt className="text-label-md font-semibold text-on-surface-variant">Today</dt><dd className="text-title-md font-semibold tabular-nums">{resendToday?.sent ?? 0} of {RESEND_DAILY()}</dd></div>
          <div><dt className="text-label-md font-semibold text-on-surface-variant">This month</dt><dd className="text-title-md font-semibold tabular-nums">{resendMonth} of {RESEND_MONTHLY().toLocaleString('en-GB')}</dd></div>
          <div><dt className="text-label-md font-semibold text-on-surface-variant">Brevo backup</dt><dd className="text-title-md font-semibold">{resendFull ? 'In use: Resend’s limit is reached' : backupToday ? `Used ${plural(backupToday, 'time')} today` : 'Not needed today'}</dd></div>
        </dl>
      </Panel>
    </div>
  );
}
