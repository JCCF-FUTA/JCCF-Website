import Link from 'next/link';
import { Icon } from '@/components/ui/Icon';
import { getLists } from '@/lib/contacts/data';
import type { ListRef } from '@/lib/contacts/import';
import { requireExecutive } from '../../guard';
import { Notice, PageTitle } from '../../ui';
import { ImportFlow } from './ImportFlow';

/** Import people into the contact lists from a spreadsheet. The file is read in the browser; only the rows are sent. */
export default async function ImportPage() {
  const { sb } = await requireExecutive();
  let lists: ListRef[] = [];
  let problem = '';
  if (sb) {
    try { lists = (await getLists(sb)).map((l) => ({ id: l.id, slug: l.slug, name: l.name })); }
    catch (e) { problem = (e as Error).message; }
  }
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href="/backoffice/contacts" className="inline-flex h-10 items-center gap-1 self-start text-label-lg font-semibold text-primary">
          <Icon name="arrow_back" size={20} /> Contact lists
        </Link>
        <PageTitle title="Import from a spreadsheet" intro="Add many people to the contact lists at once. You’ll see every row before anything is saved." />
      </div>
      {!sb && <Notice title="Supabase isn’t connected">Importing needs Supabase and migration 0006 (SETUP.md §4).</Notice>}
      {problem && <Notice tone="warn" title="The lists couldn’t be loaded">{problem}. Run migration 0006 in Supabase (SETUP.md §4).</Notice>}
      {sb && !problem && <ImportFlow lists={lists} />}
    </div>
  );
}
