import { csvResponse, csvRow } from '@/lib/csv';
import { subscribersByEmail } from '@/lib/newsletter/by-email';
import { LIST_KINDS } from '@/lib/newsletter/lists';
import { getStaff } from '@/lib/supabase/server';

/** CSV of one email list, with each person's subscription status. Executives only. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const staff = await getStaff();
  if (!staff?.executive) return new Response('Forbidden', { status: 403 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response('Not found', { status: 404 });
  const { data: list } = await staff.sb.from('audiences').select('name').eq('id', id).in('kind', [...LIST_KINDS]).maybeSingle();
  if (!list) return new Response('Not found', { status: 404 });

  type Row = { email: string; name: string | null; consent_note: string | null; created_at: string };
  const rows: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await staff.sb.from('audience_members').select('email, name, consent_note, created_at').eq('audience_id', id).order('email').range(from, from + 999);
    if (error) return new Response('Export failed', { status: 500 });
    rows.push(...((data ?? []) as Row[]));
    if (!data || data.length < 1000) break;
  }
  const status = new Map<string, string>();
  // By rpc (migration 0007), so the addresses aren't in a request URL.
  for (const s of await subscribersByEmail(staff.sb, rows.map((r) => r.email)).catch(() => [])) status.set(String(s.email).toLowerCase(), s.status);
  const slug = String(list.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'list';
  return csvResponse([
    'email,name,status,added_at,consent_note',
    ...rows.map((r) => csvRow([r.email, r.name, status.get(r.email.toLowerCase()) ?? 'not emailed yet', r.created_at, r.consent_note])),
  ], `jccf-list-${slug}.csv`);
}
