import { notFound } from 'next/navigation';
import { EDITABLE } from '@/lib/admin-content/specs';
import { integrations } from '@/lib/integrations';
import { isAdvancedKey } from '@/lib/admin/permissions';
import { requireAdmin, requireExecutive } from '../../guard';
import { PageTitle } from '../../ui';
import { specFor } from '../data';
import { DocForm } from '../DocForm';

export default async function NewDocPage({ params }: { params: Promise<{ type: string }> }) {
  await requireExecutive();
  const { type } = await params;
  const spec = specFor(type);
  // Settings → Advanced (programme types, units, advisers & patrons): admins only.
  if (isAdvancedKey(type)) await requireAdmin();
  if (!spec || !(EDITABLE as readonly string[]).includes(type)) notFound();
  return (
    <div className="flex flex-col gap-6">
      <PageTitle title={`Add ${spec.label.toLowerCase()}`} intro="Fields marked * are needed. It shows on the website within a minute of publishing." />
      <DocForm specKey={type} raw={{}} studioOnly={{}} canSave={integrations.sanityWrite} />
    </div>
  );
}
