import { notFound } from 'next/navigation';
import { integrations } from '@/lib/integrations';
import { ConfirmButton } from '../../ConfirmButton';
import { requireExecutive } from '../../guard';
import { AdminButton, PageTitle, Panel } from '../../ui';
import { deleteSermon } from '../actions';
import { adminSermon, programmeOptions } from '../data';
import { SermonForm } from '../SermonForm';

export default async function EditSermonPage({ params }: { params: Promise<{ id: string }> }) {
  await requireExecutive();
  const { id } = await params;
  const [s, programmes] = await Promise.all([adminSermon(decodeURIComponent(id)), programmeOptions()]);
  if (!s) notFound();
  return (
    <div className="flex flex-col gap-6">
      <PageTitle
        title={s.title}
        intro="Changes show on the website within a minute."
        actions={s.slug && <AdminButton href={`/media/${s.slug}`} icon="open_in_new" variant="outlined" external>On site</AdminButton>}
      />
      <SermonForm s={s} programmes={programmes} canSave={integrations.sanityWrite} />
      <Panel title="Delete this sermon">
        <p className="mb-3 text-body-md text-on-surface-variant">It disappears from the website. The audio file stays on Cloudinary.</p>
        <form action={deleteSermon}>
          <input type="hidden" name="_id" value={s._id} />
          <ConfirmButton question={`Delete “${s.title}” from the website?`} icon="delete" className="border border-error text-error">Delete sermon</ConfirmButton>
        </form>
      </Panel>
    </div>
  );
}
