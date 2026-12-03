import { notFound } from 'next/navigation';
import { normaliseDraft } from '@/lib/newsletter/content';
import { integrations } from '@/lib/integrations';
import { requireExecutive } from '../../guard';
import { EditorScreen } from '../editor/EditorScreen';

/** Preview mode only (npm run dev without Supabase): try the editor; nothing is saved or sent. */
export default async function PreviewEditorPage() {
  const admin = await requireExecutive();
  if (!admin.preview) notFound();
  return <EditorScreen id={null} initial={normaliseDraft({})} initialTested={false} canUpload={integrations.cloudinaryUpload} />;
}
