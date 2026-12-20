import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireExecutive } from '../../guard';
import { AdminButton, Notice, PageTitle } from '../../ui';
import { FellowshipForm } from '../FellowshipForm';
import { adminFellowship } from '../data';

export default async function EditFellowshipPage({ params }: { params: Promise<{ slug: string }> }) {
  await requireExecutive();
  const { slug } = await params;
  const { f, editable } = await adminFellowship(slug);
  if (!f) notFound();

  return (
    <div>
      <PageTitle
        title={f.shortName ?? f.name}
        intro={f.shortName ? f.name : undefined}
        actions={f.status !== 'inactive' && <AdminButton href={`/fellowships/${slug}`} icon="open_in_new" variant="outlined" external>View on site</AdminButton>}
      />
      {!editable && (
        <Notice tone="warn" className="mb-6">
          Read-only: this is what the website shows. To edit it here, connect Sanity with <code>SANITY_API_WRITE_TOKEN</code> and copy the directory in from the <Link href="/backoffice/fellowships" className="font-semibold underline">Fellowships page</Link>.
        </Notice>
      )}
      <FellowshipForm f={f} canSave={editable} />
      {editable && (
        <p className="mt-6 max-w-3xl text-bo-small text-bo-ink-muted">
          To take a fellowship off the website, set it to Hidden. Deleting for good is done in the{' '}
          <a href={`/studio/structure/fellowship;${f._id}`} className="font-semibold text-bo-brand-strong underline">Studio</a>.
        </p>
      )}
    </div>
  );
}
