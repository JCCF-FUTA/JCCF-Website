import { getStaff } from '@/lib/supabase/server';
import { sourceLabel } from '@/lib/newsletter/contacts';

/** CSV export of every contact (PRD F7), for executives only. */
export async function GET() {
  const staff = await getStaff();
  if (!staff?.executive) return new Response('Forbidden', { status: 403 });
  type Row = { email: string; name?: string | null; status?: string; on_newsletter?: boolean; source: string | null; created_at: string; unsubscribed_at?: string | null; consent_note?: string | null };
  const rows: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await staff.sb.from('newsletter_subscribers').select('*').order('created_at').range(from, from + 999);
    if (error) return new Response('Export failed', { status: 500 });
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  const esc = (s: string) => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s) // no spreadsheet formulas
    .replace(/^(.*[",\n].*)$/s, (m) => `"${m.replace(/"/g, '""')}"`);
  const csv = [
    'email,name,status,on_newsletter,joined_from,joined_at,unsubscribed_at,consent_note',
    ...rows.map((r) => [r.email, r.name ?? '', r.status ?? 'active', r.on_newsletter === false ? 'no' : 'yes', sourceLabel(r.source), r.created_at, r.unsubscribed_at ?? '', r.consent_note ?? ''].map((v) => esc(String(v))).join(',')),
  ].join('\n');
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="jccf-subscribers-${new Date().toISOString().slice(0, 10)}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
