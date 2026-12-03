import Link from 'next/link';
import { Icon } from '@/components/ui/Icon';
import { integrations } from '@/lib/integrations';
import { ACCESS, requireRole } from '../../guard';
import { Notice, PageTitle } from '../../ui';
import { FellowshipForm } from '../FellowshipForm';
import { adminFellowships } from '../data';

export default async function NewFellowshipPage() {
  await requireRole(ACCESS.fellowships);
  const { editable, needsImport } = integrations.sanityWrite ? await adminFellowships() : { editable: false, needsImport: false };
  return (
    <div>
      <Link href="/backoffice/fellowships" className="mb-4 inline-flex h-10 items-center gap-1 text-label-lg font-semibold text-primary"><Icon name="arrow_back" size={20} /> Fellowships</Link>
      <PageTitle title="Add a fellowship" intro="Only the name is required. Fill in what the fellowship has confirmed; you can come back for the rest." />
      {!integrations.sanityWrite && <Notice tone="warn" className="mb-6">Saving is off until Sanity and <code>SANITY_API_WRITE_TOKEN</code> are set up (see the README). You can look over the form now.</Notice>}
      {needsImport && <Notice tone="warn" className="mb-6">First copy the current directory into Sanity from the <Link href="/backoffice/fellowships" className="font-semibold underline">Fellowships page</Link>. Otherwise the website would show only the new fellowship.</Notice>}
      <FellowshipForm canSave={editable} />
    </div>
  );
}
