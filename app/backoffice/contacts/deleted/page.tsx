import { loadContext } from '@/lib/lists/data';
import { KEEP_DAYS, recentlyDeleted, type DeletedPerson } from '@/lib/lists/delete';
import { fellowshipRefs } from '@/lib/lists/fellowships';
import { requireExecutive } from '../../guard';
import { Notice, PageTitle } from '../../ui';
import { DeletedList } from './DeletedList';

/** Recently deleted: people deleted in the last 30 days, with who deleted them and when they go for good. */
export default async function RecentlyDeletedPage() {
  const { sb } = await requireExecutive();
  let people: DeletedPerson[] = [];
  let problem = '';
  if (sb) {
    try {
      people = await recentlyDeleted(sb, await loadContext(sb, await fellowshipRefs()));
    } catch (e) {
      problem = (e as Error).message;
    }
  }
  return (
    <div className="flex flex-col gap-6">
      <PageTitle title="Recently deleted"
        intro={`People deleted from the contact lists stay here for ${KEEP_DAYS} days. Restore puts them back on the same lists and seats. After ${KEEP_DAYS} days they are deleted for good, with their photos.`} />
      {problem && <Notice tone="warn" title="Recently deleted couldn’t be loaded">{problem}. Run migration 0009 in Supabase (SETUP.md §4).</Notice>}
      {!problem && <DeletedList people={people} />}
    </div>
  );
}
