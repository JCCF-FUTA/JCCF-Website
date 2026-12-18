import { GET as exportType } from '../../../[type]/export/route';

export function GET(req: Request) {
  return exportType(req, { params: Promise.resolve({ type: 'programme-types' }) });
}
