import { notFound } from 'next/navigation';
import { integrations } from '@/lib/integrations';
import { normaliseDraft } from '@/lib/newsletter/content';
import { draftHash } from '@/lib/newsletter/hash';
import { requireExecutive } from '../../guard';
import { Notice } from '../../ui';
import { EditorScreen } from '../editor/EditorScreen';

export default async function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { sb } = await requireExecutive();
  if (!sb || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { data: c, error } = await sb.from('campaigns').select('*').eq('id', id).maybeSingle();
  if (error) return <Notice tone="warn" title="This message couldn’t be loaded">{error.message}</Notice>;
  if (!c) notFound();

  const draft = normaliseDraft(c);
  if (c.status === 'draft' || c.status === 'test_sent') {
    return <EditorScreen id={c.id} initial={draft} initialTested={!!c.test_hash && c.test_hash === draftHash(draft)} canUpload={integrations.cloudinaryUpload} />;
  }
  return <Notice title="This message is no longer a draft">It can’t be edited.</Notice>;
}
