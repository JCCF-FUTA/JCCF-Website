import { csvResponse, csvRow } from '@/lib/csv';
import { SOURCE_CSV_HEADER, WATCH_CSV_HEADER } from '@/lib/scholarships/admin';
import { getAdmin } from '../../guard';
import { withoutDeleted } from '@/lib/soft-delete';

/** Sources or the watchlist as a CSV, in the same columns the import reads. Executives only. */
export async function GET(req: Request) {
  const admin = await getAdmin();
  if (!admin?.sb) return new Response('Sign in first.', { status: 401 });
  const what = new URL(req.url).searchParams.get('what');
  const date = new Date().toISOString().slice(0, 10);
  if (what === 'sources') {
    const sb = admin.sb;
    const { data, error } = await withoutDeleted((alive) => { const q = sb.from('scholarship_sources').select('name, url, kind, active, check_every_days, notes'); return (alive ? q.is('deleted_at', null) : q).order('name'); });
    if (error) return new Response(error.message, { status: 500 });
    const rows = (data ?? []) as Record<string, unknown>[];
    const lines = [csvRow([...SOURCE_CSV_HEADER]), ...rows.map((r) => csvRow(SOURCE_CSV_HEADER.map((c) => (c === 'active' ? (r.active ? 'yes' : 'no') : r[c]))))];
    return csvResponse(['﻿' + lines[0], ...lines.slice(1)], `jccf-scholarship-sources-${date}.csv`);
  }
  if (what === 'watchlist') {
    const sb = admin.sb;
    const { data, error } = await withoutDeleted((alive) => { const q = sb.from('scholarship_watchlist').select('name, fields, levels, min_cgpa, usual_opening, amount, other_requirements, source'); return (alive ? q.is('deleted_at', null) : q).order('name'); });
    if (error) return new Response(error.message, { status: 500 });
    const rows = (data ?? []) as Record<string, unknown>[];
    const lines = [csvRow([...WATCH_CSV_HEADER]), ...rows.map((r) => csvRow(WATCH_CSV_HEADER.map((c) => (c === 'levels' ? ((r.levels as string[]) ?? []).map((l) => (l === 'Any' ? 'Any level' : l)).join(';') : r[c]))))];
    return csvResponse(['﻿' + lines[0], ...lines.slice(1)], `jccf-scholarship-watchlist-${date}.csv`);
  }
  return new Response('Not found', { status: 404 });
}
