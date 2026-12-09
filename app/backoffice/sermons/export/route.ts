import { GET as exportType } from '../../[type]/export/route';

/** Sermons as a CSV (the static sermons folder comes before the generic [type] route, so it's wired here). */
export function GET(req: Request) {
  return exportType(req, { params: Promise.resolve({ type: 'sermons' }) });
}
