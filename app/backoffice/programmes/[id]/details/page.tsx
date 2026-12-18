import { notFound } from 'next/navigation';
import { toRaw } from '@/lib/admin-content/values';
import { integrations } from '@/lib/integrations';
import { requireExecutive } from '../../../guard';
import { AdminButton, PageTitle } from '../../../ui';
import { getDoc, specFor } from '../../../[type]/data';
import { DocForm } from '../../../[type]/DocForm';

/** Everything else about a programme: the full write-up, recap, recording, reminders, featured, map… */
export default async function ProgrammeDetails({ params }: { params: Promise<{ id: string }> }) {
  await requireExecutive();
  const { id } = await params;
  const spec = specFor('programmes')!;
  const doc = await getDoc(spec, decodeURIComponent(id));
  if (!doc) notFound();
  const { raw, studioOnly } = toRaw(spec, doc, 'form');
  return (
    <div className="flex flex-col gap-6">
      <PageTitle title={`More details: ${String(doc.title ?? '')}`} intro="The full write-up, the recap and recording after it ends, the map, the countdown and the reminder emails." actions={<AdminButton href={`/backoffice/programmes/${doc._id}`} icon="arrow_back" variant="outlined">Back to the programme</AdminButton>} />
      <DocForm specKey="programmes" id={doc._id} raw={raw} studioOnly={studioOnly} canSave={integrations.sanityWrite} />
    </div>
  );
}
