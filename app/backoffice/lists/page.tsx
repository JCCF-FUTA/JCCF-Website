import Link from 'next/link';
import { LIST_KINDS } from '@/lib/newsletter/lists';
import { requireExecutive, when } from '../guard';
import { Empty, Notice, PageTitle } from '../ui';
import { restoreCutoff, restoreUntil, withoutDeleted } from '@/lib/soft-delete';
import { AdminButton } from '../ui';
import { restoreList } from './actions';
import { CombineLists, NewList } from './ListForms';

type Row = { id: string; name: string; kind: string; created_by: string | null; created_at: string; audience_members: { count: number }[] };

/** Every email list: make one, combine some, open one to see and change who's on it. */
export default async function ListsPage({ searchParams }: { searchParams: Promise<{ done?: string; error?: string }> }) {
  const { sb } = await requireExecutive();
  const sp = await searchParams;
  const res = sb ? await withoutDeleted((alive) => {
    const q = sb.from('audiences').select('id, name, kind, created_by, created_at, audience_members(count)').in('kind', [...LIST_KINDS]);
    return (alive ? q.is('deleted_at', null) : q).order('created_at', { ascending: false });
  }) : null;
  const goneRes = sb ? await sb.from('audiences').select('id, name, deleted_at, deleted_by').in('kind', [...LIST_KINDS]).gte('deleted_at', restoreCutoff()).order('deleted_at', { ascending: false }).limit(100) : null;
  const gone = (goneRes && !goneRes.error ? goneRes.data ?? [] : []) as { id: string; name: string; deleted_at: string; deleted_by: string | null }[];
  const rows = (res?.data ?? []) as Row[];
  const lists = rows.map((l) => ({ id: l.id, name: l.name, count: l.audience_members[0]?.count ?? 0 }));

  return (
    <div className="flex flex-col gap-6">
      <PageTitle
        title="Email lists"
        intro="Groups you can send a letter or newsletter to, apart from “All subscribers”: unit coordinators, a planning committee, freshers from a sign-up sheet. Anyone who unsubscribed is always left out of a send, even if they’re on a list."
      />
      {sp.done === 'deleted' && <Notice>List deleted. You can restore it from Recently deleted for 30 days.</Notice>}
      {sp.error && <Notice tone="warn" title="Nothing was deleted">{sp.error}</Notice>}
      {res?.error && <Notice tone="warn" title="Lists couldn’t be loaded">{res.error.message}. Run the migrations in SETUP.md §4 (0003 and 0004).</Notice>}

      <div className="grid gap-4 expanded:grid-cols-2 expanded:items-start">
        <NewList disabled={!sb} />
        {lists.length >= 2 && <CombineLists lists={lists} disabled={!sb} />}
      </div>

      {!rows.length ? (
        <Empty>No lists yet. Make one with “New list”, or import a CSV on the Subscribers page.</Empty>
      ) : (
        <>
        <ul className="flex flex-col gap-2 min-[40rem]:hidden">
          {rows.map((l) => (
            <li key={l.id}>
              <Link href={`/backoffice/lists/${l.id}`} className="flex min-h-12 flex-col rounded-xl border border-outline-variant bg-surface p-4">
                <span className="break-words font-semibold text-primary">{l.name}</span>
                <span className="text-body-sm text-on-surface-variant">{l.audience_members[0]?.count ?? 0} people · {l.kind === 'imported' ? 'imported from a CSV' : 'made here'} · {when(l.created_at)}</span>
              </Link>
            </li>
          ))}
        </ul>
        <div className="hidden overflow-x-auto rounded-xl border border-outline-variant bg-surface min-[40rem]:block">
          <table className="w-full text-left text-body-md">
            <thead>
              <tr className="border-b border-outline-variant text-on-surface-variant">
                {['List', 'People', 'Made', 'By'].map((h) => <th key={h} className="p-3 font-semibold">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((l) => (
                <tr key={l.id} className="border-b border-outline-variant last:border-0">
                  <td className="p-3">
                    <Link href={`/backoffice/lists/${l.id}`} className="font-semibold text-primary">{l.name}</Link>
                    <span className="block text-body-sm text-on-surface-variant">{l.kind === 'imported' ? 'Imported from a CSV' : 'Made here'}</span>
                  </td>
                  <td className="p-3 tabular-nums">{l.audience_members[0]?.count ?? 0}</td>
                  <td className="p-3 whitespace-nowrap">{when(l.created_at)}</td>
                  <td className="p-3 break-all text-on-surface-variant">{l.created_by ?? '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}

      {gone.length > 0 && (
        <details className="rounded-2xl border border-outline-variant">
          <summary className="flex min-h-12 cursor-pointer items-center px-4 text-title-sm font-semibold">Recently deleted ({gone.length})</summary>
          <ul className="flex flex-col divide-y divide-outline-variant">
            {gone.map((g) => (
              <li key={g.id} className="flex flex-col gap-2 px-4 py-3 min-[40rem]:flex-row min-[40rem]:items-center">
                <div className="min-w-0 flex-1">
                  <p className="break-words font-semibold">{g.name}</p>
                  <p className="text-body-sm text-on-surface-variant">Deleted{g.deleted_by ? ` by ${g.deleted_by}` : ''} · restore until {restoreUntil(g.deleted_at)}</p>
                </div>
                <form action={restoreList.bind(null, g.id)}><AdminButton variant="outlined" icon="restore">Restore</AdminButton></form>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
