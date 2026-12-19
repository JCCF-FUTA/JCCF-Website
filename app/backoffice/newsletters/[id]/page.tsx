import { notFound } from 'next/navigation';
import { integrations } from '@/lib/integrations';
import { normaliseDraft } from '@/lib/newsletter/content';
import { draftHash } from '@/lib/newsletter/hash';
import { contactListOptions } from '@/lib/contacts/audience';
import { LIST_KINDS } from '@/lib/newsletter/lists';
import { canRestore } from '@/lib/soft-delete';
import { requireExecutive, when } from '../../guard';
import { AdminButton, Notice, PageTitle } from '../../ui';
import { restoreDraft } from '../actions';
import { Budget } from '../Budget';
import { subscriberCounts } from '../data';
import { EditorScreen } from '../editor/EditorScreen';
import { CampaignDetail, type CampaignRow, type DetailSearch } from './CampaignDetail';
import { withoutDeleted } from '@/lib/soft-delete';

/** One campaign: the editor while it's a draft, then its sending progress and what went out. */
export default async function CampaignPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<DetailSearch> }) {
  const { id } = await params;
  const { sb } = await requireExecutive();
  if (!sb || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { data: c, error } = await sb.from('campaigns').select('*').eq('id', id).maybeSingle();
  if (error) return <Notice tone="warn" title="This message couldn’t be loaded">{error.message}</Notice>;
  if (!c) notFound();
  if (c.deleted_at) {
    return (
      <div className="flex flex-col gap-4">
        <PageTitle title={String(c.subject ?? '').trim() || 'Untitled message'} />
        <Notice tone="warn" title="This draft was deleted">
          {canRestore(c.deleted_at)
            ? <>Deleted {when(c.deleted_at)}{c.deleted_by ? ` by ${c.deleted_by}` : ''}. Restore it to keep writing.</>
            : <>Deleted {when(c.deleted_at)}, more than 30 days ago. It’s kept for the record but can no longer be restored here.</>}
        </Notice>
        {canRestore(c.deleted_at) && <form action={restoreDraft.bind(null, c.id)}><AdminButton icon="restore_from_trash">Restore draft</AdminButton></form>}
      </div>
    );
  }

  if (c.status !== 'draft' && c.status !== 'test_sent') return <CampaignDetail c={c as CampaignRow} sb={sb} search={await searchParams} />;

  const draft = normaliseDraft(c);
  const [{ total }, contactLists, aud] = await Promise.all([
    subscriberCounts(sb),
    contactListOptions(sb),
    withoutDeleted((alive) => { const q = sb.from('audiences').select('id, name, audience_members(count)').in('kind', [...LIST_KINDS]); return (alive ? q.is('deleted_at', null) : q).order('created_at', { ascending: false }); }),
  ]);
  const lists = ((aud.data ?? []) as { id: string; name: string; audience_members: { count: number }[] }[])
    .map((l) => ({ id: l.id, name: l.name, count: l.audience_members[0]?.count ?? 0 }));
  return (
    <EditorScreen
      id={c.id}
      initial={draft}
      initialTested={!!c.test_hash && c.test_hash === draftHash(draft)}
      canUpload={integrations.cloudinaryUpload}
      canSend={integrations.brevo}
      lists={lists}
      contactLists={contactLists}
      subscribers={total}
      budget={<Budget sb={sb} />}
    />
  );
}
