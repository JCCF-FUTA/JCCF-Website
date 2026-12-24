import { getLeaders } from '@/lib/data';
import { requireExecutive } from '../guard';
import { Notice, PageTitle } from '../ui';
import { saveLeaderBirthday } from './actions';

export const dynamic = 'force-dynamic';

export default async function BirthdaysPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const { sb } = await requireExecutive();
  const sp = await searchParams;
  const leaders = (await getLeaders().catch(() => [])).filter((l) => l.group === 'adviser' && l._id);
  const { data } = sb ? await sb.from('leader_birthday_details').select('leader_id,email,date_of_birth') : { data: [] };
  const stored = new Map(((data ?? []) as { leader_id: string; email: string | null; date_of_birth: string | null }[]).map((x) => [x.leader_id, x]));
  return <div className="flex flex-col gap-6">
    <PageTitle title="Adviser & patron birthdays" intro="Full dates and private email addresses are stored in Supabase, separate from public Sanity content. Only today’s name and date without the year can appear on Home." />
    {sp.error && <Notice tone="error" title="Couldn’t save">{sp.error}</Notice>}
    {sp.saved && <Notice tone="success" title="Saved">Private birthday details updated.</Notice>}
    {!sb && <Notice tone="warn" title="Supabase is not connected">Apply migration 0020 before saving birthday details.</Notice>}
    {!leaders.length ? <p className="text-bo-body text-bo-ink-muted">No advisers or patrons were found in Sanity yet.</p> : <ul className="flex flex-col gap-3">{leaders.map((l) => {
      const row = stored.get(l._id!);
      return <li key={l._id} className="rounded-bo-xl border border-bo-line bg-bo-surface p-4"><h2 className="font-semibold">{l.name}</h2><p className="text-bo-small text-bo-ink-muted">{l.office}</p><form action={saveLeaderBirthday} className="mt-3 grid gap-3 medium:grid-cols-3 medium:items-end"><input type="hidden" name="leader_id" value={l._id} /><input type="hidden" name="full_name" value={l.name} /><label className="flex flex-col gap-1 text-bo-small font-semibold">Date of birth<input type="date" name="date_of_birth" defaultValue={row?.date_of_birth ?? ''} className="min-h-12 rounded-bo-md border border-bo-line bg-bo-surface px-3" /></label><label className="flex flex-col gap-1 text-bo-small font-semibold">Private email<input type="email" name="email" defaultValue={row?.email ?? ''} className="min-h-12 rounded-bo-md border border-bo-line bg-bo-surface px-3" /></label><button disabled={!sb} className="min-h-12 rounded-bo-pill bg-bo-brand-strong px-4 font-semibold text-bo-on-brand disabled:opacity-50">Save details</button></form></li>;
    })}</ul>}
  </div>;
}
