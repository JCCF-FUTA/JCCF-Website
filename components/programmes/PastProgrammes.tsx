'use client';

import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { groupByYear, isSeries, SERIES, seriesOf } from '@/lib/programmes/series';
import type { Programme, ProgrammeSeries } from '@/lib/types';
import { Button } from '@/components/ui/Button';
import { filterChipClasses } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { PastCard } from './PastCard';

/**
 * /programmes/past: series chips (kept in the URL, ?series=ppw), then the programmes grouped by year,
 * newest first. Every card is already on the page, so filtering is instant.
 */
export function PastProgrammes({ programmes }: { programmes: Programme[] }) {
  const params = useSearchParams();
  const fromUrl = params.get('series');
  const [series, setSeries] = useState<ProgrammeSeries | null>(isSeries(fromUrl) ? fromUrl : null);
  const present = useMemo(() => (Object.keys(SERIES) as ProgrammeSeries[]).filter((s) => programmes.some((p) => seriesOf(p) === s)), [programmes]);
  const years = groupByYear(series ? programmes.filter((p) => seriesOf(p) === series) : programmes);

  const pick = (s: ProgrammeSeries | null) => {
    setSeries(s);
    window.history.replaceState(null, '', `${window.location.pathname}${s ? `?series=${s}` : ''}`);
  };

  return (
    <div className="flex flex-col gap-10">
      {present.length > 1 && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 py-2 medium:mx-0 medium:flex-wrap medium:px-0 [&>*]:shrink-0" role="group" aria-label="Filter by series">
          {[null, ...present].map((s) => {
            const selected = series === s;
            return (
              <button key={s ?? 'all'} type="button" aria-pressed={selected} onClick={() => pick(s)} className={filterChipClasses(selected)}>
                {selected && <Icon name="check" size={16} />}
                {s ? SERIES[s].label : 'All programmes'}
              </button>
            );
          })}
        </div>
      )}
      <div aria-live="polite" className="flex flex-col gap-14">
        {years.length ? years.map((g) => <YearGroup key={g.year} {...g} />) : (
          <div className="flex flex-col items-start gap-4 rounded-xl border border-dashed border-outline-variant p-6">
            <p className="text-body-lg">No past {series ? SERIES[series].full : 'programmes'} on the site yet.</p>
            {series && <Button variant="outlined" icon="close" onClick={() => pick(null)}>Show every programme</Button>}
          </div>
        )}
      </div>
    </div>
  );
}

function YearGroup({ year, items }: { year: number; items: Programme[] }) {
  return (
    <section aria-labelledby={`y${year}`}>
      <div className="mb-6 flex items-baseline gap-3">
        <h2 id={`y${year}`} className="type-headline text-headline-md">{year}</h2>
        <span className="text-body-md text-on-surface-variant">{items.length} {items.length === 1 ? 'programme' : 'programmes'}</span>
      </div>
      <ul className="grid gap-6 medium:grid-cols-2 expanded:grid-cols-3">
        {items.map((p) => <li key={p.slug}><PastCard p={p} /></li>)}
      </ul>
    </section>
  );
}

/** What the server sends before the filters load: every year, no chips. */
export function PastProgrammesFallback({ programmes }: { programmes: Programme[] }) {
  return <div className="flex flex-col gap-14">{groupByYear(programmes).map((g) => <YearGroup key={g.year} {...g} />)}</div>;
}
