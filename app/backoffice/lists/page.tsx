import Link from 'next/link';
import { LIST_KINDS } from '@/lib/newsletter/lists';
import { requireExecutive, when } from '../guard';
import { Empty, Notice, PageTitle } from '../ui';
import { CombineLists, NewList } from './ListForms';

type Row = { id: string; name: string; kind: string; created_by: string | null; created_at: string; audience_members: { count: number }[] };

/** Every email list: make one, combine some, open one to see and change who's on it. */
export default async function ListsPage() {
  const { sb } = await requireExecutive();
  const res = sb ? await sb.from('audiences').select('id, name, kind, created_by, created_at, audience_members(count)').in('kind', [...LIST_KINDS]).order('created_at', { ascending: false }) : null;
  const rows = (res?.data ?? []) as Row[];
  const lists = rows.map((l) => ({ id: l.id, name: l.name, count: l.audience_members[0]?.count ?? 0 }));

  return (
    <div className="flex flex-col gap-6">
      <PageTitle
        title="Email lists"
        intro="Groups you can send a letter or newsletter to, apart from “All subscribers”: unit coordinators, a planning committee, freshers from a sign-up sheet. Anyone who unsubscribed is always left out of a send, even if they’re on a list."
      />
      {res?.error && <Notice tone="warn" title="Lists couldn’t be loaded">{res.error.message}. Run the migrations in SETUP.md §4 (0003 and 0004).</Notice>}

      <div className="grid gap-4 expanded:grid-cols-2 expanded:items-start">
        <NewList disabled={!sb} />
        {lists.length >= 2 && <CombineLists lists={lists} disabled={!sb} />}
      </div>

      {!rows.length ? (
        <Empty>No lists yet. Make one with “New list”, or import a CSV on the Subscribers page.</Empty>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-outline-variant bg-surface">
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
      )}
    </div>
  );
}
