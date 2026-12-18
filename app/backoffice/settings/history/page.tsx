import { listVersions, undoable } from '@/lib/admin-content/versions';
import { ConfirmButton } from '../../ConfirmButton';
import { requireExecutive } from '../../guard';
import { Empty, Notice, PageTitle, Panel, StatusPill } from '../../ui';
import { undoVersion } from '../actions';

export const dynamic = 'force-dynamic';

const when = (iso: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso));

/** Settings → History: every publish from the backoffice, newest first, with Undo on the last one of each. */
export default async function HistoryPage({ searchParams }: { searchParams: Promise<{ undone?: string; error?: string }> }) {
  const { sb } = await requireExecutive();
  const sp = await searchParams;
  const { list, error } = sb ? await listVersions(sb) : { list: [], error: undefined };
  const canUndo = undoable(list);

  return (
    <div className="flex flex-col gap-6">
      <PageTitle title="History" intro="Every publish and delete from Settings and the content lists, newest first. Undo puts a page back as it was just before its last publish, or brings back something deleted." />
      {sp.undone && <Notice title="Undone">{sp.undone} is back as it was. The website updates within a minute.</Notice>}
      {sp.error && <Notice tone="warn" title="That didn’t work">{sp.error}</Notice>}
      {!sb && <Notice tone="warn" title="Supabase isn’t connected">The history is kept in the database.</Notice>}
      {error && <Notice tone="warn" title="History isn’t set up yet">Run <code>supabase/migrations/0017_content_versions.sql</code> in the Supabase SQL editor. ({error})</Notice>}
      <Panel title="Publishes">
        {list.length === 0 ? <Empty>Nothing has been published from here yet.</Empty> : (
          <ul className="flex flex-col divide-y divide-outline-variant">
            {list.map((v) => {
              const deleted = v.after === null && v.before !== null;
              const isUndo = v.label.endsWith(' (undo)');
              const undo = canUndo.has(v.id) && v.before !== null;
              return (
                <li key={v.id} className="flex flex-col gap-2 py-3 medium:flex-row medium:items-center medium:gap-4">
                  <div className="flex flex-1 flex-col gap-0.5">
                    <span className="font-semibold">{isUndo ? `Undid a change to ${v.label.slice(0, -7)}` : `${deleted ? 'Deleted' : 'Published'} ${v.label}`}</span>
                    <span className="text-body-sm text-on-surface-variant">{when(v.created_at)} · {v.actor}</span>
                  </div>
                  {v.undone_at ? (
                    isUndo ? null : <StatusPill tone="off">Undone{v.undone_by ? ` by ${v.undone_by}` : ''}</StatusPill>
                  ) : undo ? (
                    <form action={undoVersion}>
                      <input type="hidden" name="id" value={v.id} />
                      <ConfirmButton question={deleted ? `Bring back ${v.label}?` : `Put ${v.label} back as it was before this publish?`} icon={deleted ? 'unarchive' : 'undo'} className="border border-outline-variant">
                        {deleted ? 'Bring it back' : 'Undo this publish'}
                      </ConfirmButton>
                    </form>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}
