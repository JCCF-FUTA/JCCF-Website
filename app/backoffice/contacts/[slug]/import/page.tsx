import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cloudinaryConfig } from '@/lib/cloudinary';
import { listBySlug, loadContext, type ListContext } from '@/lib/lists/data';
import { fellowshipRefs } from '@/lib/lists/fellowships';
import { ruleFor } from '@/lib/lists/rules';
import { requireExecutive } from '../../../guard';
import { Notice, PageTitle } from '../../../ui';
import { ImportWizard } from './ImportWizard';

/** Import a spreadsheet into one list: upload, check columns, review, done. */
export default async function ListImportPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { sb } = await requireExecutive();
  const rule = ruleFor(slug);
  if (!rule) notFound();
  let ctx: ListContext | null = null;
  let problem = '';
  if (sb) {
    try {
      ctx = await loadContext(sb, await fellowshipRefs());
    } catch (e) {
      problem = (e as Error).message;
    }
  }
  const list = ctx ? listBySlug(ctx, slug) : null;
  if (ctx && !list) notFound();
  return (
    <div className="flex flex-col gap-6">
      <PageTitle title={`Import into ${list?.name ?? 'this list'}`}
        intro={<>Add people from an Excel (.xlsx) or CSV file. Nothing is saved until the last step, and nobody already on the list is replaced unless you choose it. <Link href={`/backoffice/contacts/${slug}`} className="font-semibold text-bo-brand-strong">Back to the list</Link></>} />
      {!sb && <Notice title="Supabase isn’t connected">Importing needs Supabase and migration 0009 (SETUP.md §4).</Notice>}
      {problem && <Notice tone="warn" title="The list couldn’t be loaded">{problem}. Run migration 0009 in Supabase (SETUP.md §4).</Notice>}
      {ctx && list && (
        <ImportWizard slug={slug} listName={list.name} rule={rule}
          ctx={{ sessions: ctx.sessions, fellowships: ctx.fellowships, aliases: ctx.aliases, offices: ctx.offices, units: ctx.units }}
          photos={rule.photos === true && !!cloudinaryConfig()} />
      )}
    </div>
  );
}
