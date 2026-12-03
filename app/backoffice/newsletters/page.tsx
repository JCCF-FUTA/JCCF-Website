import Link from 'next/link';
import { integrations } from '@/lib/integrations';
import { TEMPLATES, type Template } from '@/lib/newsletter/content';
import { requireExecutive, when } from '../guard';
import { AdminButton, Empty, Notice, PageTitle, StatusPill } from '../ui';
import { createCampaign } from './actions';
import { Budget } from './Budget';
import { subscriberCounts } from './data';
import { STATUS } from './status';

type Row = { id: string; subject: string; template: Template; status: string; created_at: string; updated_at: string; sent_started_at: string | null; total_recipients: number | null };
type Stats = { campaign_id: string; sent: number; waiting: number; failed: number };

/** Every newsletter, letter and announcement: drafts first, then the sent history. */
export default async function NewslettersPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { sb, preview } = await requireExecutive();
  const { error: createError } = await searchParams;
  const [{ total }, res] = await Promise.all([
    subscriberCounts(sb),
    sb ? sb.from('campaigns').select('id, subject, template, status, created_at, updated_at, sent_started_at, total_recipients').order('created_at', { ascending: false }).limit(100) : null,
  ]);
  const rows = (res?.data ?? []) as Row[];
  const started = rows.filter((c) => c.sent_started_at).map((c) => c.id);
  const statsRes = sb && started.length ? await sb.from('campaign_stats').select('campaign_id, sent, waiting, failed').in('campaign_id', started) : null;
  const stats = new Map(((statsRes?.data ?? []) as Stats[]).map((s) => [s.campaign_id, s]));

  return (
    <div className="flex flex-col gap-6">
      <PageTitle
        title="Newsletters"
        intro={`Write, test and send emails to the ${total} active subscriber${total === 1 ? '' : 's'}, or a letter to a smaller group.`}
        actions={<><Budget sb={sb} /><form action={createCampaign}><AdminButton icon="add" disabled={!sb && !preview}>New message</AdminButton></form></>}
      />
      {!integrations.brevo && <Notice tone="warn" title="Brevo isn’t connected yet">You can write and preview messages. Sending needs <code>BREVO_API_KEY</code> (SETUP.md, Brevo).</Notice>}
      {res?.error && <Notice tone="warn" title="Messages couldn’t be loaded">{res.error.message}. Run <code>supabase/migrations/0003_newsletter_tool.sql</code> in the Supabase SQL editor.</Notice>}
      {createError && <Notice tone="warn" title="Couldn’t start a new message">{createError}</Notice>}

      {!rows.length ? (
        <Empty>{preview ? 'Preview: messages appear here once Supabase is connected. “New message” opens the editor to try.' : 'No messages yet. Press “New message” to write the first one.'}</Empty>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-outline-variant bg-surface">
          <table className="w-full text-left text-body-md">
            <thead>
              <tr className="border-b border-outline-variant text-on-surface-variant">
                {['Subject', 'Template', 'Status', 'Date', 'Sent'].map((h) => <th key={h} className="p-3 font-semibold">{h}</th>)}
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
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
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
