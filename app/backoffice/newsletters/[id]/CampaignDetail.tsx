import 'server-only';
import Link from 'next/link';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Icon } from '@/components/ui/Icon';
import { integrations } from '@/lib/integrations';
import { normaliseDraft, TEMPLATES, type Template } from '@/lib/newsletter/content';
import { newsletterConfig } from '@/lib/newsletter/config';
import { budgetLeft } from '@/lib/newsletter/queue';
import { fillParams, PREVIEW_PARAMS } from '@/lib/newsletter/render';
import { toWhatsApp } from '@/lib/newsletter/whatsapp';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { ConfirmButton } from '../../ConfirmButton';
import { when } from '../../guard';
import { AdminButton, Empty, Notice, Panel, StatusPill } from '../../ui';
import { duplicateCampaign } from '../actions';
import { Budget } from '../Budget';
import { CopyWhatsApp } from '../CopyWhatsApp';
import { cancelCampaign, sendNextBatch } from '../send-actions';
import { EMPTY_STATS, pct, RECIPIENT_STATUS, STATS_COLUMNS, STATUS, type Stats } from '../status';
import { AsSent } from './AsSent';

export type CampaignRow = {
  id: string; subject: string; template: Template; status: string; total_recipients: number | null; last_error: string | null;
  sent_started_at: string | null; sent_finished_at: string | null; created_by: string | null; html_snapshot: string | null; text_snapshot: string | null;
  scheduled_at: string | null; preheader: string; content: unknown; signature_office: string | null; audience: unknown;
};
export type DetailSearch = { q?: string; rs?: string; p?: string };

type Recipient = {
  id: number; email: string; name: string | null; subscriber_id: number | null; status: string; sent_at: string | null;
  first_opened_at: string | null; open_count: number; first_clicked_at: string | null; click_count: number; error: string | null;
};

const PAGE = 50;
const FILTERS: Record<string, { label: string; statuses: string[] }> = {
  waiting: { label: 'Waiting', statuses: ['queued', 'sending'] },
  sent: { label: 'Sent, nothing back yet', statuses: ['sent'] },
  delivered: { label: 'Delivered', statuses: ['delivered'] },
  opened: { label: 'Viewed (estimate)', statuses: ['opened'] },
  clicked: { label: 'Clicked', statuses: ['clicked'] },
  bounced: { label: 'Bounced', statuses: ['bounced'] },
  complained: { label: 'Marked as spam', statuses: ['complained'] },
  unsubscribed: { label: 'Unsubscribed', statuses: ['unsubscribed'] },
  failed: { label: 'Failed', statuses: ['failed'] },
  cancelled: { label: 'Cancelled', statuses: ['cancelled'] },
};
const field = 'h-10 rounded-lg border border-outline bg-surface px-3 text-body-md text-on-surface outline-none focus:border-2 focus:border-primary focus:px-[11px]';
const finishDay = (days: number) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(Date.now() + days * 86_400_000));

/** A campaign after "Send now": progress through the daily batches, what happened to it, and who got it. */
export async function CampaignDetail({ c, sb, search }: { c: CampaignRow; sb: SupabaseClient; search: DetailSearch }) {
  const q = (search.q ?? '').replace(/[,()%*\\]/g, ' ').trim().slice(0, 80);
  const rs = search.rs && search.rs in FILTERS ? search.rs : '';
  const page = Math.max(1, Number(search.p) || 1);

  let rq = sb.from('campaign_recipients')
    .select('id, email, name, subscriber_id, status, sent_at, first_opened_at, open_count, first_clicked_at, click_count, error', { count: 'exact' })
    .eq('campaign_id', c.id);
  if (rs) rq = rq.in('status', FILTERS[rs].statuses);
  if (q) rq = rq.or(`email.ilike.%${q}%,name.ilike.%${q}%`);

  const db = supabaseAdmin();
  const [statsRes, linksRes, recRes, budget] = await Promise.all([
    sb.from('campaign_stats').select(STATS_COLUMNS).eq('campaign_id', c.id).maybeSingle(),
    sb.from('campaign_links').select('link, clicks, people').eq('campaign_id', c.id).order('clicks', { ascending: false }).limit(10),
    rq.order('id').range((page - 1) * PAGE, page * PAGE - 1),
    db ? budgetLeft(db) : Promise.resolve({ left: 0 }),
  ]);
  const n: Omit<Stats, 'campaign_id'> = { ...EMPTY_STATS, ...((statsRes.data as Stats | null) ?? {}) };
  const links = (linksRes.data ?? []) as { link: string; clicks: number; people: number }[];
  const recipients = (recRes.data ?? []) as Recipient[];
  const matching = recRes.count ?? 0;
  const pages = Math.ceil(matching / PAGE);

  const total = c.total_recipients ?? n.sent + n.waiting + n.failed + n.cancelled;
  const { left } = budget;
  const { cap } = newsletterConfig();
  const sending = c.status === 'sending';
  const scheduled = c.status === 'scheduled';
  const atBrevo = !!c.scheduled_at && Date.parse(c.scheduled_at) > Date.now() && (sending || c.status === 'sent' || c.status === 'cancelled');
  const whatsapp = toWhatsApp(normaliseDraft(c));
  const progress = total ? Math.round((n.sent / total) * 100) : 0;
  const daysLeft = n.waiting ? Math.ceil(Math.max(0, n.waiting - left) / cap) : 0;
  const qs = (over: DetailSearch) => {
    const p = new URLSearchParams(Object.entries({ q, rs, ...over }).filter(([, v]) => v) as [string, string][]).toString();
    return `/backoffice/newsletters/${c.id}${p ? `?${p}` : ''}#recipients`;
  };

  const base = n.delivered || n.sent;
  const tiles: { label: string; value: number; note?: string }[] = [
    { label: 'Sent', value: n.sent, note: total && n.sent < total ? `of ${total}` : undefined },
    { label: 'Delivered', value: n.delivered, note: pct(n.delivered, n.sent) },
    { label: 'Estimated views', value: n.views, note: pct(n.views, base) },
    { label: 'Clicked', value: n.clickers, note: n.clicks ? `${pct(n.clickers, base)} · ${n.clicks} click${n.clicks === 1 ? '' : 's'}` : pct(n.clickers, base) },
    { label: 'Bounced', value: n.bounced, note: pct(n.bounced, n.sent) },
    { label: 'Unsubscribed', value: n.unsubscribed, note: pct(n.unsubscribed, n.sent) },
  ];
  const extra = [
    n.complained ? `${n.complained} marked it as spam` : '',
    n.failed ? `${n.failed} failed` : '',
    n.cancelled ? `${n.cancelled} cancelled` : '',
  ].filter(Boolean);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 medium:flex-row medium:items-end medium:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <Link href="/backoffice/newsletters" className="inline-flex h-10 items-center gap-1 self-start text-label-lg font-semibold text-primary">
            <Icon name="arrow_back" size={20} /> Newsletters
          </Link>
          <h1 className="text-headline-sm font-semibold break-words">{c.subject || 'Untitled message'}</h1>
          <p className="flex flex-wrap items-center gap-2 text-body-md text-on-surface-variant">
            <StatusPill tone={STATUS[c.status]?.tone ?? 'off'}>{STATUS[c.status]?.label ?? c.status}</StatusPill>
            {TEMPLATES[c.template]?.label}
            {c.sent_started_at && <> · started {when(c.sent_started_at)}</>}
            {c.sent_finished_at && c.status === 'sent' && <> · finished {when(c.sent_finished_at)}</>}
            {c.created_by && <> · by {c.created_by}</>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Budget sb={sb} />
          <CopyWhatsApp text={whatsapp} />
          <form action={duplicateCampaign.bind(null, c.id)}><AdminButton icon="content_copy" variant="outlined">Duplicate</AdminButton></form>
        </div>
      </div>

      {scheduled && c.scheduled_at && (
        <Panel title="Scheduled">
          <p className="text-body-lg">Goes out <strong>{when(c.scheduled_at)}</strong> to {total} {total === 1 ? 'person' : 'people'}.</p>
          <p className="mt-1 text-body-md text-on-surface-variant">
            {new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(c.scheduled_at)) < '09:00'
              ? 'Before 9 AM, so it goes with the morning run between 8 and 9 AM that day.'
              : 'The morning run that day hands it to Brevo, which sends it at exactly this time.'}
            {total > cap ? ` Up to ${cap} go that day; the rest follow on the next mornings.` : ''}
          </p>
          <form action={cancelCampaign.bind(null, c.id)} className="mt-4">
            <ConfirmButton question="Cancel this scheduled send? Nobody gets it. You can duplicate it later to send again." icon="cancel" className="text-error">Cancel this send</ConfirmButton>
          </form>
        </Panel>
      )}

      {atBrevo && c.scheduled_at && (
        <Notice title={`With Brevo for ${when(c.scheduled_at)}`}>
          The emails handed over are held by Brevo and go out at that time. They can’t be called back from here{sending ? '; “Cancel the rest” only stops the ones still waiting' : ''}.
        </Notice>
      )}

      {c.last_error && sending && (
        <Notice tone="warn" title="The last batch didn’t go out">
          {c.last_error}. The emails are still queued and will be tried again at the next run.
        </Notice>
      )}

      {sending && (
        <Panel title="Progress">
          <p className="text-body-lg">
            <strong className="tabular-nums">{n.sent}</strong> of <span className="tabular-nums">{total}</span> sent
            {n.waiting > 0 && (left > 0 ? ` · ${left} more can go today` : ' · next batch tomorrow around 8 AM')}
            {daysLeft > 0 && ` · finishes around ${finishDay(daysLeft)}`}
          </p>
          <div className="mt-3 h-3 overflow-hidden rounded-full bg-surface-container-high" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-label="Sent">
            <div className="h-full rounded-full bg-primary" style={{ width: `${progress}%` }} />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {n.waiting > 0 && left > 0 && (
              <form action={sendNextBatch.bind(null, c.id)}><AdminButton icon="send" variant="outlined">Send next batch now</AdminButton></form>
            )}
            <form action={cancelCampaign.bind(null, c.id)}>
              <ConfirmButton question={`Cancel the ${n.waiting} emails that haven’t gone out yet? Emails already sent stay sent.`} icon="cancel" className="text-error">Cancel the rest</ConfirmButton>
            </form>
          </div>
          {n.waiting > 0 && <p className="mt-3 text-body-sm text-on-surface-variant">The rest goes out automatically each morning, up to {cap} a day.</p>}
        </Panel>
      )}

      <section aria-label="Results" className="flex flex-col gap-3">
        {!integrations.brevoWebhook && (
          <Notice title="Delivery, views and clicks aren’t connected yet">They appear here once the Brevo webhook is set up (SETUP.md §6). Sent counts work without it.</Notice>
        )}
        <dl className="grid grid-cols-2 gap-3 medium:grid-cols-3 expanded:grid-cols-6">
          {tiles.map((t) => (
            <div key={t.label} className="rounded-xl border border-outline-variant bg-surface p-4">
              <dt className="text-body-sm text-on-surface-variant">{t.label}</dt>
              <dd className="mt-1 text-title-lg font-semibold tabular-nums">{t.value}</dd>
              {t.note && <dd className="text-body-sm text-on-surface-variant tabular-nums">{t.note}</dd>}
            </div>
          ))}
        </dl>
        <p className="text-body-sm text-on-surface-variant">Estimated views are rough: some email apps open every email by themselves, and some block the count. Clicks, deliveries, bounces and unsubscribes are exact.</p>
        {extra.length > 0 && <p className="text-body-md text-on-surface-variant">Also: {extra.join(' · ')}.</p>}
      </section>

      {links.length > 0 && (
        <Panel title="Most clicked links">
          <ol className="flex flex-col divide-y divide-outline-variant">
            {links.map((l) => (
              <li key={l.link} className="flex items-center gap-4 py-2.5">
                <a href={l.link} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 truncate text-primary underline">{l.link.replace(/^https?:\/\//, '')}</a>
                <span className="shrink-0 text-body-md tabular-nums">{l.clicks} click{l.clicks === 1 ? '' : 's'} <span className="text-on-surface-variant">· {l.people} {l.people === 1 ? 'person' : 'people'}</span></span>
              </li>
            ))}
          </ol>
        </Panel>
      )}

      <Panel title="Recipients" action={<AdminButton href={`/backoffice/newsletters/${c.id}/recipients`} icon="download" variant="outlined" external>Export CSV</AdminButton>}>
        <div id="recipients" className="flex flex-col gap-4">
          <form method="get" className="flex flex-wrap items-end gap-3" role="search" aria-label="Filter recipients">
            <label className="flex min-w-56 flex-1 flex-col gap-1 text-label-lg font-semibold">
              Search
              <input name="q" defaultValue={q} placeholder="Email or name" className={field} />
            </label>
            <label className="flex flex-col gap-1 text-label-lg font-semibold">
              Status
              <select name="rs" defaultValue={rs} className={field}>
                <option value="">Everyone</option>
                {Object.entries(FILTERS).map(([v, f]) => <option key={v} value={v}>{f.label}</option>)}
              </select>
            </label>
            <AdminButton icon="filter_list" variant="outlined">Filter</AdminButton>
            {(q || rs) && <AdminButton href={`/backoffice/newsletters/${c.id}#recipients`} variant="text">Clear</AdminButton>}
          </form>

          {!recipients.length ? (
            <Empty>{q || rs ? 'Nobody matches.' : 'No recipients.'}</Empty>
          ) : (
            <div>
              <p className="mb-2 text-body-sm text-on-surface-variant" aria-live="polite">{matching} {q || rs ? 'match' : 'people'}{pages > 1 ? ` · page ${page} of ${pages}` : ''}</p>
              <div className="overflow-x-auto rounded-xl border border-outline-variant">
                <table className="w-full text-left text-body-md">
                  <thead>
                    <tr className="border-b border-outline-variant text-on-surface-variant">
                      {['Person', 'Status', 'Sent', 'Views', 'Clicks'].map((h) => <th key={h} className="p-3 font-semibold">{h}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {recipients.map((r) => (
                      <tr key={r.id} className="border-b border-outline-variant align-top last:border-0">
                        <td className="p-3">
                          {r.subscriber_id ? <Link href={`/backoffice/subscribers/${r.subscriber_id}`} className="break-all font-semibold text-primary">{r.email}</Link> : <span className="break-all">{r.email}</span>}
                          {r.name && <span className="block text-body-sm text-on-surface-variant">{r.name}</span>}
                          {r.error && <span className="block text-body-sm text-on-surface-variant">{r.error}</span>}
                        </td>
                        <td className="p-3"><StatusPill tone={RECIPIENT_STATUS[r.status]?.tone ?? 'off'}>{RECIPIENT_STATUS[r.status]?.label ?? r.status}</StatusPill></td>
                        <td className="p-3 whitespace-nowrap">{r.sent_at ? when(r.sent_at) : '–'}</td>
                        <td className="p-3 tabular-nums">{r.first_opened_at ? Math.max(1, r.open_count) : '–'}</td>
                        <td className="p-3 tabular-nums">{r.click_count || '–'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {pages > 1 && (
                <nav aria-label="Recipient pages" className="mt-3 flex gap-2">
                  {page > 1 && <AdminButton href={qs({ p: String(page - 1) })} icon="arrow_back" variant="outlined">Previous</AdminButton>}
                  {page < pages && <AdminButton href={qs({ p: String(page + 1) })} variant="outlined">Next <span aria-hidden>→</span></AdminButton>}
                </nav>
              )}
            </div>
          )}
        </div>
      </Panel>

      {c.html_snapshot && <AsSent html={fillParams(c.html_snapshot, PREVIEW_PARAMS)} text={fillParams(c.text_snapshot ?? '', PREVIEW_PARAMS)} />}
    </div>
  );
}
