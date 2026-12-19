import { notFound } from 'next/navigation';
import { adminHref, EDITABLE } from '@/lib/admin-content/specs';
import { imageUrl } from '@/lib/admin-content/values';
import { CATEGORIES } from '@/lib/blog';
import { integrations } from '@/lib/integrations';
import { dataset, projectId } from '@/lib/sanity/env';
import { isPast } from '@/lib/format';
import type { PostCategory } from '@/lib/types';
import { ConfirmButton } from '../ConfirmButton';
import { fieldClass } from '../form-kit';
import { isAdvancedKey } from '@/lib/admin/permissions';
import { requireAdmin, requireExecutive } from '../guard';
import { ImportPanel } from '../ImportPanel';
import { AdminButton, Empty, Notice, PageTitle, StatusPill } from '../ui';
import { copySampleContent, turnIntoNewsletter } from './actions';
import { listDocs, specFor, type AdminDoc } from './data';

const thumbOf = (d: AdminDoc) => {
  for (const k of ['flyer', 'image', 'photo']) {
    const ref = (d[k] as { asset?: { _ref?: string } } | undefined)?.asset?._ref;
    if (ref) return imageUrl(ref, projectId, dataset);
  }
  const first = (d.photos as { asset?: { _ref?: string } }[] | undefined)?.[0]?.asset?._ref;
  return first ? imageUrl(first, projectId, dataset) : null;
};

/** Programmes, Blog, Leaders, Units: every item, with search, Add, Edit, Delete and spreadsheet import/export. */
export default async function ContentListPage({ params, searchParams }: { params: Promise<{ type: string }>; searchParams: Promise<{ q?: string; saved?: string; deleted?: string; error?: string }> }) {
  await requireExecutive();
  const { type } = await params;
  const spec = specFor(type);
  // Settings → Advanced (programme types, units, advisers & patrons): admins only.
  if (isAdvancedKey(type)) await requireAdmin();
  if (!spec || !(EDITABLE as readonly string[]).includes(type)) notFound();
  const [data, { q = '', saved, deleted, error }] = await Promise.all([listDocs(spec), searchParams]);
  const all = data?.list ?? [];
  const needle = q.trim().toLowerCase();
  const list = needle ? all.filter((d) => [d[spec.titleField], spec.subtitle?.(d)].some((v) => String(v ?? '').toLowerCase().includes(needle))) : all;
  const now = Date.now();

  return (
    <div className="flex flex-col gap-6">
      <PageTitle
        title={spec.plural}
        intro={data ? `${all.length} on the site. ${spec.intro}` : spec.intro}
        actions={data && <AdminButton href={`${adminHref(spec)}/new`} icon="add">Add {spec.label.toLowerCase()}</AdminButton>}
      />
      {saved && <p role="status" className="rounded-lg bg-[#dcf5e3] p-3 text-body-md text-[#0b5a28]">Saved “{saved}”. It shows on the website within a minute.</p>}
      {deleted && <p role="status" className="rounded-lg bg-[#dcf5e3] p-3 text-body-md text-[#0b5a28]">Deleted.</p>}
      {error && <Notice tone="warn">{error}</Notice>}
      {!data && (
        <Notice tone="warn" title="Read-only for now">
          {integrations.sanity ? <>Add <code>SANITY_API_WRITE_TOKEN</code> in Vercel to add and edit {spec.plural.toLowerCase()} here.</> : <>Connect Sanity (see the README) first.</>}
        </Notice>
      )}
      {data?.error && <Notice tone="warn">Sanity didn’t answer ({data.error}).</Notice>}
      {data && !all.length && type !== 'blog' && (
        <Notice title="The website is showing sample content">
          Nothing has been added here yet, so the site shows the {spec.plural.toLowerCase()} it was built with. As soon as one is added here, the site shows only what’s here.
          Copy the built-in ones first so none disappear, then edit them.
          <form action={copySampleContent} className="mt-3">
            <input type="hidden" name="key" value={type} />
            <ConfirmButton icon="content_copy" question={`Copy the ${spec.plural.toLowerCase()} the site shows now into Sanity? Takes up to a minute with pictures.`} className="bg-primary px-4 text-on-primary">
              Copy what the site shows now
            </ConfirmButton>
          </form>
        </Notice>
      )}

      <ImportPanel specKey={type} disabled={!data} />

      {all.length > 0 && (
        <form role="search" className="flex gap-2">
          <label className="sr-only" htmlFor="q">Search {spec.plural.toLowerCase()}</label>
          <input id="q" name="q" defaultValue={q} placeholder="Search" className={fieldClass} />
          <AdminButton icon="search" variant="outlined">Search</AdminButton>
        </form>
      )}

      {data && (!list.length ? <Empty>{needle ? `Nothing matches “${q}”.` : `No ${spec.plural.toLowerCase()} yet. Add the first one.`}</Empty> : (
        <ul className="flex flex-col divide-y divide-outline-variant overflow-hidden rounded-2xl border border-outline-variant bg-surface">
          {list.map((d) => {
            const thumb = thumbOf(d);
            const site = spec.site?.(d);
            const category = (d.category ?? (d.type === 'devotional' ? 'devotional' : d.type === 'blog' ? 'article' : type === 'blog' ? 'news' : null)) as PostCategory | null;
            return (
              <li key={d._id} className="flex flex-col gap-3 p-4 medium:flex-row medium:items-center medium:gap-4">
                {thumb ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`${thumb}?w=192&h=144&fit=crop&auto=format`} alt="" width={96} height={72} loading="lazy" className="hidden aspect-[4/3] w-24 shrink-0 rounded-lg object-cover medium:block" />
                ) : <span aria-hidden="true" className="hidden aspect-[4/3] w-24 shrink-0 rounded-lg bg-surface-container medium:block" />}
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{String(d[spec.titleField] ?? 'Untitled')}</p>
                  {spec.subtitle && <p className="line-clamp-1 text-body-md text-on-surface-variant">{spec.subtitle(d)}</p>}
                  <p className="mt-1 flex flex-wrap gap-2">
                    {category && type === 'blog' && <StatusPill tone="neutral">{CATEGORIES[category]?.label}</StatusPill>}
                    {type === 'programmes' && typeof d.start === 'string' && (isPast({ start: d.start, end: d.end as string | undefined }, now)
                      ? <StatusPill tone="neutral">Past{(d.photos as unknown[] | undefined)?.length ? ` · ${(d.photos as unknown[]).length} photos` : ''}{d.recap ? ' · recap' : ''}</StatusPill>
                      : <StatusPill tone="ok">Upcoming</StatusPill>)}
                    {Boolean(d.featured) && <StatusPill tone="ok">Featured</StatusPill>}
                    {Boolean(d.hasDraft) && <StatusPill tone="warn">Unpublished Studio changes</StatusPill>}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {type === 'blog' && (
                    <form action={turnIntoNewsletter}>
                      <input type="hidden" name="_id" value={d._id} />
                      <ConfirmButton icon="forward_to_inbox" question={`Make a newsletter draft from “${String(d.title)}”? Nothing is sent: you edit and test it first.`} className="border border-outline-variant bg-surface px-4 text-on-surface">
                        Turn into newsletter
                      </ConfirmButton>
                    </form>
                  )}
                  <AdminButton href={`${adminHref(spec)}/${d._id}`} icon="edit" variant="outlined">Edit</AdminButton>
                  {site && <AdminButton href={site} icon="open_in_new" variant="text" external>On site</AdminButton>}
                </div>
              </li>
            );
          })}
        </ul>
      ))}
    </div>
  );
}
