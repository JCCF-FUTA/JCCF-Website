import { draftMode } from 'next/headers';
import { redirect } from 'next/navigation';
import { Icon } from '@/components/ui/Icon';

async function exitPreview() {
  'use server';
  (await draftMode()).disable();
  redirect('/backoffice/settings');
}

/** While an executive previews Settings drafts: say so on every page, with a way out. Nobody else sees it. */
export async function PreviewBanner() {
  if (!(await draftMode()).isEnabled) return null;
  return (
    <aside role="status" className="fixed inset-x-0 bottom-0 z-50 border-t border-outline-variant bg-tertiary-container text-on-tertiary-container">
      <div className="container-page flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
        <p className="flex flex-1 items-center gap-2 text-body-md"><Icon name="visibility" size={20} /> <span><strong>Preview.</strong> You’re seeing unpublished drafts. Visitors still see the published site.</span></p>
        <form action={exitPreview}>
          <button className="state-layer inline-flex h-10 items-center gap-1.5 rounded-full bg-tertiary px-4 text-label-lg font-semibold text-on-tertiary">Exit preview</button>
        </form>
      </div>
    </aside>
  );
}
