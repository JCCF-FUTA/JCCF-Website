import { sheetFields } from '@/lib/admin-content/specs';
import { toRaw } from '@/lib/admin-content/values';
import { csvResponse, csvRow } from '@/lib/csv';
import { ADMINS_ONLY, isAdvancedKey } from '@/lib/admin/permissions';
import { getAdmin } from '../../guard';
import { listDocs, specFor } from '../data';

/** Everything of one type as a CSV, in the template's columns: edit it in Excel and import it back. */
export async function GET(_: Request, { params }: { params: Promise<{ type: string }> }) {
  const admin = await getAdmin();
  if (!admin) return new Response('Sign in first.', { status: 401 });
  const { type } = await params;
  if (isAdvancedKey(type) && !admin.isAdmin) return new Response(ADMINS_ONLY, { status: 403 });
  const spec = specFor(type);
  if (!spec) return new Response('Not found', { status: 404 });
  const data = await listDocs(spec);
  if (!data) return new Response('Sanity isn’t connected (SANITY_API_WRITE_TOKEN).', { status: 503 });
  const cols = sheetFields(spec);
  const lines = [csvRow(cols.map((c) => c.name)), ...data.list.map((d) => { const { raw } = toRaw(spec, d, 'sheet'); return csvRow(cols.map((c) => raw[c.name] ?? '')); })];
  return csvResponse(['﻿' + lines[0], ...lines.slice(1)], `jccf-${spec.key}-${new Date().toISOString().slice(0, 10)}.csv`);
}
