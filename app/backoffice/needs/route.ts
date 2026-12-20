import { waited } from '@/lib/home/needs';
import { getAdmin } from '../guard';
import { loadHome } from '../home-data';

export const dynamic = 'force-dynamic';

/**
 * The bell in the top bar: Home's "Needs you" list, loaded when the bell opens. Executives only. Same
 * privacy as Home: prayer requests and counselling messages appear without what was written.
 */
export async function GET() {
  const admin = await getAdmin();
  if (!admin) return Response.json({ error: 'Sign in first.' }, { status: 401 });
  const now = new Date();
  const { needs } = await loadHome(admin.sb, now);
  return Response.json(
    { needs: needs.map((n) => ({ key: n.key, chip: n.chip, title: n.title, href: n.action.href, meta: n.note ?? (n.since ? `Waiting ${waited(n.since, now).toLowerCase()}` : '') })) },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}
