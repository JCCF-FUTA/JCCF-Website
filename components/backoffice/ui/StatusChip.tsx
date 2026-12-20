import { cn } from '@/lib/cn';

/**
 * StatusChip: a dot and a word. Completed / Live / Sent = success; Pending / Waiting = warning;
 * Scheduled = info; Draft / Hidden = muted; Failed / Bounced = danger; brand = Prayer and Counselling.
 * `plain` drops the fill (for tables, where many chips sit in a column).
 */
export type ChipTone = 'success' | 'warning' | 'info' | 'muted' | 'danger' | 'brand';

const FILL: Record<ChipTone, string> = {
  success: 'bg-bo-success-tint text-bo-success',
  warning: 'bg-bo-warning-tint text-bo-warning',
  info: 'bg-bo-info-tint text-bo-info',
  muted: 'bg-bo-surface-muted text-bo-ink-muted',
  danger: 'bg-bo-danger-tint text-bo-danger',
  brand: 'bg-bo-brand-tint text-bo-brand-strong',
};
const TEXT: Record<ChipTone, string> = {
  success: 'text-bo-success', warning: 'text-bo-warning', info: 'text-bo-info', muted: 'text-bo-ink-muted', danger: 'text-bo-danger', brand: 'text-bo-brand-strong',
};

export function StatusChip({ tone, plain, pulse, children, className }: { tone: ChipTone; plain?: boolean; /** Only while something is live right now. */ pulse?: boolean; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex w-fit shrink-0 items-center gap-1.5 rounded-bo-pill text-bo-caption whitespace-nowrap', plain ? TEXT[tone] : cn('px-2.5 py-1', FILL[tone]), className)}>
      <span className={cn('size-1.5 rounded-bo-pill bg-current', pulse && 'animate-live-pulse')} aria-hidden="true" />
      {children}
    </span>
  );
}

/** The tone a status word gets, so the same word always looks the same. */
export function toneFor(word: string): ChipTone {
  const w = word.toLowerCase();
  if (/^(completed?|live|sent|done|published|active|approved|delivered|on)\b/.test(w)) return 'success';
  if (/^(pending|waiting|to review|closing|draft tested|tested|sending|in progress)\b/.test(w)) return 'warning';
  if (/^(scheduled|coming up|planned)\b/.test(w)) return 'info';
  if (/^(failed|bounced|spam|marked as spam|error|complained)\b/.test(w)) return 'danger';
  return 'muted';
}
