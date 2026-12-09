import { integrations } from '@/lib/integrations';
import { requireExecutive } from '../../guard';
import { Notice, PageTitle } from '../../ui';
import { programmeOptions } from '../data';
import { SermonForm } from '../SermonForm';

export default async function NewSermonPage() {
  await requireExecutive();
  const programmes = await programmeOptions();
  return (
    <div>
      <PageTitle title="Add a sermon" intro="Title, date and a YouTube link or the audio are enough. Everything else is optional." />
      {!integrations.sanityWrite && <Notice tone="warn" className="mb-6">Saving is off until Sanity and <code>SANITY_API_WRITE_TOKEN</code> are set up (see the README). You can look over the form now.</Notice>}
      {!integrations.cloudinaryUpload && <Notice tone="warn" className="mb-6">Audio upload needs Cloudinary (<code>NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME</code>, <code>CLOUDINARY_API_KEY</code>, <code>CLOUDINARY_API_SECRET</code>). Until then, paste an audio link.</Notice>}
      <SermonForm programmes={programmes} canSave={integrations.sanityWrite} />
    </div>
  );
}
