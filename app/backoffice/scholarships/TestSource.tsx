'use client';

import { useActionState } from 'react';
import { Icon } from '@/components/ui/Icon';
import type { SourceReport } from '@/lib/scholarships/run';
import { StatusPill } from '../ui';
import { testSource } from './actions';

const STATUS = { new: { label: 'To review: link found', tone: 'ok' }, watch: { label: 'Watchlist: name only', tone: 'warn' }, known: { label: 'Already known', tone: 'off' }, skipped: { label: 'Not relevant', tone: 'off' } } as const;

/** "Test this source now": reads the source and shows what it would find, saving nothing. */
export function TestSource({ id }: { id: string }) {
  const [r, action, pending] = useActionState<SourceReport | { error: string } | null, FormData>(testSource, null);
  return (
    <div className="flex flex-col gap-3">
      <form action={action}>
        <input type="hidden" name="id" value={id} />
        <button disabled={pending} className="state-layer inline-flex h-11 items-center gap-1.5 rounded-bo-pill px-3 text-bo-nav font-semibold text-bo-brand-strong disabled:opacity-60">
          <Icon name={pending ? 'progress_activity' : 'search'} size={20} className={pending ? 'animate-spin' : ''} />
          {pending ? 'Checking…' : 'Test this source now'}
        </button>
      </form>
      {r && 'error' in r && <p role="alert" className="rounded-bo-sm bg-bo-danger-tint p-3 text-bo-body text-bo-danger">{r.error}</p>}
      {r && !('error' in r) && (
        <div className="rounded-bo-md bg-bo-surface-muted p-4" role="status">
          <p className="text-bo-body font-semibold">{r.result} Nothing was saved.</p>
          {r.candidates.length > 0 && (
            <ul className="mt-3 flex max-h-96 flex-col gap-2 overflow-y-auto text-bo-small">
              {[...r.candidates].sort((a, b) => Number(a.status !== 'new') - Number(b.status !== 'new')).slice(0, 40).map((c) => (
                <li key={c.link + c.title} className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <StatusPill tone={STATUS[c.status].tone}>{STATUS[c.status].label}</StatusPill>
                  <a href={c.link} target="_blank" rel="noopener nofollow noreferrer" className="min-w-0 break-words font-semibold text-bo-brand-strong underline">{c.title}</a>
                  {c.why && <span className="text-bo-ink-muted">({c.why})</span>}
                  {c.deadline && <span className="text-bo-ink-muted">deadline {c.deadline}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
