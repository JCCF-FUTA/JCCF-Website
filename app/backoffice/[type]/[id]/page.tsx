import { notFound } from 'next/navigation';
import { EDITABLE } from '@/lib/admin-content/specs';
import { toRaw } from '@/lib/admin-content/values';
import { integrations } from '@/lib/integrations';
import { ConfirmButton } from '../../ConfirmButton';
import { isAdvancedKey } from '@/lib/admin/permissions';
import { requireAdmin, requireExecutive } from '../../guard';
import { AdminButton, Notice, PageTitle, Panel } from '../../ui';
import { deleteDoc } from '../actions';
import { getDoc, specFor } from '../data';
import { DocForm } from '../DocForm';

export default async function EditDocPage({ params, searchParams }: { params: Promise<{ type: string; id: string }>; searchParams: Promise<{ error?: string }> }) {
  await requireExecutive();
  const { type, id } = await params;
  const spec = specFor(type);
  // Settings → Advanced (programme types, units, advisers & patrons): admins only.
  if (isAdvancedKey(type)) await requireAdmin();
  if (!spec || !(EDITABLE as readonly string[]).includes(type)) notFound();
  const [doc, { error }] = await Promise.all([getDoc(spec, decodeURIComponent(id)), searchParams]);
  if (!doc) notFound();
  const { raw, studioOnly } = toRaw(spec, doc, 'form');
  const title = String(doc[spec.titleField] ?? spec.label);
  const site = spec.site?.(doc);
  return (
    <div className="flex flex-col gap-6">
      <PageTitle
        title={title}
        intro="Changes show on the website within a minute."
        actions={site && <AdminButton href={site} icon="open_in_new" variant="outlined" external>On site</AdminButton>}
      />
      {error && <Notice tone="warn">{error}</Notice>}
      {Boolean(doc.hasDraft) && (
        <Notice tone="warn" title="Someone has unpublished changes in the Studio">
          Saving here publishes what you see on this page; the Studio draft stays as a draft. Open it in the Studio to publish or discard it.
        </Notice>
      )}
      <DocForm specKey={type} id={doc._id} raw={raw} studioOnly={studioOnly} canSave={integrations.sanityWrite} />
      <Panel title={`Delete this ${spec.label.toLowerCase()}`}>
        <p className="mb-3 text-body-md text-on-surface-variant">It disappears from the website. A copy is kept: you can bring it back from Settings → History.</p>
        <form action={deleteDoc}>
          <input type="hidden" name="key" value={type} />
          <input type="hidden" name="_id" value={doc._id} />
          <ConfirmButton question={`Delete “${title}” from the website?`} icon="delete" className="border border-error text-error">Delete {spec.label.toLowerCase()}</ConfirmButton>
        </form>
      </Panel>
    </div>
  );
}
