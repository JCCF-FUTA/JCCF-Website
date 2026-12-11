import { gridExport } from '@/lib/lists/export-run';
import { exportResponse } from '../run';

/** “Export this grid”: sessions as rows, offices as columns, names only. Recorded in the history. */
export async function GET() {
  return exportResponse(gridExport);
}
