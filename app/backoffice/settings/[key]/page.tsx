import { notFound } from 'next/navigation';
import { settingsFor } from '@/lib/admin-content/settings-specs';
import { toRaw } from '@/lib/admin-content/values';
import { integrations } from '@/lib/integrations';
import { sanityWriteClient } from '@/lib/sanity/write';
import { DocForm } from '../../[type]/DocForm';
import { requireExecutive } from '../../guard';
import { AdminButton, Notice, PageTitle } from '../../ui';
import { discardDraft, saveSettings } from '../actions';

export const dynamic = 'force-dynamic';

const day = (iso?: string) => (iso ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso)) : '');

/** Settings → Website, Give page or Join guide: every field, with Save draft, Preview and Publish. */
export default async function SettingsDocPage({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ published?: string; discarded?: string; warn?: string }> }) {
  await requireExecutive();
  const [{ key }, sp] = await Promise.all([params, searchParams]);
  const spec = settingsFor(key);
  if (!spec) notFound();
  const client = sanityWriteClient();
  const hasRef = spec.fields.some((f) => f.kind === 'ref');
  const [published, draft, programmes] = client
    ? await Promise.all([
        client.getDocument(spec.docId),
        client.getDocument(`drafts.${spec.docId}`),
        hasRef ? client.fetch<{ _id: string; title: string; start?: string }[]>(`*[_type == "programme" && !(_id in path("drafts.**")) && hidden != true] | order(start desc)[0...80]{ _id, title, start }`) : Promise.resolve([]),
      ])
    : [null, null, []];
  const { raw, studioOnly } = toRaw(spec, (draft ?? published ?? {}) as Record<string, unknown>, 'form');

  return (
    <div className="flex flex-col gap-6">
      <PageTitle title={spec.label} intro={spec.intro} actions={<AdminButton href={spec.previewPath} icon="open_in_new" variant="outlined" external>On site</AdminButton>} />
      {!client && <Notice tone="warn" title="Sanity isn’t connected">Editing needs <code>SANITY_API_WRITE_TOKEN</code>. The site shows its built-in content until then.</Notice>}
      {sp.published && <Notice title="Published">It shows on the website within a minute. Changed your mind? Undo it in History.</Notice>}
      {sp.warn && <Notice tone="warn">{sp.warn}</Notice>}
      {sp.discarded && <Notice>The draft was thrown away. This is what’s on the website.</Notice>}
      {draft && (
        <Notice tone="warn" title={`Unpublished draft${draft._updatedAt ? ` from ${day(String(draft._updatedAt))}` : ''}`}>
          <span className="flex flex-col gap-2">
            The form below shows the draft, not what’s on the website. Publish it, or throw it away.
            <form action={discardDraft}>
              <input type="hidden" name="key" value={key} />
              <button className="inline-flex min-h-10 items-center font-semibold underline">Discard the draft</button>
            </form>
          </span>
        </Notice>
      )}
      <DocForm
        specKey={key} raw={raw} studioOnly={studioOnly} canSave={integrations.sanityWrite}
        refOptions={{ featuredProgramme: programmes.map((p) => ({ value: p._id, title: `${p.title}${p.start ? ` · ${day(p.start)}` : ''}` })) }}
        settingsAction={saveSettings.bind(null, key)}
      />
    </div>
  );
}
