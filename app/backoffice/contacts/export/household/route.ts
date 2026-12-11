import type { NextRequest } from 'next/server';
import { parseExportOptions } from '@/lib/lists/export';
import { householdExport } from '@/lib/lists/export-run';
import { exportResponse } from '../run';

/** Household Executives export: one office, all offices (a sheet each) or by generation. Recorded in the history. */
export async function GET(req: NextRequest) {
  const options = parseExportOptions(req.nextUrl.searchParams);
  return exportResponse((sb, ctx, actor) => householdExport(sb, ctx, actor, options));
}
