import Link from 'next/link';
import { integrations } from '@/lib/integrations';
import { TEMPLATES, type Template } from '@/lib/newsletter/content';
import { requireExecutive, when } from '../guard';
import { cn } from '@/lib/cn';
import { missingColumn, restoreCutoff, restoreUntil } from '@/lib/soft-delete';
import { ConfirmButton } from '../ConfirmButton';
import { RowMenu } from '../RowMenu';
import { AdminButton, Empty, Notice, PageTitle, StatusPill } from '../ui';
import { deleteDraft, restoreDraft } from './actions';
import { Budget } from './Budget';
import { subscriberCounts } from './data';
import { EMPTY_STATS, pct, STATS_COLUMNS, STATUS, type Stats } from './status';

type Row = {
  id: string; subject: string; template: Template; status: string; created_at: string; updated_at: string; sent_started_at: string | null;
  total_recipients: number | null; deleted_at?: string | null; deleted_by?: string | null;
};

/** The filters across the top. "Sent" includes sending, cancelled and failed: everything that went out or tried to. */
const FILTERS = [
  { key: '', label: 'All' },
  { key: 'drafts', label: 'Drafts' },
  { key: 'scheduled', label: 'Scheduled' },
  { key: 'sent', label: 'Sent' },
  { key: 'deleted', label: 'Recently deleted' },
] as const;
type Filter = (typeof FILTERS)[number]['key'];
const STATUSES_FOR: Record<Exclude<Filter, '' | 'deleted'>, string[]> = {
  drafts: ['draft', 'test_sent'],
  scheduled: ['scheduled'],
  sent: ['sending', 'sent', 'cancelled', 'failed'],
};
const isDraft = (status: string) => status === 'draft' || status === 'test_sent';
const COLUMNS = 'id, subject, template, status, created_at, updated_at, sent_started_at, total_recipients';

/** Messages: every newsletter, letter and announcement, newest first. Automatic emails live under Automatic & sending. */
export default async function NewslettersPage({ searchParams }: { searchParams: Promise<{ error?: string; filter?: string; status?: string; done?: string }> }) {
  const { sb, preview } = await requireExecutive();
  const sp = await searchParams;
  // Old links used ?status=draft etc.
  const legacy = sp.status === 'draft' || sp.status === 'test_sent' ? 'drafts' : sp.status === 'scheduled' ? 'scheduled' : sp.status ? 'sent' : '';
  const filter = (FILTERS.find((f) => f.key === sp.filter)?.key ?? legacy) as Filter;

  // Automatic emails are campaigns too (for Brevo's stats) but live under Automatic & sending, not here.
  const read = (withDeleted: boolean) => {
    let q = sb!.from('campaigns').select(withDeleted ? `${COLUMNS}, deleted_at, deleted_by` : COLUMNS).neq('template', 'automatic');
    if (withDeleted) q = filter === 'deleted' ? q.not('deleted_at', 'is', null).gte('deleted_at', restoreCutoff()) : q.is('deleted_at', null);
    if (filter && filter !== 'deleted') q = q.in('status', STATUSES_FOR[filter]);
    return q.order(filter === 'deleted' ? 'deleted_at' : 'created_at', { ascending: false }).limit(100);
  };
  let res = sb ? await read(true) : null;
  // Before migration 0019 there's no deleted_at: list everything, and Recently deleted is empty.
  const softDeleteReady = !res?.error || !missingColumn(res.error);
  if (sb && !softDeleteReady) res = filter === 'deleted' ? null : await read(false);
  const { total } = await subscriberCounts(sb);
  const rows = (res?.data ?? []) as unknown as Row[];
  const started = rows.filter((c) => c.sent_started_at).map((c) => c.id);
  const statsRes = sb && started.length ? await sb.from('campaign_stats').select(STATS_COLUMNS).in('campaign_id', started) : null;
  const stats = new Map(((statsRes?.data ?? []) as Stats[]).map((s) => [s.campaign_id, s]));
  const emptyText: Record<Filter, string> = {
    '': preview ? 'Preview: messages appear here once Supabase is connected. “New message” opens the editor to try.' : 'No messages yet. Press “New message” to write the first one.',
    drafts: 'No drafts.',
    scheduled: 'Nothing scheduled.',
    sent: 'Nothing sent yet.',
    deleted: softDeleteReady ? 'Nothing deleted in the last 30 days.' : 'Recently deleted needs migration 0019_soft_delete_admins_handover.sql.',
  };

  return (
    <div className="flex flex-col gap-6">
      <PageTitle
        title="Messages"
        intro={`Write, test and send emails to the ${total} active subscriber${total === 1 ? '' : 's'}, or a letter to a smaller group.`}
        actions={<><Budget sb={sb} /><AdminButton href="/backoffice/newsletters/new" icon="add">New message</AdminButton></>}
      />
      {!integrations.brevo && <Notice tone="warn" title="Brevo isn’t connected yet">You can write and preview messages. Sending needs <code>BREVO_API_KEY</code> (SETUP.md, Brevo).</Notice>}
      {res?.error && <Notice tone="warn" title="Messages couldn’t be loaded">{res.error.message}. Run <code>supabase/migrations/0003_newsletter_tool.sql</code> in the Supabase SQL editor.</Notice>}
      {sp.error && <Notice tone="warn" title="That didn’t work">{sp.error}</Notice>}
      {sp.done === 'deleted' && <Notice title="Draft deleted">It’s under Recently deleted for 30 days if you need it back.</Notice>}

      <nav aria-label="Filter messages" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
        {FILTERS.map((f) => (
          <Link key={f.key} href={f.key ? `/backoffice/newsletters?filter=${f.key}` : '/backoffice/newsletters'} aria-current={filter === f.key ? 'page' : undefined}
            className={cn('inline-flex h-12 shrink-0 items-center rounded-full border px-4 text-label-lg font-semibold', filter === f.key ? 'border-transparent bg-primary-container text-on-primary-container' : 'border-outline-variant hover:bg-surface-container')}>
            {f.label}
          </Link>
        ))}
      </nav>

      {!rows.length ? (
        <Empty>{emptyText[filter]}</Empty>
      ) : filter === 'deleted' ? (
        <ul className="flex flex-col divide-y divide-outline-variant rounded-xl border border-outline-variant bg-surface">
          {rows.map((c) => (
            <li key={c.id} className="flex flex-col gap-2 p-4 medium:flex-row medium:items-center medium:gap-4">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="font-semibold break-words">{c.subject.trim() || 'Untitled message'}</span>
                <span className="text-body-sm text-on-surface-variant">Deleted {when(c.deleted_at!)}{c.deleted_by ? ` by ${c.deleted_by}` : ''} · restore until {restoreUntil(c.deleted_at!)}</span>
              </div>
              <form action={restoreDraft.bind(null, c.id)}><AdminButton icon="restore_from_trash" variant="outlined">Restore</AdminButton></form>
            </li>
          ))}
        </ul>
      ) : (
        <>
          {/* Phones: one card per message; tap for the full numbers. */}
          <ul className="flex flex-col gap-3 min-[40rem]:hidden">
            {rows.map((c) => (
              <li key={c.id} className="relative flex items-start gap-2 rounded-xl border border-outline-variant bg-surface p-4">
                <Link href={`/backoffice/newsletters/${c.id}`} className="flex min-w-0 flex-1 flex-col gap-1.5 after:absolute after:inset-0 after:rounded-xl">
                  <span className="font-semibold break-words text-on-surface">{c.subject.trim() || 'Untitled message'}</span>
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm text-on-surface-variant">
                    <StatusPill tone={STATUS[c.status]?.tone ?? 'off'}>{STATUS[c.status]?.label ?? c.status}</StatusPill>
                    <span>{when(c.sent_started_at ?? c.updated_at)}</span>
                    <span>{c.total_recipients == null ? 'Draft' : `Sent to ${stats.get(c.id)?.sent ?? 0}`}</span>
                  </span>
                </Link>
                {isDraft(c.status) && softDeleteReady && <div className="relative z-10 -my-2 -mr-2"><DraftMenu id={c.id} /></div>}
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto rounded-xl border border-outline-variant bg-surface min-[40rem]:block">
            <table className="w-full text-left text-body-md">
              <thead>
                <tr className="border-b border-outline-variant text-on-surface-variant">
                  {['Subject', 'Template', 'Status', 'Date', 'Sent', 'Delivered', 'Est. views', 'Clicked', 'Bounced', 'Unsubscribed'].map((h) => <th key={h} className="p-3 font-semibold whitespace-nowrap">{h}</th>)}
                  <th className="p-3"><span className="sr-only">More</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id} className="border-b border-outline-variant last:border-0">
                    <td className="p-3"><Link href={`/backoffice/newsletters/${c.id}`} className="font-semibold text-primary">{c.subject.trim() || 'Untitled message'}</Link></td>
                    <td className="p-3">{TEMPLATES[c.template]?.label ?? c.template}</td>
                    <td className="p-3"><StatusPill tone={STATUS[c.status]?.tone ?? 'off'}>{STATUS[c.status]?.label ?? c.status}</StatusPill></td>
                    <td className="p-3 whitespace-nowrap">{when(c.sent_started_at ?? c.updated_at)}</td>
                    <td className="p-3 whitespace-nowrap tabular-nums"><SentCell total={c.total_recipients} s={stats.get(c.id)} /></td>
                    <Rates s={c.total_recipients == null ? undefined : { ...EMPTY_STATS, ...stats.get(c.id) }} />
                    <td className="p-1 text-right">{isDraft(c.status) && softDeleteReady && <DraftMenu id={c.id} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function DraftMenu({ id }: { id: string }) {
  return (
    <RowMenu label="More for this draft">
      <form action={deleteDraft.bind(null, id)}>
        <ConfirmButton question="Delete this draft? You can restore it from Recently deleted for 30 days." icon="delete" className="text-error">Delete draft</ConfirmButton>
      </form>
    </RowMenu>
  );
}

/** "120 of 300", with what's still waiting or failed underneath. Drafts show a dash. */
function SentCell({ total, s }: { total: number | null; s?: Stats }) {
  if (total == null) return <span className="text-on-surface-variant">–</span>;
  const sent = s?.sent ?? 0;
  const extra = [s?.waiting ? `${s.waiting} waiting` : '', s?.failed ? `${s.failed} failed` : ''].filter(Boolean).join(' · ');
  return (
    <>
      {sent === total ? sent : <>{sent} <span className="text-on-surface-variant">of {total}</span></>}
      {extra && <span className="block text-body-sm text-on-surface-variant">{extra}</span>}
    </>
  );
}

/** Delivered, estimated views and clicks as a share of what was delivered (or sent); bounces and unsubscribes of what was sent. */
function Rates({ s }: { s?: Omit<Stats, 'campaign_id'> }) {
  if (!s || !s.sent) return <>{[0, 1, 2, 3, 4].map((i) => <td key={i} className="p-3 text-on-surface-variant">–</td>)}</>;
  const base = s.delivered || s.sent;
  const cell = (v: string, sub?: string) => <td className="p-3 whitespace-nowrap tabular-nums">{v}{sub && <span className="block text-body-sm text-on-surface-variant">{sub}</span>}</td>;
  return (
    <>
      {cell(pct(s.delivered, s.sent))}
      {cell(pct(s.views, base))}
      {cell(pct(s.clickers, base), s.clicks ? `${s.clicks} click${s.clicks === 1 ? '' : 's'}` : undefined)}
      {cell(String(s.bounced))}
      {cell(String(s.unsubscribed))}
    </>
  );
}
