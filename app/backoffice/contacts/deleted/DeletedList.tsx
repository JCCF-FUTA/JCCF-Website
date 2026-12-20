'use client';

import { useState } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';
import type { DeletedPerson } from '@/lib/lists/delete';
import { Empty } from '../../ui';
import { PurgeDialog, useRestore } from '../Danger';
import { useSnack } from '../Snackbar';

const when = (iso: string) => new Intl.DateTimeFormat('en-NG', { timeZone: 'Africa/Lagos', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;
const button = 'state-layer inline-flex h-11 shrink-0 items-center gap-1.5 rounded-bo-pill px-4 text-bo-nav font-semibold disabled:opacity-50';

function Countdown({ days }: { days: number }) {
  return (
    <span className={cn('text-bo-small font-semibold', days <= 3 ? 'text-bo-danger' : 'text-bo-ink-muted')}>
      {days <= 0 ? 'Deleted for good at the next daily clean-up' : `Deleted for good in ${days} ${days === 1 ? 'day' : 'days'}`}
    </span>
  );
}

/** The people in Recently deleted: restore (one or several), or delete permanently now (typed DELETE). */
export function DeletedList({ people: all }: { people: DeletedPerson[] }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [purging, setPurging] = useState<DeletedPerson[] | null>(null);
  const [busy, setBusy] = useState(false);
  const { say, snackbar } = useSnack();
  const { run, dialog } = useRestore(say, () => setSelected(new Set()));
  const chosen = all.filter((p) => selected.has(p.id));
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allTicked = all.length > 0 && chosen.length === all.length;

  async function restore(ids: string[]) {
    setBusy(true);
    await run(ids);
    setBusy(false);
  }

  if (!all.length) return <>{snackbar}<Empty>Nobody is in Recently deleted.</Empty></>;
  return (
    <div className="flex flex-col gap-4">
      <label className="flex min-h-11 items-center gap-2 self-start text-bo-body">
        <input type="checkbox" checked={allTicked} onChange={() => setSelected(allTicked ? new Set() : new Set(all.map((p) => p.id)))} className="size-5 accent-bo-brand" />
        Select all {all.length}
      </label>
      <ul className="flex flex-col divide-y divide-bo-line rounded-bo-md border border-bo-line bg-bo-surface">
        {all.map((p) => (
          <li key={p.id} className="flex gap-3 p-3">
            <input type="checkbox" checked={selected.has(p.id)} onChange={() => toggle(p.id)} aria-label={`Select ${p.name}`} className="mt-1 size-5 shrink-0 accent-bo-brand" />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="text-bo-body font-semibold">{p.title ? `${p.title} ` : ''}{p.name}</span>
              <span className="text-bo-body text-bo-ink-muted">
                {p.entries.length ? <>Was on: {p.entries.map((e) => (e.what ? `${e.list} (${e.what})` : e.list)).join('; ')}</> : 'Was on no list.'}
              </span>
              <span className="text-bo-small text-bo-ink-muted">Deleted {when(p.deletedAt)}{p.deletedBy ? ` by ${p.deletedBy}` : ''}</span>
              <Countdown days={p.daysLeft} />
              <span className="-ml-3 flex flex-wrap gap-1">
                <button type="button" disabled={busy} onClick={() => void restore([p.id])} className={cn(button, 'text-bo-brand-strong')}>
                  <Icon name="restore_from_trash" size={20} /> Restore<span className="sr-only"> {p.name}</span>
                </button>
                <button type="button" onClick={() => setPurging([p])} className={cn(button, 'text-bo-danger')}>
                  Delete permanently now<span className="sr-only"> ({p.name})</span>
                </button>
              </span>
            </div>
          </li>
        ))}
      </ul>

      {chosen.length > 0 && (
        <div role="region" aria-label="Selected people"
          className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] min-[48rem]:bottom-0 z-30 -mx-4 flex flex-wrap items-center gap-2 border-t border-bo-line bg-bo-surface-muted px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] medium:mx-0 medium:rounded-bo-xl medium:border medium:pb-3">
          <span className="mr-auto text-bo-body"><strong className="tabular-nums">{chosen.length}</strong> selected</span>
          <button type="button" disabled={busy} onClick={() => void restore(chosen.map((p) => p.id))} className={cn(button, 'bg-bo-ink text-bo-on-ink')}>
            <Icon name="restore_from_trash" size={20} /> Restore {people(chosen.length)}
          </button>
          <button type="button" onClick={() => setPurging(chosen)} className={cn(button, 'border border-bo-danger text-bo-danger')}>Delete permanently now</button>
          <button type="button" onClick={() => setSelected(new Set())} className={cn(button, 'text-bo-brand-strong')}>Clear</button>
        </div>
      )}

      {purging && <PurgeDialog names={purging.map((p) => p.name)} contactIds={purging.map((p) => p.id)} onClose={() => setPurging(null)} say={(r) => { say(r); if ('ok' in r && r.ok) setSelected(new Set()); }} />}
      {dialog}
      {snackbar}
    </div>
  );
}
