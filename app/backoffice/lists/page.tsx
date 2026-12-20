import Link from 'next/link';
import { LIST_KINDS } from '@/lib/newsletter/lists';
import { requireExecutive, when } from '../guard';
import { Empty, Notice, PageTitle } from '../ui';
import { restoreCutoff, restoreUntil, withoutDeleted } from '@/lib/soft-delete';
import { AdminButton } from '../ui';
import { restoreList } from './actions';
import { DataTable } from '@/components/backoffice/ui';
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

      <DataTable<Row>
        label="Email lists"
        rows={rows}
        rowKey={(l) => l.id}
        empty={<Empty>No lists yet. Make one with “New list”, or import a CSV on the Subscribers page.</Empty>}
        columns={[
          {
            key: 'name', header: 'List',
            cell: (l) => (
              <span className="flex min-w-0 flex-col">
                <Link href={`/backoffice/lists/${l.id}`} className="break-words text-bo-body-strong text-bo-ink hover:text-bo-brand-strong hover:underline">{l.name}</Link>
                <span className="text-bo-small text-bo-ink-muted">{l.kind === 'imported' ? 'Imported from a CSV' : 'Made here'}</span>
              </span>
            ),
          },
          { key: 'people', header: 'People', className: 'tabular-nums', cell: (l) => l.audience_members[0]?.count ?? 0 },
          { key: 'made', header: 'Made', className: 'whitespace-nowrap', cell: (l) => when(l.created_at) },
          { key: 'by', header: 'By', className: 'break-all text-bo-ink-muted', hideOnCard: true, cell: (l) => l.created_by ?? '–' },
        ]}
      />

      {gone.length > 0 && (
        <details className="rounded-bo-xl border border-bo-line bg-bo-surface">
          <summary className="flex min-h-12 cursor-pointer items-center px-4 text-bo-body-strong font-semibold">Recently deleted ({gone.length})</summary>
          <ul className="flex flex-col divide-y divide-bo-line">
            {gone.map((g) => (
              <li key={g.id} className="flex flex-col gap-2 px-4 py-3 min-[40rem]:flex-row min-[40rem]:items-center">
                <div className="min-w-0 flex-1">
                  <p className="break-words font-semibold">{g.name}</p>
                  <p className="text-bo-small text-bo-ink-muted">Deleted{g.deleted_by ? ` by ${g.deleted_by}` : ''} · restore until {restoreUntil(g.deleted_at)}</p>
                </div>
                <form action={restoreList.bind(null, g.id)}><AdminButton variant="outlined" icon="restore_from_trash">Restore</AdminButton></form>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
