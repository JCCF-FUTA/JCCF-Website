import Image from 'next/image';
import type { ExecutiveMember } from '@/lib/types';
import { initials } from '@/lib/leadership/offices';
import { StatusChip } from '@/components/ui/Chip';

/**
 * One officer of the current generation (DESIGN §C15 leader card): 4:5 portrait, grayscale until hover or
 * in view. Without a photo, their initials on the soft brand red: never a stock or silhouette image.
 * Public by design: office, name, fellowship, photo and short bio only.
 */
export function ExecutiveCard({ m }: { m: ExecutiveMember }) {
  return (
    <article className="group flex flex-col gap-3">
      <div className="portrait relative aspect-[4/5] overflow-hidden rounded-lg bg-primary-container">
        {m.photo?.url ? (
          <Image
            src={m.photo.url}
            alt={m.photo.alt || `Portrait of ${m.fullName}`}
            fill
            sizes="(min-width: 840px) 25vw, (min-width: 600px) 33vw, 50vw"
            className="object-cover"
            placeholder={m.photo.lqip ? 'blur' : 'empty'}
            blurDataURL={m.photo.lqip}
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center" aria-hidden="true">
            <span className="font-display text-[clamp(2.5rem,10vw,4rem)] leading-none text-primary">{initials(m.fullName)}</span>
          </div>
        )}
      </div>
      <div>
        <p className="text-label-md font-semibold uppercase text-primary">{m.office.replace(/\//g, '/​')}</p>
        <h3 className={`mt-1 text-title-md font-semibold ${m.placeholder ? 'text-on-surface-variant' : ''}`}>{m.fullName}</h3>
        {m.fellowship && <p className="text-body-md text-on-surface-variant">{m.fellowship}</p>}
        {m.placeholder && <StatusChip kind="placeholder" className="mt-2">Sample</StatusChip>}
        {m.shortBio && <p className="mt-2 text-body-lg text-on-surface-variant">{m.shortBio}</p>}
      </div>
    </article>
  );
}
