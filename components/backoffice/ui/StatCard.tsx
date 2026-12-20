import Link from 'next/link';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';

/**
 * StatCard: label (`nav`), figure (`number-xl`), what it means (`small`). Optional change chip and a round
 * arrow link at the top right that opens the list behind the number.
 *
 * `brand` (red fill): at most one per screen, for the most urgent number. Never show a percentage without
 * its count ("12 of 40 opened, 30%").
 */
export function StatCard({ label, value, line, href, change, brand, className }: {
  label: string;
  /** null: not known (a table isn't set up yet), shown as a dash. */
  value: number | string | null;
  line?: React.ReactNode;
  href?: string;
  change?: { text: string; tone?: 'up' | 'down' | 'flat' };
  brand?: boolean;
  className?: string;
}) {
  return (
    <div className={cn(
      'flex min-w-0 flex-col gap-2 rounded-bo-lg p-5',
      brand ? 'bg-bo-brand text-bo-on-brand' : 'border border-bo-line bg-bo-surface text-bo-ink shadow-bo-card',
      className,
    )}>
      <div className="flex items-start justify-between gap-2">
        <p className={cn('text-bo-nav', brand ? 'text-bo-on-brand' : 'text-bo-ink-muted')}>{label}</p>
        {href && (
          <Link href={href} aria-label={`Open ${label}`}
            className={cn('-mt-1.5 -mr-1.5 inline-flex size-11 shrink-0 items-center justify-center rounded-bo-pill border transition-colors bo-ease',
              brand ? 'border-bo-on-brand/50 hover:bg-bo-on-brand/15' : 'border-bo-line hover:bg-bo-surface-muted')}>
            <Icon name="arrow_outward" size={20} />
          </Link>
        )}
      </div>
      <p className="text-bo-number-xl tabular-nums">{value ?? '–'}</p>
      <div className="flex flex-wrap items-center gap-2">
        {change && (
          <span className={cn('rounded-bo-pill px-2 py-0.5 text-bo-caption tabular-nums',
            brand ? 'bg-bo-on-brand/15' : change.tone === 'down' ? 'bg-bo-danger-tint text-bo-danger' : change.tone === 'up' ? 'bg-bo-success-tint text-bo-success' : 'bg-bo-surface-muted text-bo-ink-muted')}>
            {change.text}
          </span>
        )}
        {line && <p className={cn('text-bo-small', brand ? 'text-bo-on-brand' : 'text-bo-ink-muted')}>{line}</p>}
      </div>
    </div>
  );
}
