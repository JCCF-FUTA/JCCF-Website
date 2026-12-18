'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { formatLongDate } from '@/lib/format';
import { sermonPlace } from '@/lib/programmes/programme-types';
import { filterLibrary, filterOptions, type LibraryFilters, type LibraryItem } from '@/lib/sermons/library';

const PAGE = 24;
const select = 'h-12 w-full rounded-lg border border-outline bg-surface px-3 text-body-lg text-on-surface outline-none focus:border-2 focus:border-primary';

/** Every sermon with its own page: filter by programme type, session and minister, or search. In the URL. */
export function SermonLibrary({ items }: { items: LibraryItem[] }) {
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const f: LibraryFilters = { type: sp.get('type') ?? '', session: sp.get('session') ?? '', minister: sp.get('minister') ?? '', q: sp.get('q') ?? '', programme: sp.get('programme') ?? '' };
  const [q, setQ] = useState(f.q);
  const [shown, setShown] = useState(PAGE);
  const options = useMemo(() => filterOptions(items), [items]);
  const list = useMemo(() => filterLibrary(items, f), [items, f.type, f.session, f.minister, f.q, f.programme]); // eslint-disable-line react-hooks/exhaustive-deps
  const programmeTitle = f.programme ? items.find((i) => i.programmeSlug === f.programme)?.programmeTitle : null;
  const set = (patch: Partial<LibraryFilters>) => {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) { if (v) next.set(k, v); else next.delete(k); }
    setShown(PAGE);
    router.replace(`${path}${next.toString() ? `?${next}` : ''}#listen`, { scroll: false });
  };
  const filtering = !!(f.type || f.session || f.minister || f.q || f.programme);

  return (
    <div className="flex flex-col gap-6">
      <form role="search" onSubmit={(e) => { e.preventDefault(); set({ q: q.trim() }); }} className="grid gap-3 medium:grid-cols-2 expanded:grid-cols-4">
        <label className="flex flex-col gap-1.5"><span className="text-label-lg font-semibold">Programme type</span>
          <select value={f.type} onChange={(e) => set({ type: e.target.value })} className={select}><option value="">All types</option>{options.types.map((t) => <option key={t}>{t}</option>)}</select></label>
        <label className="flex flex-col gap-1.5"><span className="text-label-lg font-semibold">Session</span>
          <select value={f.session} onChange={(e) => set({ session: e.target.value })} className={select}><option value="">Any session</option>{options.sessions.map((s) => <option key={s}>{s}</option>)}</select></label>
        <label className="flex flex-col gap-1.5"><span className="text-label-lg font-semibold">Minister</span>
          <select value={f.minister} onChange={(e) => set({ minister: e.target.value })} className={select}><option value="">Any minister</option>{options.ministers.map((m) => <option key={m}>{m}</option>)}</select></label>
        <label className="flex flex-col gap-1.5"><span className="text-label-lg font-semibold">Search</span>
          <span className="flex gap-2"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Title, minister…" className={select} /><button type="submit" aria-label="Search" className="state-layer inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary"><Icon name="search" size={20} /></button></span></label>
      </form>
      <div className="flex flex-wrap items-center gap-3 text-body-md text-on-surface-variant" aria-live="polite">
        <span>{list.length} sermon{list.length === 1 ? '' : 's'}{programmeTitle ? ` from ${programmeTitle}` : ''}</span>
        {filtering && <button type="button" onClick={() => { setQ(''); set({ type: '', session: '', minister: '', q: '', programme: '' }); }} className="font-semibold text-primary underline">Clear</button>}
      </div>
      {!list.length ? <p className="rounded-xl border border-dashed border-outline-variant p-6 text-body-lg text-on-surface-variant">No sermons match. Try another filter, or clear them.</p> : (
        <ul className="grid gap-3 medium:grid-cols-2 expanded:grid-cols-3">
          {list.slice(0, shown).map((s) => (
            <li key={s.slug} className="flex flex-col gap-2 rounded-xl border border-outline-variant bg-surface p-5">
              <span className="text-body-sm text-on-surface-variant">{[formatLongDate(s.date), s.minister].filter(Boolean).join(' · ')}</span>
              <Link href={`/media/${s.slug}`} className="line-clamp-2 text-title-md font-semibold hover:text-primary">{s.title}</Link>
              {s.programmeSlug && <Link href={`/programmes/${s.programmeSlug}`} className="text-body-md font-semibold text-primary">{sermonPlace(s.programmeTitle, s.day)}</Link>}
              <span className="mt-auto flex flex-wrap gap-3 pt-1 text-label-md font-semibold text-on-surface-variant">
                {s.audio && <span className="inline-flex items-center gap-1"><Icon name="mic" size={16} /> Audio</span>}
                {s.video && <span className="inline-flex items-center gap-1"><Icon name="play_arrow" size={16} /> Video</span>}
                {s.telegram && <span className="inline-flex items-center gap-1"><Icon name="send" size={16} /> Telegram</span>}
                {s.notes && <span className="inline-flex items-center gap-1"><Icon name="article" size={16} /> Notes</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {list.length > shown && <div><button type="button" onClick={() => setShown((n) => n + PAGE)} className="state-layer inline-flex h-12 items-center gap-2 rounded-full border border-outline px-6 text-label-lg font-semibold text-primary"><Icon name="add" size={20} /> Show more sermons</button></div>}
    </div>
  );
}
