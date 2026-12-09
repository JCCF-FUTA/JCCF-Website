import { integrations } from '@/lib/integrations';
import { ordinal } from '@/lib/leadership/offices';
import { sanityWriteClient } from '@/lib/sanity/write';
import { requireExecutive } from '../guard';
import { AdminButton, Empty, Notice, PageTitle, StatusPill } from '../ui';

type Row = { _id: string; number: number; name?: string; session?: string; isCurrent?: boolean; count: number; photos: number };

/** Every executive generation in Sanity, newest first. Officers are edited in Studio or imported from a sheet. */
export default async function LeadershipAdminPage() {
  await requireExecutive();
  const client = sanityWriteClient();
  let rows: Row[] = [];
  let failed = false;
  if (client) {
    try {
      rows = await client.fetch<Row[]>(`*[_type == "executiveGeneration" && !(_id in path("drafts.**"))] | order(number desc){
        _id, number, name, session, isCurrent, "count": count(members), "photos": count(members[defined(photo.asset)]) }`);
    } catch {
      failed = true;
    }
  }
  return (
    <div>
      <PageTitle
        title="Leadership"
        intro="Every Household Executive generation on the site. The current one is marked in Studio; imports never change it."
        actions={<>
          <AdminButton href="/backoffice/leadership/import" icon="upload">Import from a sheet</AdminButton>
          <AdminButton href="/studio/structure/executiveGeneration" variant="outlined" icon="edit" external>Edit in Studio</AdminButton>
          <AdminButton href="/studio/structure/officeOrder" variant="text" external>Office order</AdminButton>
        </>}
      />
      {!integrations.sanityWrite && <Notice tone="warn" className="mb-6">Add <code>SANITY_API_WRITE_TOKEN</code> in Vercel to see and import generations here.</Notice>}
      {failed && <Notice tone="warn" className="mb-6">Sanity didn’t answer. Try again in a minute.</Notice>}
      {client && !failed && !rows.length && <Empty>No generations yet. Run the leadership migration (SETUP.md), or import a sheet.</Empty>}
      {rows.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-outline-variant bg-surface">
          <table className="w-full min-w-[560px] text-left text-body-md">
            <thead className="bg-surface-container text-label-md font-semibold uppercase text-on-surface-variant">
              <tr><th className="px-4 py-3">Generation</th><th className="px-4 py-3">Name</th><th className="px-4 py-3">Session</th><th className="px-4 py-3">Officers</th><th className="px-4 py-3"><span className="sr-only">Edit</span></th></tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {rows.map((g) => (
                <tr key={g._id}>
                  <td className="px-4 py-3 font-semibold">{ordinal(g.number)} {g.isCurrent && <StatusPill tone="ok">Current</StatusPill>}</td>
                  <td className="px-4 py-3">{g.name || '—'}</td>
                  <td className="px-4 py-3 tabular-nums">{g.session || '—'}</td>
                  <td className="px-4 py-3 tabular-nums">{g.count ?? 0}{g.count ? ` (${g.photos} with photos)` : ''}</td>
                  <td className="px-4 py-3 text-right"><a href={`/studio/structure/executiveGeneration;${g._id}`} className="font-semibold text-primary underline">Edit</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
