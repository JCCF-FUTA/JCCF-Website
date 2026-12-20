import { requireExecutive, when } from '../guard';
import { setPrayed } from '../actions';
import { Empty, PageTitle } from '../ui';

export default async function PrayerRequestsPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const { sb } = await requireExecutive();
  const showAll = (await searchParams).show === 'all';
  let q = sb?.from('prayer_requests').select('*').order('created_at', { ascending: false }).limit(200);
  if (q && !showAll) q = q.eq('prayed_for', false);
  const { data, error } = q ? await q : { data: [], error: null };
  return (
    <div>
      <PageTitle
        title="Prayer requests"
        intro="Only the backoffice accounts can see these. Don’t copy requests into email or chats."
        actions={<a href={showAll ? '/backoffice/prayer' : '/backoffice/prayer?show=all'} className="inline-flex h-11 items-center text-bo-nav font-semibold text-bo-brand-strong">{showAll ? 'Show only waiting' : 'Show all, including prayed for'}</a>}
      />
      {error && <p className="text-bo-danger">Could not load requests.</p>}
      {!data?.length ? (
        <Empty>No requests waiting.</Empty>
      ) : (
        <ul className="flex flex-col gap-3">
          {data.map((r) => (
            <li key={r.id} className={`rounded-bo-md border border-bo-line bg-bo-surface p-5 ${r.prayed_for ? 'opacity-60' : ''}`}>
              <div className="mb-2 flex flex-wrap gap-x-4 text-bo-small text-bo-ink-muted">
                <span>{when(r.created_at)}</span>
                <span>{r.name || 'Anonymous'}</span>
                {r.contact && <span>{r.contact}</span>}
                {r.may_contact && <span className="font-semibold text-bo-brand-strong">May contact</span>}
              </div>
              <p className="whitespace-pre-wrap text-bo-body">{r.request}</p>
              <form action={setPrayed.bind(null, r.id, !r.prayed_for)} className="mt-3">
                <button className="inline-flex h-11 items-center rounded-bo-pill border border-bo-line px-4 text-bo-nav font-semibold">
                  {r.prayed_for ? 'Mark as waiting' : 'Mark as prayed for'}
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
