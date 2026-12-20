import Link from 'next/link';
import { integrations } from '@/lib/integrations';
import { formatDuration } from '@/lib/sermons/audio-rules';
import { fieldClass } from '../form-kit';
import { requireExecutive } from '../guard';
import { AdminButton, Empty, Notice, PageTitle, StatusPill } from '../ui';
import { adminSermons } from './data';
import { ImportPanel } from '../ImportPanel';
import { shownSermonDate } from '@/lib/sermons/dates';

const day = (d?: string) => (d ? new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`)) : 'No date');

/** Every sermon on the site, newest first, with search. Add, edit and delete from here. */
export default async function SermonsAdminPage({ searchParams }: { searchParams: Promise<{ q?: string; saved?: string; deleted?: string }> }) {
  await requireExecutive();
  const [data, { q = '', saved, deleted }] = await Promise.all([adminSermons(), searchParams]);
  const needle = q.trim().toLowerCase();
  const all = data?.list ?? [];
  const list = needle ? all.filter((s) => [s.title, s.preacher, s.series, s.programmeTitle].some((v) => v?.toLowerCase().includes(needle))) : all;

  return (
    <div>
      <PageTitle
        title="Programmes & Sermons"
        intro={data ? `${all.length} sermons on the site. Sermons from a programme are easiest to add on the programme’s page; add any other sermon here.` : undefined}
        actions={data && <AdminButton href="/backoffice/sermons/new" icon="add">Add sermon</AdminButton>}
      />
      {saved && <p role="status" className="mb-6 rounded-bo-sm bg-bo-success-tint p-3 text-bo-body text-bo-success">Saved “{saved}”. It shows on the website within a minute.</p>}
      {deleted && <p role="status" className="mb-6 rounded-bo-sm bg-bo-success-tint p-3 text-bo-body text-bo-success">Sermon deleted.</p>}
      {!data && (
        <Notice tone="warn" title="Read-only for now" className="mb-6">
          {integrations.sanity ? <>Add <code>SANITY_API_WRITE_TOKEN</code> in Vercel to add and edit sermons here.</> : <>Connect Sanity (see the README) to add sermons.</>}
        </Notice>
      )}
      {data?.error && <Notice tone="warn" className="mb-6">Sanity didn’t answer ({data.error}).</Notice>}

      {data && <div className="mb-6"><ImportPanel specKey="sermons" /></div>}

      {all.length > 0 && (
        <form role="search" className="mb-4 flex gap-2">
          <label className="sr-only" htmlFor="q">Search sermons</label>
          <input id="q" name="q" defaultValue={q} placeholder="Search by title, preacher or series" className={fieldClass} />
          <AdminButton icon="search" variant="outlined">Search</AdminButton>
        </form>
      )}

      {data && !list.length ? <Empty>{needle ? `No sermon matches “${q}”.` : 'No sermons yet. Add the first one.'}</Empty> : (
        <ul className="flex flex-col divide-y divide-bo-line overflow-hidden rounded-bo-xl border border-bo-line bg-bo-surface">
          {list.map((s) => (
            <li key={s._id} className="flex flex-col gap-3 p-4 medium:flex-row medium:items-center medium:gap-4">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{s.title}</p>
                <p className="text-bo-body text-bo-ink-muted">{[day(shownSermonDate(s)), s.preacher, s.programmeId ? null : s.series].filter(Boolean).join(' · ')}</p>
                {s.programmeId && (
                  <p className="text-bo-body">
                    <Link href={`/backoffice/programmes/${s.programmeId}`} className="inline-flex min-h-12 items-center font-semibold text-bo-brand-strong underline-offset-4 hover:underline">{s.programmeTitle ?? 'Its programme'}</Link>
                  </p>
                )}
                <p className="mt-1 flex flex-wrap gap-2">
                  {s.youtubeId && <StatusPill tone="neutral">Video</StatusPill>}
                  {s.audioUrl ? <StatusPill tone="ok">Audio{s.durationSec ? ` · ${formatDuration(s.durationSec)}` : ''}</StatusPill> : <StatusPill tone="off">No audio</StatusPill>}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <AdminButton href={`/backoffice/sermons/${s._id}`} icon="edit" variant="outlined">Edit</AdminButton>
                {s.slug && <AdminButton href={`/media/${s.slug}`} icon="open_in_new" variant="text" external>On site</AdminButton>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
