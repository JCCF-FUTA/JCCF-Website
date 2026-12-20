import { cn } from '@/lib/cn';

/**
 * StripeBar: progress where the part still to come is drawn with the `brand-stripe` hatch (pending or future
 * values). Always labelled in words, so the bar itself is hidden from screen readers.
 */
export function StripeBar({ done, total, label, className }: { done: number; total: number; label: React.ReactNode; className?: string }) {
  const pct = total > 0 ? Math.min(100, Math.max(0, (done / total) * 100)) : 0;
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <p className="text-bo-small text-bo-ink-muted tabular-nums">{label}</p>
      <div className="flex h-2.5 overflow-hidden rounded-bo-pill bg-bo-surface-muted" aria-hidden="true">
        {pct > 0 && <div className="h-full rounded-bo-pill bg-bo-ink" style={{ width: `${pct}%` }} />}
        {pct < 100 && <div className="bo-stripe h-full flex-1" />}
      </div>
    </div>
  );
}
