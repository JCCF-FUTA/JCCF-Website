import Link from 'next/link';
import { KIND_LABEL, type Kind } from '@/lib/automations/config';
import { addDays, lagosDayOf, longDay } from '@/lib/automations/dates';
import { sendingAllowance } from '@/lib/newsletter/allowance';
import { RESEND_DAILY, RESEND_MONTHLY } from '@/lib/notify';
import { ConfirmButton } from '../ConfirmButton';
import { fieldClass } from '../form-kit';
import { requireExecutive } from '../guard';
import { Budget } from '../newsletters/Budget';
import { EMPTY_STATS, pct, STATS_COLUMNS, type Stats } from '../newsletters/status';
import { AdminButton, Empty, Notice, PageTitle, Panel, StatusPill } from '../ui';
import { forecast, type Forecast } from '@/lib/automations/forecast';
import { isStale, STALE_HOURS, type RunRow } from '@/lib/automations/runs';
import { editMessage, planNow, saveSwitches, saveTexts, sendTestNow, skipMessage, unskipMessage } from './actions';

type Msg = { id: number; kind: Kind; ref: string; offset_days: number; due_date: string; send_at: string; status: string; title: string | null; subject_override: string | null; body_override: string | null; audience_size: number | null; sent_count: number; dropped_count: number; test: boolean; error: string | null };
type SettingsRow = Record<string, boolean | string | null>;

const STATUS_WORDS: Record<string, { label: string; tone: 'ok' | 'off' | 'warn' | 'neutral' }> = {
  planned: { label: 'Planned', tone: 'neutral' }, ready: { label: 'Ready', tone: 'neutral' }, sent: { label: 'Sent', tone: 'ok' },
  skipped: { label: 'Skipped', tone: 'off' }, dropped: { label: 'Dropped', tone: 'warn' }, failed: { label: 'Failed', tone: 'warn' },
};
const SWITCHES: { key: string; label: string; hint: string }[] = [
  { key: 'reminders_on', label: 'Programme reminders', hint: '50, 40, 30, 21, 14, 7, 3 and 2 days before, and on the day, at 7 AM.' },
  { key: 'recaps_on', label: 'Recaps', hint: 'After a programme, once its recording or a sermon is up.' },
  { key: 'birthdays_on', label: 'Birthday emails', hint: 'At 7 AM to people on the contact lists with an email.' },
  { key: 'birthday_digest_on', label: 'Birthday list for the executives', hint: 'Today’s and tomorrow’s birthdays, with phone numbers.' },
  { key: 'new_month_on', label: 'New-month greeting', hint: 'On the 1st, with the month’s programmes. You’re reminded 3 days before.' },
  { key: 'new_year_on', label: 'New-year greeting', hint: 'On 1 January, instead of the new-month email.' },
  { key: 'holidays_on', label: 'Holiday greetings', hint: 'Good Friday, Easter, Ascension, Pentecost, 1 October and Christmas.' },
  { key: 'gs_weekly_on', label: 'Saturday email to General Secretaries', hint: 'At 3 PM: the next 3 weeks, announcements and your note.' },
  { key: 'scholarships_on', label: 'Monday scholarships email', hint: 'At 7 AM to everyone who asked: new this week, closing soon. None when there’s nothing.' },
];
const SAVED: Record<string, string> = { switches: 'Settings saved.', texts: 'Saved. The next emails use these words.', edited: 'Saved.', skipped: 'It won’t be sent.', unskipped: 'It’s back in the plan.' };

const shortDay = (d: string) => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${d.slice(0, 10)}T00:00:00Z`));
const timeOf = (iso: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso)).toUpperCase();
const day10 = (v: string) => String(v).slice(0, 10);

/** Automatic emails: switches, what's coming, what happened, and the day's sending room. */
export default async function AutomationsPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string; tested?: string; day?: string; planned?: string; added?: string }> }) {
  const { sb, preview } = await requireExecutive();
  const sp = await searchParams;
  const today = lagosDayOf();
  const in30 = addDays(today, 30);
  const from14 = addDays(today, -13);
  const from30 = addDays(today, -30);

  const [settingsRes, upcomingRes, historyRes, budgetRes, resendRes, logRes, campRes, runsRes] = sb ? await Promise.all([
    sb.from('automation_settings').select('*').eq('id', true).maybeSingle(),
    sb.from('scheduled_messages').select('*').in('status', ['planned', 'ready', 'skipped']).gte('due_date', today).lte('due_date', in30).order('due_date').order('send_at').order('priority').limit(300),
    sb.from('scheduled_messages').select('*').gte('due_date', from30).lte('due_date', today).in('status', ['sent', 'dropped', 'failed', 'skipped', 'planned']).order('due_date', { ascending: false }).order('priority').limit(200),
    sb.from('send_budget').select('day, sent').gte('day', from14).order('day'),
    sb.from('resend_usage').select('day, sent, day_full, month_full').gte('day', `${new Date().toISOString().slice(0, 7)}-01`),
    sb.from('notification_log').select('kind, provider, status, created_at').gte('created_at', new Date(Date.now() - 30 * 86_400_000).toISOString()).order('created_at', { ascending: false }).limit(1000),
    sb.from('campaigns').select('id, content').eq('template', 'automatic').gte('created_at', new Date(Date.now() - 31 * 86_400_000).toISOString()).limit(500),
    sb.from('dispatcher_runs').select('id, kind, started_at, finished_at, planned_count, sent_count, dropped_count, error, details').order('started_at', { ascending: false }).limit(20),
  ]) : [null, null, null, null, null, null, null, null];
  const runs = (runsRes?.data ?? []) as RunRow[];
  const lastDaily = runs.find((r) => r.kind === 'daily') ?? null;
  const lastRun = runs[0] ?? null;

  const settings = (settingsRes?.data ?? null) as SettingsRow | null;
  const upcoming = ((upcomingRes?.data ?? []) as Msg[]).filter((m) => m.kind !== 'custom' || m.status !== 'skipped');
  const history = ((historyRes?.data ?? []) as Msg[]).filter((m) => m.status !== 'planned' || m.error);
  const allowance = sb ? await sendingAllowance(sb) : null;

  // Brevo's numbers for each automatic email, through the campaigns it was sent as.
  const camps = (campRes?.data ?? []) as { id: string; content: { messages?: number[] } }[];
  const statsRes = sb && camps.length ? await sb.from('campaign_stats').select(STATS_COLUMNS).in('campaign_id', camps.map((c) => c.id)) : null;
  const statsBy = new Map(((statsRes?.data ?? []) as Stats[]).map((s) => [s.campaign_id, s]));
  const byMessage = new Map<number, Omit<Stats, 'campaign_id'>>();
  for (const c of camps) for (const id of c.content?.messages ?? []) {
    const s = statsBy.get(c.id);
    if (!s) continue;
    const t = byMessage.get(id) ?? { ...EMPTY_STATS };
    for (const k of Object.keys(EMPTY_STATS) as (keyof typeof EMPTY_STATS)[]) (t[k] as number) += (s[k] as number) ?? 0;
    byMessage.set(id, t);
  }

  // History: emails sent each day, the last 14 days. Sending room (below) looks ahead instead.
  const sentBy = new Map(((budgetRes?.data ?? []) as { day: string; sent: number }[]).map((r) => [day10(r.day), r.sent]));
  const days = Array.from({ length: 14 }, (_, i) => addDays(from14, i));
  const limit = allowance?.limit ?? 300;
  const max = Math.max(limit, ...days.map((d) => sentBy.get(d) ?? 0));
  const ahead: Forecast | null = sb && settings ? await forecast(sb).catch((e: Error) => { console.error('[automations] forecast:', e.message); return null; }) : null;

  const resendRows = (resendRes?.data ?? []) as { day: string; sent: number; day_full: boolean; month_full: boolean }[];
  const utcToday = new Date().toISOString().slice(0, 10);
  const resendToday = resendRows.find((r) => day10(r.day) === utcToday);
  const resendMonth = resendRows.reduce((n, r) => n + r.sent, 0);
  const logs = (logRes?.data ?? []) as { kind: string; provider: string | null; status: string; created_at: string }[];
  const backupToday = logs.filter((l) => l.provider === 'brevo' && lagosDayOf(l.created_at) === today).length;
  const resendFull = !!resendToday?.day_full || (resendToday?.sent ?? 0) >= RESEND_DAILY() || resendRows.some((r) => r.month_full) || resendMonth >= RESEND_MONTHLY();
  const logSummary = [...logs.reduce((m, l) => {
    const key = `${l.kind}|${l.provider ?? ''}|${l.status}`;
    const e = m.get(key) ?? { kind: l.kind, provider: l.provider, status: l.status, n: 0, last: l.created_at };
    e.n++;
    return m.set(key, e);
  }, new Map<string, { kind: string; provider: string | null; status: string; n: number; last: string }>()).values()];

  const on = (k: string) => settings?.[k] === true;
  return (
    <div className="flex flex-col gap-6">
      <PageTitle
        title="Automatic emails"
        intro="Reminders, recaps, birthdays, greetings and the Saturday email to General Secretaries. One daily job plans them between 6 and 7 AM and sends each at its time."
        actions={<><Budget sb={sb} /><form action={planNow}><AdminButton icon="refresh" variant="outlined" disabled={!sb || preview || !settings}>Plan now</AdminButton></form><form action={sendTestNow}><AdminButton icon="send" variant="outlined" disabled={!sb || preview}>Send me a test now</AdminButton></form></>}
      />
      {sb && <LastRun runs={runs} lastDaily={lastDaily} lastRun={lastRun} missing={runsRes?.error?.message ?? null} />}
      {!settings && sb && <Notice tone="warn" title="Not set up yet">{settingsRes?.error?.message ?? 'The settings row is missing.'} Run <code>supabase/migrations/0012_automations.sql</code> in the Supabase SQL editor.</Notice>}
      {sp.error && <Notice tone="warn" title="That didn’t work">{sp.error}</Notice>}
      {sp.saved && SAVED[sp.saved] && <Notice>{SAVED[sp.saved]}</Notice>}
      {sp.planned !== undefined && <Notice title="Planned">{sp.planned === '0' ? 'Nothing falls in the next 30 days.' : `${sp.planned} email${sp.planned === '1' ? '' : 's'} in the next 30 days${sp.added && sp.added !== '0' ? ` (${sp.added} new)` : ''}.`} Nothing was sent.</Notice>}
      {sp.tested !== undefined && <Notice title={sp.tested === '0' ? 'Nothing to test' : 'Test sent'}>{sp.tested === '0' ? 'Nothing is planned in the next 30 days.' : `${sp.tested} test email${sp.tested === '1' ? '' : 's'} sent to you, as they would go on ${longDay(sp.day ?? today)}. Nothing was recorded and nobody else got them.`}</Notice>}
      {on('test_mode') && <Notice tone="warn" title="Test mode is on">Every automatic email goes only to the executives, marked [TEST], with a line saying how many people would have got it. Turn it off below when you’re happy with them.</Notice>}
      {on('paused_all') && <Notice tone="warn" title="Paused">No automatic emails are going out. Newsletters and “Send later” messages still go.</Notice>}

      <Panel title="Switches">
        <form action={saveSwitches} className="flex flex-col gap-5">
          <div className="grid gap-3 medium:grid-cols-2">
            <Check name="test_mode" label="Test mode" hint="Only the executives get the emails, marked [TEST]." checked={on('test_mode')} />
            <Check name="paused_all" label="Pause everything" hint="Nothing automatic goes out until you untick this." checked={on('paused_all')} />
          </div>
          <div className="grid gap-3 border-t border-outline-variant pt-5 medium:grid-cols-2">
            {SWITCHES.filter((s) => !settings || s.key in settings).map((s) => <Check key={s.key} name={s.key} label={s.label} hint={s.hint} checked={settings ? on(s.key) : true} />)}
            {settings && 'scholarships_on' in settings && <input type="hidden" name="has_scholarships" value="1" />}
          </div>
          <div><AdminButton icon="check" disabled={!settings}>Save switches</AdminButton></div>
        </form>
      </Panel>

      <Panel title="Sending room">
        <SendingRoom f={ahead} limitText={`${limit}${allowance?.brevoLeft != null && allowance.limit < allowance.cap ? `, which is what Brevo has left (lower than NEWSLETTER_DAILY_CAP, ${allowance.cap})` : `, the lower of NEWSLETTER_DAILY_CAP (${allowance?.cap ?? 300}) and what Brevo reports left`}`} />
        <dl className="mt-5 grid gap-4 border-t border-outline-variant pt-5 medium:grid-cols-3">
          <Stat term="Resend today" value={`${resendToday?.sent ?? 0} of ${RESEND_DAILY()}`} />
          <Stat term="Resend this month" value={`${resendMonth} of ${RESEND_MONTHLY().toLocaleString('en-GB')}`} />
          <Stat term="Brevo backup" value={resendFull ? 'In use: Resend’s limit is reached' : backupToday ? `Used ${backupToday} time${backupToday === 1 ? '' : 's'} today` : 'Not needed today'} />
        </dl>
      </Panel>

      <Panel title="Next 30 days" className="scroll-mt-8">
        <span id="upcoming" />
        {!upcoming.length ? <Empty>Nothing planned yet. The daily job plans the next 30 days each morning; press Plan now to do it straight away.</Empty> : (
          <ul className="flex flex-col divide-y divide-outline-variant">
            {upcoming.map((m) => (
              <li key={m.id} className="flex flex-col gap-2 py-3">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="w-28 shrink-0 font-semibold tabular-nums">{shortDay(m.due_date)} · {timeOf(m.send_at)}</span>
                  <span className="min-w-0 flex-1">{KIND_LABEL[m.kind]}{m.kind === 'reminder' ? ` (${m.offset_days === 0 ? 'on the day' : `${m.offset_days} days before`})` : ''}{m.title ? <>: <span className="font-semibold">{m.title}</span></> : null}</span>
                  {m.status === 'skipped' && <StatusPill tone="off">Skipped</StatusPill>}
                  {(m.subject_override || m.body_override) && <StatusPill tone="neutral">Edited</StatusPill>}
                </div>
                {m.status !== 'skipped' && m.kind !== 'custom' && (
                  <div className="flex flex-wrap items-center gap-1 pl-0 medium:pl-[8.5rem]">
                    <AdminButton href={`/backoffice/automations/preview/${m.id}`} variant="text" icon="visibility">Preview</AdminButton>
                    {m.kind !== 'birthday_admin_digest' && (
                      <details className="group">
                        <summary className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full px-4 text-label-lg font-semibold text-primary">Edit</summary>
                        <form action={editMessage} className="mt-2 flex w-full max-w-xl flex-col gap-3">
                          <input type="hidden" name="id" value={m.id} />
                          <label className="flex flex-col gap-1.5"><span className="text-label-lg font-semibold">Subject</span>
                            <input name="subject" defaultValue={m.subject_override ?? ''} maxLength={150} placeholder="Leave empty for the usual subject" className={fieldClass} /></label>
                          <label className="flex flex-col gap-1.5"><span className="text-label-lg font-semibold">{m.kind === 'gs_weekly' ? 'This week’s note' : 'Opening words'}</span>
                            <textarea name="body" rows={3} defaultValue={m.body_override ?? ''} maxLength={4000} placeholder="Leave empty for the usual words" className={fieldClass} /></label>
                          <div><AdminButton icon="check">Save</AdminButton></div>
                        </form>
                      </details>
                    )}
                    <form action={skipMessage}><input type="hidden" name="id" value={m.id} /><ConfirmButton question="Don’t send this one?" icon="cancel">Skip</ConfirmButton></form>
                  </div>
                )}
                {m.status === 'skipped' && <form action={unskipMessage} className="medium:pl-[8.5rem]"><input type="hidden" name="id" value={m.id} /><AdminButton variant="text" icon="undo">Send it after all</AdminButton></form>}
                {m.kind === 'custom' && <p className="text-body-sm text-on-surface-variant medium:pl-[8.5rem]">A “Send later” message. <Link className="font-semibold text-primary underline" href={`/backoffice/newsletters/${m.ref}`}>Open it in Newsletters</Link> to change it.</p>}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="Your words">
        <span id="texts" />
        <form action={saveTexts} className="flex flex-col gap-5">
          <label className="flex flex-col gap-1.5">
            <span className="text-label-lg font-semibold">Note in the Saturday email to General Secretaries</span>
            <textarea name="gs_weekly_note" rows={3} maxLength={1000} defaultValue={String(settings?.gs_weekly_note ?? '')} className={fieldClass} placeholder="e.g. Please send your fellowship’s attendance for the Love Feast by Friday." />
            <span className="text-body-sm text-on-surface-variant">Goes in every Saturday email until you change or clear it. Announcements have their own page.</span>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-label-lg font-semibold">New-month message</span>
            <textarea name="new_month_message" rows={4} maxLength={2000} defaultValue={String(settings?.new_month_message ?? '')} className={fieldClass} placeholder="Leave empty for the standard greeting." />
            <span className="text-body-sm text-on-surface-variant">Opens the email on the 1st, above the month’s programmes. Leave a blank line between paragraphs.</span>
          </label>
          <div><AdminButton icon="check" disabled={!settings}>Save words</AdminButton></div>
        </form>
      </Panel>

      <Panel title="History (last 30 days)">
        <h3 className="mb-2 text-title-sm font-semibold">Emails sent each day</h3>
        <p className="mb-3 text-body-sm text-on-surface-variant">Newsletters, automatic emails, tests and backup alerts, against today’s limit of {limit}.</p>
        <ul className="mb-6 flex flex-col gap-1.5" aria-label="Emails sent per day, last 14 days">
          {days.map((d) => {
            const n = sentBy.get(d) ?? 0;
            return (
              <li key={d} className="grid grid-cols-[6.5rem_1fr_3rem] items-center gap-3 text-body-sm tabular-nums">
                <span className={d === today ? 'font-semibold' : 'text-on-surface-variant'}>{d === today ? 'Today' : shortDay(d)}</span>
                <span className="relative h-3 rounded-full bg-surface-container">
                  <span className={`absolute inset-y-0 left-0 rounded-full ${n >= limit ? 'bg-error' : 'bg-primary'}`} style={{ width: `${Math.min(100, (n / max) * 100)}%` }} />
                  <span className="absolute inset-y-[-3px] w-px bg-on-surface-variant" style={{ left: `${(limit / max) * 100}%` }} aria-hidden="true" />
                </span>
                <span className="text-right">{n}</span>
              </li>
            );
          })}
        </ul>
        <h3 className="mb-2 text-title-sm font-semibold">Automatic emails</h3>
        {!history.length ? <Empty>Nothing yet.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-body-md">
              <thead><tr className="border-b border-outline-variant text-on-surface-variant">
                {['Day', 'Email', 'Result', 'People', 'Delivered', 'Est. views', 'Clicked', 'What happened'].map((h) => <th key={h} className="p-3 font-semibold whitespace-nowrap">{h}</th>)}
              </tr></thead>
              <tbody>
                {history.map((m) => {
                  const s = byMessage.get(m.id);
                  const base = s ? (s.delivered || s.sent) : 0;
                  const st = STATUS_WORDS[m.status] ?? STATUS_WORDS.planned;
                  return (
                    <tr key={m.id} className="border-b border-outline-variant align-top last:border-0">
                      <td className="p-3 whitespace-nowrap tabular-nums">{shortDay(m.due_date)}</td>
                      <td className="p-3">{KIND_LABEL[m.kind]}{m.title ? <span className="block text-body-sm text-on-surface-variant">{m.title}</span> : null}</td>
                      <td className="p-3"><StatusPill tone={st.tone}>{m.test && m.status === 'sent' ? 'Test copy' : m.status === 'planned' ? 'Waiting' : st.label}</StatusPill></td>
                      <td className="p-3 whitespace-nowrap tabular-nums">{m.test ? `${m.audience_size ?? 0} would have` : m.audience_size == null ? '–' : `${m.sent_count} of ${m.audience_size}`}</td>
                      <td className="p-3 tabular-nums">{s?.sent ? pct(s.delivered, s.sent) : '–'}</td>
                      <td className="p-3 tabular-nums">{s?.sent ? pct(s.views, base) : '–'}</td>
                      <td className="p-3 tabular-nums">{s?.sent ? pct(s.clickers, base) : '–'}</td>
                      <td className="p-3 text-body-sm text-on-surface-variant">{m.error ?? (m.status === 'sent' ? 'Sent by Brevo.' : '')}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <h3 className="mt-6 mb-2 text-title-sm font-semibold">Alerts and notes to people</h3>
        {!logSummary.length ? <p className="text-body-md text-on-surface-variant">None in the last 30 days.</p> : (
          <ul className="flex flex-col gap-1 text-body-md">
            {logSummary.map((l) => (
              <li key={`${l.kind}|${l.provider}|${l.status}`} className="flex flex-wrap gap-x-2">
                <span className="font-semibold">{l.n} × {alertLabel(l.kind)}</span>
                <span className="text-on-surface-variant">{l.status === 'sent' ? `sent by ${l.provider === 'brevo' ? 'Brevo (backup)' : 'Resend'}` : 'not sent: both Resend and Brevo failed'} · last {shortDay(lagosDayOf(l.last))}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

/** The next 14 days of planned emails against the daily limit, with what moves or is dropped on a full day. */
function SendingRoom({ f, limitText }: { f: Forecast | null; limitText: string }) {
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

const runTime = (iso: string) => `${shortDay(lagosDayOf(iso))}, ${timeOf(iso)}`;
const n = (v: number, one: string, many = `${one}s`) => `${v} ${v === 1 ? one : many}`;

/** The daily job's last run, in plain words; red when it hasn't run for over STALE_HOURS. */
function LastRun({ runs, lastDaily, lastRun, missing }: { runs: RunRow[]; lastDaily: RunRow | null; lastRun: RunRow | null; missing: string | null }) {
  if (missing) return <Notice tone="warn" title="Runs aren’t being logged yet">Run <code>supabase/migrations/0013_dispatcher_runs.sql</code> in the Supabase SQL editor to see when the daily job last ran. ({missing})</Notice>;
  const stale = isStale(lastDaily);
  const testCopies = Number(lastDaily?.details?.testCopies ?? 0);
  return (
    <div className="flex flex-col gap-2">
      {stale && (
        <Notice tone="error" title={lastDaily ? `The daily job hasn’t run since ${runTime(lastDaily.started_at)}.` : 'No run of the daily job has been recorded yet.'}>
          It should run every morning between 6 and 7 AM. {lastDaily ? `That’s over ${STALE_HOURS} hours ago. ` : ''}Check Vercel → your project → Settings → Cron Jobs: <code>/api/cron/daily</code> should be listed, enabled, at <code>0 5 * * *</code>. Press Run there to start it now.
        </Notice>
      )}
      {lastDaily && (
        lastDaily.error
          ? <Notice tone="error" title={`Last run: ${runTime(lastDaily.started_at)}. It had a problem.`}>{lastDaily.error}</Notice>
          : <p className="text-body-md text-on-surface-variant"><span className="font-semibold text-on-surface">Last run: {runTime(lastDaily.started_at)}</span> · planned {lastDaily.planned_count} · sent {lastDaily.sent_count}{lastDaily.dropped_count ? ` · ${n(lastDaily.dropped_count, 'person', 'people')} missed out (limit)` : ''}{testCopies ? ` · ${n(testCopies, 'test copy', 'test copies')} to the executives` : ''}{!lastDaily.finished_at ? ' · still running or stopped part-way' : ''}</p>
      )}
      {lastRun && lastRun.kind === 'plan' && lastRun !== lastDaily && <p className="text-body-sm text-on-surface-variant">Plan now pressed {runTime(lastRun.started_at)}: {lastRun.error ?? `${n(lastRun.planned_count, 'email')} in the plan.`}</p>}
      {runs.length > 1 && (
        <details className="text-body-sm text-on-surface-variant">
          <summary className="cursor-pointer font-semibold text-primary">Earlier runs</summary>
          <ul className="mt-2 flex flex-col gap-1">
            {runs.slice(1).map((r) => <li key={r.id}>{runTime(r.started_at)} · {r.kind === 'plan' ? 'Plan now' : 'Daily job'} · {r.error ? r.error : `planned ${r.planned_count} · sent ${r.sent_count}`}</li>)}
          </ul>
        </details>
      )}
    </div>
  );
}

function Check({ name, label, hint, checked }: { name: string; label: string; hint: string; checked: boolean }) {
  return (
    <label className="flex min-h-12 items-start gap-3 rounded-xl p-2 hover:bg-surface-container-low">
      <input type="checkbox" name={name} defaultChecked={checked} className="mt-0.5 size-5 shrink-0 accent-primary" />
      <span><span className="font-semibold">{label}</span><span className="block text-body-sm text-on-surface-variant">{hint}</span></span>
    </label>
  );
}

function Stat({ term, value }: { term: string; value: string }) {
  return <div><dt className="text-label-md font-semibold text-on-surface-variant">{term}</dt><dd className="text-title-md font-semibold tabular-nums">{value}</dd></div>;
}

const ALERTS: Record<string, string> = {
  'alert:prayer': 'New prayer request alert', 'subscribed': '“You’re subscribed” note', birthday_admin_digest: 'Birthday list for the executives',
  automation_alert: 'Automatic-email alert',
};
function alertLabel(kind: string) {
  if (ALERTS[kind]) return ALERTS[kind];
  if (kind.startsWith('alert:contact')) return 'New contact message alert';
  if (kind.startsWith('confirmation:contact')) return 'Thank-you to someone who wrote in';
  if (kind.startsWith('draft:')) return 'Reminder to check a greeting';
  return kind;
}

