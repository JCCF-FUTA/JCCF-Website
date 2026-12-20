import { waited, type Need, type NeedKind } from '@/lib/home/needs';
import { Button } from './Button';
import { StatusChip, type ChipTone } from './StatusChip';

const TONE: Record<NeedKind, ChipTone> = {
  prayer: 'brand', counselling: 'brand', message: 'info', testimony: 'warning', suggestions: 'info', closing: 'warning',
  sermons: 'muted', fellowships: 'info', draft: 'muted', handover: 'warning', 'join-dates': 'warning',
};

/** "Waiting 6 days", or the row's own note ("Closes in 3 days"). */
export function needMeta(n: Need, now: Date): string {
  const w = n.since ? waited(n.since, now) : null;
  const wait = w ? (w === 'Just now' ? 'Just now' : `Waiting ${w}`) : null;
  return [n.note, wait].filter(Boolean).join(' · ');
}

/**
 * NeedsYouList: everything waiting on an executive, oldest first. Each row: a type chip, the title
 * (`body-strong`), how long it has waited (`small`) and one secondary pill.
 * Privacy: prayer and counselling rows never carry what was written (lib/home/needs.ts builds the titles).
 */
export function NeedsYouList({ needs, now, limit = 8 }: { needs: Need[]; now: Date; limit?: number }) {
  if (!needs.length) return <p className="py-6 text-center text-bo-body text-bo-ink-muted">Nothing needs you. Thank you.</p>;
  const row = (n: Need) => (
    <li key={n.key} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 min-[40rem]:flex-row min-[40rem]:items-center">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <StatusChip tone={TONE[n.kind]}>{n.chip}</StatusChip>
        <p className="break-words text-bo-body-strong text-bo-ink">{n.title}</p>
        <p className="text-bo-small text-bo-ink-muted">{needMeta(n, now)}</p>
      </div>
      <Button href={n.action.href} variant="secondary" className="self-start min-[40rem]:self-center">{n.action.label}</Button>
    </li>
  );
  const shown = needs.slice(0, limit);
  const more = needs.slice(limit);
  return (
    <div>
      <ul className="divide-y divide-bo-line">{shown.map(row)}</ul>
      {more.length > 0 && (
        <details className="group mt-2 border-t border-bo-line pt-2">
          <summary className="inline-flex min-h-11 list-none items-center rounded-bo-pill px-3 text-bo-nav font-semibold text-bo-brand-strong hover:bg-bo-brand-tint">
            <span className="group-open:hidden">Show {more.length} more</span><span className="hidden group-open:inline">Show fewer</span>
          </summary>
          <ul className="mt-2 divide-y divide-bo-line">{more.map(row)}</ul>
        </details>
      )}
    </div>
  );
}
