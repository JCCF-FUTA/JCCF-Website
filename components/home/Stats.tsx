import type { SiteSettings } from '@/lib/types';
import { Icon } from '@/components/ui/Icon';

/** One icon per stat, in the order Site settings lists them (years · fellowships · units). */
const ICONS = ['history_edu', 'church', 'diversity_3'];

/**
 * Household at a glance (DESIGN §C08, restyled Dec 2026 from the team's reference): open columns, no boxes.
 * Small icon tile · large number · short label in red · one line of context. Only real numbers.
 * The icon tile is a deliberate exception to §17 (the team asked for this reference).
 */
export function Stats({ stats }: { stats: SiteSettings['stats'] }) {
  return (
    <ul className="grid gap-10 medium:grid-cols-3 medium:gap-8 expanded:gap-16">
      {stats.map((s, i) => (
        <li key={s.label} className="flex flex-col items-start">
          <span className="inline-flex size-12 -rotate-3 items-center justify-center rounded-lg bg-surface-container-lowest text-primary shadow-elev-1" aria-hidden="true">
            <Icon name={ICONS[i] ?? 'star'} size={24} />
          </span>
          <p className="mt-6 font-display text-display-md leading-none text-on-surface tabular-nums">
            {s.value.toLocaleString('en-NG')}{s.suffix}
          </p>
          <p className="mt-3 text-title-md font-semibold text-primary">{s.label}</p>
          {s.note && <p className="mt-2 max-w-[34ch] text-body-lg text-on-surface-variant">{s.note}</p>}
        </li>
      ))}
    </ul>
  );
}
