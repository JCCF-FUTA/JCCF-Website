'use client';

import { useId, useMemo, useRef, useState } from 'react';
import { ordinal } from '@/lib/leadership/offices';
import { Icon } from '@/components/ui/Icon';

/** What the browser gets: names, offices and fellowships. Nothing else exists on a generation to leak. */
export type ArchiveGeneration = {
  number: number;
  name?: string;
  session?: string;
  theme?: string;
  isCurrent: boolean;
  members: { office: string; fullName: string; fellowship?: string }[];
};

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * Past generations as disclosure rows (newest first), with a name search across every generation,
 * the current one included. Each row is a real <button aria-expanded> controlling its panel; Up/Down,
 * Home and End move between rows. Without JavaScript every panel is shown (see the <noscript> style).
 */
export function LeadershipArchive({ generations }: { generations: ArchiveGeneration[] }) {
  const uid = useId();
  const [open, setOpen] = useState<Set<number>>(() => new Set());
  const [query, setQuery] = useState('');
  const buttons = useRef<Map<number, HTMLButtonElement>>(new Map());
  const past = generations.filter((g) => !g.isCurrent);

  const q = fold(query.trim());
  const results = useMemo(() => {
    if (q.length < 2) return [];
    return generations.flatMap((g) => g.members
      .filter((m) => fold(m.fullName).includes(q))
      .map((m) => ({ ...m, g })));
  }, [generations, q]);

  const toggle = (n: number) => setOpen((s) => { const next = new Set(s); if (next.has(n)) next.delete(n); else next.add(n); return next; });

  /** From a search result: open that generation's row and bring it into view. */
  function show(n: number, isCurrent: boolean) {
    if (isCurrent) { document.getElementById('current')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    setOpen((s) => new Set(s).add(n));
    const b = buttons.current.get(n);
    b?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    b?.focus({ preventScroll: true });
  }

  function onKey(e: React.KeyboardEvent<HTMLButtonElement>, i: number) {
    const list = past.map((g) => buttons.current.get(g.number)).filter(Boolean) as HTMLButtonElement[];
    const to = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : null;
    if (to == null) return;
    e.preventDefault();
    list[(to + list.length) % list.length]?.focus();
  }

  return (
    <div className="flex flex-col gap-10">
      <noscript><style>{'[data-gen-panel]{display:block!important}'}</style></noscript>

      <div role="search" className="max-w-xl" data-no-reveal>
        <label htmlFor={`${uid}-q`} className="mb-2 block text-title-sm font-semibold">Search executives by name</label>
        <div className="flex h-14 items-center gap-3 rounded-md border border-outline bg-surface-container-lowest px-4 focus-within:border-2 focus-within:border-primary">
          <Icon name="search" className="text-on-surface-variant" />
          <input
            id={`${uid}-q`}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a name"
            autoComplete="off"
            className="h-full min-w-0 flex-1 bg-transparent text-body-lg outline-none placeholder:text-on-surface-variant"
          />
        </div>
        <p aria-live="polite" className="mt-2 text-body-md text-on-surface-variant">
          {q.length >= 2 && (results.length ? `${results.length} ${results.length === 1 ? 'match' : 'matches'}` : `No executive named “${query.trim()}” has been added yet.`)}
        </p>
        {results.length > 0 && (
          <ul className="mt-2 flex flex-col divide-y divide-outline-variant rounded-xl border border-outline-variant bg-surface-container-lowest">
            {results.slice(0, 30).map((r) => (
              <li key={`${r.g.number}-${r.office}-${r.fullName}`}>
                <button type="button" onClick={() => show(r.g.number, r.g.isCurrent)} className="state-layer flex min-h-16 w-full items-center justify-between gap-4 px-4 py-3 text-left">
                  <span>
                    <span className="block text-title-md font-semibold">{r.fullName}</span>
                    <span className="block text-body-md text-on-surface-variant">
                      {r.office} · {ordinal(r.g.number)} generation{r.g.session ? ` (${r.g.session})` : ''}{r.g.isCurrent ? ', current' : ''}
                      {r.fellowship ? ` · ${r.fellowship}` : ''}
                    </span>
                  </span>
                  <Icon name="arrow_downward" size={20} className="shrink-0 text-on-surface-variant" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {past.length ? (
        <ul className="divide-y divide-outline-variant border-y border-outline-variant">
          {past.map((g, i) => {
            const isOpen = open.has(g.number);
            const panel = `${uid}-gen-${g.number}`;
            return (
              <li key={g.number}>
                <h3>
                  <button
                    ref={(el) => { if (el) buttons.current.set(g.number, el); else buttons.current.delete(g.number); }}
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panel}
                    onClick={() => toggle(g.number)}
                    onKeyDown={(e) => onKey(e, i)}
                    className="state-layer flex min-h-16 w-full items-center gap-4 py-4 text-left"
                  >
                    <span className="w-16 shrink-0 font-display text-headline-sm tabular-nums text-primary">{ordinal(g.number)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="sr-only"> generation: </span>
                      {/* The number is already on the left: the title is the name, else the session, else what's inside */}
                      <span className="block text-title-md font-semibold">
                        {g.name || g.session || (g.members.length ? `${g.members.length} officer${g.members.length > 1 ? 's' : ''} listed` : 'Names not added yet')}
                      </span>
                      {((g.name && g.session) || g.theme) && (
                        <span className="block text-body-md text-on-surface-variant">{[g.name && g.session, g.theme && `Theme: ${g.theme}`].filter(Boolean).join(' · ')}</span>
                      )}
                    </span>
                    <Icon name="keyboard_arrow_down" className={`shrink-0 text-on-surface-variant transition-transform duration-300 motion-reduce:transition-none ${isOpen ? 'rotate-180' : ''}`} />
                  </button>
                </h3>
                <div id={panel} data-gen-panel hidden={!isOpen} className="pb-6 pl-0 medium:pl-20">
                  {g.members.length ? (
                    <ul className="grid gap-x-8 gap-y-3 medium:grid-cols-2">
                      {g.members.map((m) => (
                        <li key={`${m.office}-${m.fullName}`} className="flex flex-col">
                          <span className="text-label-md font-semibold uppercase text-on-surface-variant">{m.office}</span>
                          <span className="text-body-lg">
                            {m.fullName}
                            {m.fellowship && <span className="text-on-surface-variant"> · {m.fellowship}</span>}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-body-lg text-on-surface-variant">The names of this generation haven’t been added yet.</p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="max-w-prose text-body-lg text-on-surface-variant">Past generations will be listed here as their names are added.</p>
      )}
    </div>
  );
}
