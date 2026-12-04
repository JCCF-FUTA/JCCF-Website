'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import type { CardOptions } from '@/lib/newsletter/cards';
import { youtubeThumb } from '@/lib/newsletter/content';
import { listCards } from '../actions';
import { field } from './BlockDialog';

export type PickerKind = 'programme' | 'sermon';
type Programme = CardOptions['programmes'][number];
type Sermon = CardOptions['sermons'][number];

const dateShort = (iso: string) => (iso ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso)) : '');

/** Choose a programme or sermon from Sanity (and the YouTube channel). Its details are copied in. */
export function CardPicker({ kind, title, onPickProgramme, onPickSermon, onClose }: {
  kind: PickerKind;
  title: string;
  onPickProgramme?: (p: Programme) => void;
  onPickSermon?: (s: Sermon) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<CardOptions | null>(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');

  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
    let live = true;
    listCards().then((res) => {
      if (!live) return;
      if (res.ok) setData({ programmes: res.programmes, sermons: res.sermons });
      else setError(res.error);
    });
    return () => { live = false; };
  }, []);

  const needle = q.trim().toLowerCase();
  const match = (...s: string[]) => !needle || s.some((x) => x.toLowerCase().includes(needle));
  const programmes = (data?.programmes ?? []).filter((p) => match(p.title, p.line));
  const sermons = (data?.sermons ?? []).filter((s) => match(s.title, s.preacher));
  const items = kind === 'programme' ? programmes.length : sermons.length;

  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="picker-title"
      className="m-auto w-[min(36rem,calc(100vw-2rem))] rounded-2xl bg-surface p-0 text-on-surface shadow-xl backdrop:bg-black/40">
      <div className="flex max-h-[min(42rem,calc(100svh-4rem))] flex-col gap-4 p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 id="picker-title" className="text-title-lg font-semibold">{title}</h2>
          <button type="button" onClick={() => ref.current?.close()} aria-label="Close" className="state-layer inline-flex size-10 items-center justify-center rounded-full"><Icon name="close" size={20} /></button>
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="sr-only">Search</span>
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={kind === 'programme' ? 'Search programmes' : 'Search sermons or preachers'} className={field} />
        </label>

        <div className="-mx-2 min-h-24 overflow-y-auto px-2" aria-live="polite">
          {error ? <p role="alert" className="text-body-md text-error">{error}</p>
            : !data ? <p className="flex items-center gap-2 text-body-md text-on-surface-variant"><Icon name="progress_activity" size={20} className="animate-spin" /> Loading…</p>
            : !items ? <p className="text-body-md text-on-surface-variant">{needle ? 'Nothing matches.' : kind === 'programme' ? 'No programmes in Sanity yet. Add one in the Studio first.' : 'No sermons yet. Add one in the Studio, or check the YouTube channel is connected.'}</p>
            : kind === 'programme' ? (
              <ul className="flex flex-col gap-2">
                {programmes.map((p, i) => (
                  <li key={p.slug}>
                    {(i === 0 || p.upcoming !== programmes[i - 1].upcoming) && (
                      <p className="pb-1 pt-2 text-label-md font-semibold uppercase text-on-surface-variant">{p.upcoming ? 'Coming up' : 'Past'}</p>
                    )}
                    <button type="button" onClick={() => onPickProgramme?.(p)}
                      className="state-layer flex w-full items-center gap-3 rounded-xl border border-outline-variant p-3 text-left">
                      <span className="flex w-14 shrink-0 flex-col items-center rounded-lg bg-primary py-1.5 text-on-primary">
                        <span className="font-display text-title-lg leading-none">{p.day}</span>
                        <span className="text-label-sm font-bold">{p.month}</span>
                      </span>
                      <span className="flex min-w-0 flex-col">
                        <span className="font-semibold">{p.title}</span>
                        <span className="text-body-sm text-on-surface-variant">{p.line}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <ul className="flex flex-col gap-2">
                {sermons.map((s) => (
                  <li key={s.url}>
                    <button type="button" onClick={() => onPickSermon?.(s)}
                      className="state-layer flex w-full items-center gap-3 rounded-xl border border-outline-variant p-3 text-left">
                      {s.youtubeId
                        // eslint-disable-next-line @next/next/no-img-element -- YouTube thumbnail in the admin only
                        ? <img src={youtubeThumb(s.youtubeId)} alt="" className="aspect-video w-24 shrink-0 rounded-lg object-cover" />
                        : <span className="flex aspect-video w-24 shrink-0 items-center justify-center rounded-lg bg-surface-container-high"><Icon name="mic" size={20} /></span>}
                      <span className="flex min-w-0 flex-col">
                        <span className="font-semibold">{s.title}</span>
                        <span className="text-body-sm text-on-surface-variant">{[s.preacher, s.duration, dateShort(s.date), s.audioUrl ? 'has audio' : ''].filter(Boolean).join(' · ')}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
        </div>
        <p className="text-body-sm text-on-surface-variant">The details are copied into the email. Editing the programme or sermon later won’t change a sent email.</p>
      </div>
    </dialog>
  );
}
