import Link from 'next/link';
import { integrations } from '@/lib/integrations';
import { TEMPLATES, type Template } from '@/lib/newsletter/content';
import { requireExecutive, when } from '../guard';
import { missingColumn, restoreCutoff, restoreUntil } from '@/lib/soft-delete';
import { ConfirmButton } from '../ConfirmButton';
import { Button, Card, DataTable, StatusChip, Tabs, type ChipTone } from '@/components/backoffice/ui';
import { AdminButton, Empty, Notice, PageTitle } from '../ui';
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

      <DataTable<Row>
        label="Messages"
        rows={filter === 'deleted' ? [] : rows}
        rowKey={(c) => c.id}
        filters={<Tabs label="Filter messages" items={FILTERS.map((f) => ({ label: f.label, href: f.key ? `/backoffice/newsletters?filter=${f.key}` : '/backoffice/newsletters', current: filter === f.key }))} />}
        empty={filter === 'deleted' && rows.length ? undefined : <Empty>{emptyText[filter]}</Empty>}
        columns={[
          {
            key: 'subject', header: 'Subject',
            cell: (c) => (
              <span className="flex min-w-0 flex-col">
                <Link href={`/backoffice/newsletters/${c.id}`} className="break-words text-bo-body-strong text-bo-ink hover:text-bo-brand-strong hover:underline">{c.subject.trim() || 'Untitled message'}</Link>
                <span className="text-bo-small text-bo-ink-muted">{TEMPLATES[c.template]?.label ?? c.template}</span>
              </span>
            ),
          },
          { key: 'status', header: 'Status', cell: (c) => <StatusChip tone={toneOf(c.status)}>{STATUS[c.status]?.label ?? c.status}</StatusChip> },
          { key: 'date', header: 'Date', className: 'whitespace-nowrap', cell: (c) => when(c.sent_started_at ?? c.updated_at) },
          { key: 'sent', header: 'Sent', className: 'whitespace-nowrap tabular-nums', cell: (c) => <SentCell total={c.total_recipients} s={stats.get(c.id)} /> },
          { key: 'opened', header: 'Opened', className: 'whitespace-nowrap tabular-nums', cell: (c) => <Share s={c.total_recipients == null ? undefined : { ...EMPTY_STATS, ...stats.get(c.id) }} what="views" /> },
          { key: 'clicked', header: 'Clicked', className: 'whitespace-nowrap tabular-nums', hideOnCard: true, cell: (c) => <Share s={c.total_recipients == null ? undefined : { ...EMPTY_STATS, ...stats.get(c.id) }} what="clickers" /> },
        ]}
        menu={(c) => (isDraft(c.status) && softDeleteReady ? <DraftMenuItems id={c.id} /> : null)}
        menuLabel={(c) => `More for ${c.subject.trim() || 'this draft'}`}
      />

      {filter === 'deleted' && rows.length > 0 && (
        <Card>
          <ul className="flex flex-col divide-y divide-bo-line">
            {rows.map((c) => (
              <li key={c.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 min-[40rem]:flex-row min-[40rem]:items-center min-[40rem]:gap-4">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="break-words text-bo-body-strong">{c.subject.trim() || 'Untitled message'}</span>
                  <span className="text-bo-small text-bo-ink-muted">Deleted {when(c.deleted_at!)}{c.deleted_by ? ` by ${c.deleted_by}` : ''} · restore until {restoreUntil(c.deleted_at!)}</span>
                </div>
                <form action={restoreDraft.bind(null, c.id)}><Button icon="restore_from_trash" variant="secondary">Restore</Button></form>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

/** The ⋯ menu on a draft: Delete is last and always confirms (a soft delete). */
function DraftMenuItems({ id }: { id: string }) {
  return (
    <form action={deleteDraft.bind(null, id)}>
      <ConfirmButton question="Delete this draft? You can restore it from Recently deleted for 30 days." confirmLabel="Delete draft" icon="delete" variant="danger-text">Delete draft</ConfirmButton>
    </form>
  );
}

const toneOf = (status: string): ChipTone => {
  const t = STATUS[status]?.tone;
  return t === 'ok' ? 'success' : t === 'warn' ? 'warning' : t === 'neutral' ? 'info' : 'muted';
};

/** "120 of 300", with what's still waiting or failed underneath. Drafts show a dash. */
function SentCell({ total, s }: { total: number | null; s?: Stats }) {
  if (total == null) return <span className="text-bo-ink-muted">–</span>;
  const sent = s?.sent ?? 0;
  const extra = [s?.waiting ? `${s.waiting} waiting` : '', s?.failed ? `${s.failed} failed` : ''].filter(Boolean).join(' · ');
  return (
    <>
      {sent === total ? sent : <>{sent} <span className="text-bo-ink-muted">of {total}</span></>}
      {extra && <span className="block text-bo-small text-bo-ink-muted">{extra}</span>}
    </>
  );
}

/** Views or clickers out of what was delivered (or sent): the count first, then the share. Drafts show a dash. */
function Share({ s, what }: { s?: Omit<Stats, 'campaign_id'>; what: 'views' | 'clickers' }) {
  if (!s || !s.sent) return <span className="text-bo-ink-muted">–</span>;
  const base = s.delivered || s.sent;
  return (
    <>
      {s[what]} <span className="text-bo-ink-muted">of {base}</span>
      <span className="block text-bo-small text-bo-ink-muted">{pct(s[what], base)}{what === 'clickers' && s.clicks ? ` · ${s.clicks} click${s.clicks === 1 ? '' : 's'}` : ''}</span>
    </>
  );
}
