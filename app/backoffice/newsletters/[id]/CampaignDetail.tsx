import 'server-only';
import Link from 'next/link';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Icon } from '@/components/ui/Icon';
import { TEMPLATES, type Template } from '@/lib/newsletter/content';
import { newsletterConfig } from '@/lib/newsletter/config';
import { budgetLeft } from '@/lib/newsletter/queue';
import { fillParams, PREVIEW_PARAMS } from '@/lib/newsletter/render';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { ConfirmButton } from '../../ConfirmButton';
import { when } from '../../guard';
import { AdminButton, Notice, Panel, StatusPill } from '../../ui';
import { Budget } from '../Budget';
import { cancelCampaign, sendNextBatch } from '../send-actions';
import { STATUS } from '../status';
import { AsSent } from './AsSent';

export type CampaignRow = {
  id: string; subject: string; template: Template; status: string; total_recipients: number | null; last_error: string | null;
  sent_started_at: string | null; sent_finished_at: string | null; created_by: string | null; html_snapshot: string | null; text_snapshot: string | null;
};

/** One row of the campaign_stats view (0003): recipients grouped by where they are in the queue. */
async function counts(sb: SupabaseClient, id: string) {
  const { data } = await sb.from('campaign_stats').select('sent, waiting, failed, cancelled').eq('campaign_id', id).maybeSingle();
  return { sent: data?.sent ?? 0, waiting: data?.waiting ?? 0, failed: data?.failed ?? 0, cancelled: data?.cancelled ?? 0 };
}

/** A campaign after "Send now": progress through the daily batches, and what went out. */
export async function CampaignDetail({ c, sb }: { c: CampaignRow; sb: SupabaseClient }) {
  const n = await counts(sb, c.id);
  const total = c.total_recipients ?? n.sent + n.waiting + n.failed + n.cancelled;
  const db = supabaseAdmin();
  const { left } = db ? await budgetLeft(db) : { left: 0 };
  const { cap } = newsletterConfig();
  const pct = total ? Math.round((n.sent / total) * 100) : 0;
  const daysLeft = n.waiting ? Math.ceil(Math.max(0, n.waiting - left) / cap) : 0;
  const sending = c.status === 'sending';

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
        <Budget sb={sb} />
      </div>

      {c.last_error && sending && (
        <Notice tone="warn" title="The last batch didn’t go out">
          {c.last_error}. The emails are still queued and will be tried again at the next run.
        </Notice>
      )}

      <Panel title="Progress">
        <p className="text-body-lg"><strong className="tabular-nums">{n.sent}</strong> of <span className="tabular-nums">{total}</span> sent{sending && n.waiting > 0 ? (left > 0 ? ` · ${left} more can go today` : ` · next batch tomorrow around 8 AM`) : ''}{sending && daysLeft > 0 ? ` · about ${daysLeft} more day${daysLeft === 1 ? '' : 's'}` : ''}</p>
        <div className="mt-3 h-3 overflow-hidden rounded-full bg-surface-container-high" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Sent">
          <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3 medium:grid-cols-4">
          {[['Sent', n.sent], ['Waiting', n.waiting], ['Failed', n.failed], ['Cancelled', n.cancelled]].map(([k, v]) => (
            <div key={k as string} className="rounded-xl bg-surface-container-low p-3">
              <dt className="text-body-sm text-on-surface-variant">{k}</dt>
              <dd className="text-title-lg font-semibold tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
        {sending && (
          <div className="mt-4 flex flex-wrap gap-2">
            {n.waiting > 0 && left > 0 && (
              <form action={sendNextBatch.bind(null, c.id)}><AdminButton icon="send" variant="outlined">Send next batch now</AdminButton></form>
            )}
            <form action={cancelCampaign.bind(null, c.id)}>
              <ConfirmButton question={`Cancel the ${n.waiting} emails that haven’t gone out yet? Emails already sent stay sent.`} icon="cancel" className="text-error">Cancel the rest</ConfirmButton>
            </form>
          </div>
        )}
        {sending && n.waiting > 0 && <p className="mt-3 text-body-sm text-on-surface-variant">The rest goes out automatically each morning, up to {cap} a day. Delivery, views and clicks will appear here once Brevo tracking is connected.</p>}
      </Panel>

      {c.html_snapshot && <AsSent html={fillParams(c.html_snapshot, PREVIEW_PARAMS)} text={fillParams(c.text_snapshot ?? '', PREVIEW_PARAMS)} />}
    </div>
  );
}
