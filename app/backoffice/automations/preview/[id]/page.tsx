import { previewMessage } from '@/lib/automations/preview';
import { requireExecutive } from '../../../guard';
import { AdminButton, Notice, PageTitle } from '../../../ui';

/** One planned automatic email, as a member would see it (greeted as a sample reader, "Tolu"). */
export default async function AutomationPreview({ params }: { params: Promise<{ id: string }> }) {
  const { sb } = await requireExecutive();
  const { id } = await params;
  const res = sb ? await previewMessage(sb, Number(id)) : { error: 'Supabase isn’t connected.' };
  return (
    <div className="flex flex-col gap-6">
      <PageTitle
        title={'error' in res ? 'Preview' : res.subject}
        intro="As it would look on its own, greeting a sample reader. On the day, someone with several emails gets them combined into one."
        actions={<AdminButton href="/backoffice/automations#upcoming" variant="outlined" icon="arrow_back">Automatic emails</AdminButton>}
      />
      {'error' in res ? <Notice tone="warn" title="No preview">{res.error}</Notice> : (
        <iframe title="Email preview" srcDoc={res.html} sandbox="" data-bo="" data-theme="light" className="h-[80svh] w-full max-w-[40rem] rounded-bo-md border border-bo-line bg-bo-surface" />
      )}
    </div>
  );
}
