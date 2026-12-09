import { integrations } from '@/lib/integrations';
import { requireExecutive } from '../../guard';
import { AdminButton, Notice, PageTitle } from '../../ui';
import { ImportLeadership } from './ImportLeadership';

/** Executive generations from a spreadsheet (and their photos): preview grouped by generation, then confirm. */
export default async function LeadershipImportPage() {
  await requireExecutive();
  return (
    <div>
      <PageTitle
        title="Import executives"
        intro="Add or update the officers of any generation from an .xlsx or .csv sheet. Missing generations are created. Nothing is deleted, and which generation is current is only changed in Studio."
        actions={<AdminButton href="/backoffice/leadership" variant="outlined" icon="arrow_back">All generations</AdminButton>}
      />
      {!integrations.sanityWrite && (
        <Notice tone="warn" title="Read-only for now" className="mb-6">
          Add <code>SANITY_API_WRITE_TOKEN</code> in Vercel (server only, never NEXT_PUBLIC_) to import here.
        </Notice>
      )}
      <ImportLeadership disabled={!integrations.sanityWrite} />
    </div>
  );
}
