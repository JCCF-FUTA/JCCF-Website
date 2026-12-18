import EditDocPage from '../../../[type]/[id]/page';

export default async function EditUnitPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  return EditDocPage({ params: Promise.resolve({ type: 'units', id }), searchParams });
}
