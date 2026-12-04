import { csvResponse, csvRow } from '@/lib/csv';
import { getStaff } from '@/lib/supabase/server';
import { RECIPIENT_STATUS } from '../../status';

/** CSV of everyone a campaign went to and what happened, for executives only. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const staff = await getStaff();
  if (!staff?.executive) return new Response('Forbidden', { status: 403 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response('Not found', { status: 404 });
  const { data: c } = await staff.sb.from('campaigns').select('subject').eq('id', id).maybeSingle();
  if (!c) return new Response('Not found', { status: 404 });

  type Row = { email: string; name: string | null; status: string; sent_at: string | null; delivered_at: string | null; first_opened_at: string | null; open_count: number; first_clicked_at: string | null; click_count: number; error: string | null };
  const rows: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await staff.sb.from('campaign_recipients')
      .select('email, name, status, sent_at, delivered_at, first_opened_at, open_count, first_clicked_at, click_count, error')
      .eq('campaign_id', id).order('id').range(from, from + 999);
    if (error) return new Response('Export failed', { status: 500 });
    rows.push(...((data ?? []) as Row[]));
    if (!data || data.length < 1000) break;
  }
  const slug = String(c.subject || 'message').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'message';
  return csvResponse([
    'email,name,status,sent_at,delivered_at,first_viewed_at_estimate,views_estimate,first_clicked_at,clicks,note',
    ...rows.map((r) => csvRow([r.email, r.name, RECIPIENT_STATUS[r.status]?.label ?? r.status, r.sent_at, r.delivered_at, r.first_opened_at, r.first_opened_at ? Math.max(1, r.open_count) : 0, r.first_clicked_at, r.click_count, r.error])),
  ], `jccf-${slug}-recipients.csv`);
}
