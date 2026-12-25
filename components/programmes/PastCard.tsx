import Link from 'next/link';
import { formatRange } from '@/lib/format';
import { SERIES, seriesOf } from '@/lib/programmes/series';
import type { Programme } from '@/lib/types';
import { MetaBadge, StatusChip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { SmartImage } from '@/components/ui/SmartImage';
import { DateBlock } from './ProgrammeCard';

/** A past programme: its flyer (or first photo), series, title, theme and dates. The whole card is the link. */
export function PastCard({ p, headingLevel = 'h3' }: { p: Programme; headingLevel?: 'h2' | 'h3' }) {
  const H = headingLevel;
  const series = SERIES[seriesOf(p)];
  const image = p.flyer?.url ? p.flyer : p.firstPhoto;
  return (
    <article data-snow="card" className="group relative flex h-full flex-col overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest transition-transform duration-300 ease-standard hover:-translate-y-1">
      {image?.url ? (
        <div className="relative aspect-[4/3] overflow-hidden">
          <SmartImage
            image={image}
            sizes="(min-width: 840px) 33vw, (min-width: 600px) 50vw, 100vw"
            imgClassName={`${p.flyer?.url ? 'object-top' : ''} transition-transform duration-500 group-hover:scale-105`}
          />
          {!!p.photoCount && (
            <MetaBadge className="absolute right-3 bottom-3"><Icon name="photo_library" size={16} /> {p.photoCount}<span className="sr-only"> photos</span></MetaBadge>
          )}
        </div>
      ) : (
        // No flyer or photos yet: a compact card led by the date, never a fake picture (DESIGN §C12).
        <div className="px-5 pt-5"><DateBlock iso={p.start} /></div>
      )}
      <div className="flex flex-1 flex-col gap-2 p-5">
        <StatusChip kind="past" className="self-start">{series.label}</StatusChip>
        <H className="text-title-lg font-semibold">
          <Link href={`/programmes/${p.slug}`} className="after:absolute after:inset-0">{p.title}</Link>
        </H>
        {p.theme && <p className="text-body-lg text-on-surface-variant">{p.theme}</p>}
        <p className="mt-auto flex items-center gap-2 pt-2 text-body-md text-on-surface-variant"><Icon name="calendar_month" size={20} /> {formatRange(p.start, p.end)}</p>
      </div>
    </article>
  );
}
