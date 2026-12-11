import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { workbook, XLSX_TYPE } from '@/lib/xlsx';
import { audit } from './audit';
import { listBySlug, loadMembers, type ListContext } from './data';
import { exportFilename, gridSheet, householdSheets, toCsv, type ExportOptions } from './export';

export type ExportFile = { filename: string; body: Uint8Array | string; contentType: string; rows: number };

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date());

/** Build a Household Executives export and record it in the change history (who, what, contact details or not). */
export async function householdExport(sb: SupabaseClient, ctx: ListContext, actor: string, o: ExportOptions): Promise<ExportFile> {
  const list = listBySlug(ctx, 'household-executives');
  if (!list) throw new Error('The Household Executives list is missing.');
  const members = await loadMembers(sb, ctx, list.id); // never anyone in Recently deleted
  const sheets = householdSheets(members, ctx.offices, o);
  const rows = sheets.reduce((n, s) => n + Math.max(0, s.rows.length - 1), 0);
  const filename = exportFilename(o, ctx.offices, today());
  const office = ctx.offices.find((x) => x.id === o.officeId)?.name;
  const range = o.from || o.to ? `generations ${o.from ?? 1}–${o.to ?? 'now'}` : 'all sessions';
  const what = o.what === 'office' ? `the ${office ?? 'chosen'} office` : o.what === 'all-offices' ? 'all offices' : 'every generation';
  await audit(sb, actor, [{
    action: 'exported', list_slug: 'household-executives',
    summary: `Exported Household Executives: ${what}, ${range}, ${o.contact ? 'with' : 'without'} email, phone and birthday (${rows} ${rows === 1 ? 'row' : 'rows'}, ${o.format.toUpperCase()})`,
    after: { what: o.what, office: office ?? null, from: o.from ?? null, to: o.to ?? null, contact_details: o.contact, format: o.format, rows },
  }]);
  return o.format === 'csv'
    ? { filename, body: toCsv(sheets[0]), contentType: 'text/csv; charset=utf-8', rows }
    : { filename, body: workbook(sheets), contentType: XLSX_TYPE, rows };
}

/** "Export this grid": sessions as rows, offices as columns. Recorded like any export (names only). */
export async function gridExport(sb: SupabaseClient, ctx: ListContext, actor: string): Promise<ExportFile> {
  const list = listBySlug(ctx, 'household-executives');
  if (!list) throw new Error('The Household Executives list is missing.');
  const members = await loadMembers(sb, ctx, list.id);
  const sheet = gridSheet(members, ctx.offices, ctx.sessions);
  await audit(sb, actor, [{
    action: 'exported', list_slug: 'household-executives',
    summary: `Exported the Household grid (${ctx.sessions.length} sessions, names only)`,
    after: { what: 'grid', contact_details: false, format: 'xlsx', rows: sheet.rows.length - 1 },
  }]);
  return { filename: `JCCF-Household-Grid-${today()}.xlsx`, body: workbook([sheet]), contentType: XLSX_TYPE, rows: sheet.rows.length - 1 };
}

/** A list export made in the browser (the selection bar's "Export CSV"): record it. */
export async function recordListExport(sb: SupabaseClient, actor: string, slug: string, listName: string, count: number, contact: boolean) {
  return audit(sb, actor, [{
    action: 'exported', list_slug: slug,
    summary: `Exported ${count} ${count === 1 ? 'person' : 'people'} from ${listName} as CSV${contact ? ', with contact details' : ''}`,
    after: { what: 'selection', rows: count, contact_details: contact, format: 'csv' },
  }]);
}
