import { integrations } from '@/lib/integrations';
import { requireExecutive } from '../guard';
import { AdminButton, Empty, Notice, PageTitle, StatusPill } from '../ui';
import { adminFellowships, type AdminFellowship } from './data';
import { ImportButton } from './ImportButton';
import { ImportPanel } from '../ImportPanel';

function gaps(f: AdminFellowship) {
  const out: string[] = [];
  if (!f.meetings?.length || f.placeholder) out.push('meeting times');
  if (!f.phone && !f.email && !f.whatsapp) out.push('contact');
  if (!f.logoUrl) out.push('logo');
  if (!f.photos?.length && !f.mainPhotoUrl) out.push('photos');
  return out;
}

export default async function FellowshipsAdminPage({ searchParams }: { searchParams: Promise<{ saved?: string; imported?: string }> }) {
  await requireExecutive();
  const [{ list, editable, needsImport, error }, { saved, imported }] = await Promise.all([adminFellowships(), searchParams]);
  const complete = list.filter((f) => !gaps(f).length).length;

  return (
    <div>
      <PageTitle
        title="Fellowships"
        intro={`${list.length} on the directory · ${complete} with everything filled in. Changes show on the website within a few seconds.`}
        actions={!needsImport && <AdminButton href="/backoffice/fellowships/new" icon="add">Add fellowship</AdminButton>}
      />

      {saved && <p role="status" className="mb-6 flex items-center gap-2 rounded-bo-sm bg-bo-success-tint p-3 text-bo-body text-bo-success">Saved {saved}. It’s live on the website.</p>}
      {imported && <p role="status" className="mb-6 flex items-center gap-2 rounded-bo-sm bg-bo-success-tint p-3 text-bo-body text-bo-success">Copied {imported} fellowships into Sanity. You can edit them here now.</p>}
      {needsImport && (
        <section className="mb-6 flex flex-col gap-3 rounded-bo-xl border border-bo-line bg-bo-surface p-5 medium:p-6">
          <h2 className="text-bo-title font-semibold">One step before you can edit</h2>
          <p className="max-w-[70ch] text-bo-body text-bo-ink-muted">
            Sanity is connected but has no fellowships yet, so the website is still showing <code>content/fellowships.csv</code>.
            Copy that list into Sanity once, with the logos and photos, and every fellowship becomes editable here.
            Meeting times that haven’t been confirmed are left out, so those fellowships will show “times not confirmed yet” until you add them.
          </p>
          <ImportButton count={list.length} />
        </section>
      )}
      {editable && !needsImport && <div className="mb-6"><ImportPanel specKey="fellowships" /></div>}
      {!editable && !needsImport && (
        <Notice tone="warn" title="Read-only for now" className="mb-6">
          {error
            ? <>Sanity didn’t answer ({error}). Showing what the website shows.</>
            : !integrations.sanity
              ? <>This list comes from <code>content/fellowships.csv</code>. To add and edit fellowships here, connect Sanity and add <code>SANITY_API_WRITE_TOKEN</code> (see the README). Until then, edit the CSV file.</>
              : <>Add <code>SANITY_API_WRITE_TOKEN</code> to edit fellowships here (Sanity → API → Tokens, Editor). Until then, edit them in the Studio.</>}
        </Notice>
      )}

      {!list.length ? <Empty>No fellowships yet. Add the first one.</Empty> : (
        <ul className="flex flex-col divide-y divide-bo-line overflow-hidden rounded-bo-xl border border-bo-line bg-bo-surface">
          {list.map((f) => {
            const missing = gaps(f);
            return (
              <li key={f._id || f.slug} className="flex flex-col gap-3 p-4 medium:flex-row medium:items-center medium:gap-4">
                <div className="flex min-w-0 flex-1 items-center gap-4">
                  <span data-bo="" data-theme="light" className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-bo-pill border border-bo-line bg-bo-surface text-bo-caption font-bold text-bo-ink-muted">
                    {f.logoUrl
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={f.logoUrl} alt="" className="size-full object-contain p-0.5" />
                      : (f.shortName ?? f.name).slice(0, 4)}
                  </span>
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{f.shortName ?? f.name}</span>
                      {f.status === 'inactive' && <StatusPill tone="off">Hidden</StatusPill>}
                      {f.type === 'group' && <StatusPill tone="neutral">Group</StatusPill>}
                    </p>
                    {f.shortName && <p className="truncate text-bo-body text-bo-ink-muted">{f.name}</p>}
                    {missing.length > 0 && <p className="mt-1 text-bo-small text-bo-warning">Missing: {missing.join(', ')}</p>}
                  </div>
                </div>
                <div className="flex shrink-0 gap-2">
                  {f.slug && <AdminButton href={`/backoffice/fellowships/${f.slug}`} icon={editable ? 'edit' : 'visibility'} variant="outlined">{editable ? 'Edit' : 'View'}</AdminButton>}
                  {f.slug && f.status !== 'inactive' && <AdminButton href={`/fellowships/${f.slug}`} icon="open_in_new" variant="text" external>On site</AdminButton>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
