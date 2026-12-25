import { AutomaticTemplateList } from '@/app/backoffice/automations/AutomaticTemplateList';
import { Notice, PageTitle } from '../../ui';
import { requireExecutive } from '../../guard';
import { lagosDayOf } from '@/lib/automations/dates';

export const dynamic = 'force-dynamic';

export default async function EmailsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { sb, isAdmin } = await requireExecutive();
  const sp = await searchParams;
  const { data: templates } = sb ? await sb.from('email_templates').select('key,active,updated_at,updated_by') : { data: [] };
  const { data: holidayRows } = sb ? await sb.from('holiday_sends').select('send_key,status') : { data: [] };
  const holidayCounts = (holidayRows ?? []).reduce((acc: Record<string, number>, row: { send_key: string; status: string }) => { const k = `${row.send_key}:${row.status}`; acc[k] = (acc[k] ?? 0) + 1; return acc; }, {});
  const { data: queuedHolidays } = sb ? await sb.from('scheduled_messages').select('audience_size,sent_count').eq('kind', 'holiday').in('status', ['planned', 'ready']).gte('due_date', lagosDayOf()) : { data: [] };
  const queueCount = (queuedHolidays ?? []).reduce((n: number, row: { audience_size: number | null; sent_count: number | null }) => n + Math.max(0, (row.audience_size ?? 0) - (row.sent_count ?? 0)), 0);
  return <div className="flex flex-col gap-6">
    <PageTitle title="Emails" intro="Edit the automatic emails sent by the site. The system controls recipients and timing for each template." />
    {sp.error && <Notice tone="error" title="Couldn’t complete that action">{sp.error}</Notice>}
    <section className="rounded-bo-md border border-bo-line bg-bo-surface p-4"><h2 className="font-semibold">Holiday send counts</h2><p className="mt-1 text-bo-small text-bo-ink-muted">Recipients waiting in the holiday queue: {queueCount}. Recipient names and addresses are not shown here.</p><ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-bo-small">{Object.entries(holidayCounts).map(([k, n]) => <li key={k}>{k.replace(':', ' · ')}: {n}</li>)}{!Object.keys(holidayCounts).length && <li>No holiday sends logged yet.</li>}</ul></section>
    <AutomaticTemplateList rows={(templates ?? []) as { key: string; active: boolean; updated_at: string | null; updated_by: string | null }[]} canPause={!!sb && isAdmin} />
  </div>;
}
