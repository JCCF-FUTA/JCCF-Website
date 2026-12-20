'use client';

import { useActionState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { syncToBrevo, type SyncState } from './actions';

export function SyncButton({ count, disabled }: { count: number; disabled?: boolean }) {
  const [state, action, pending] = useActionState<SyncState>(syncToBrevo, undefined);
  return (
    <form action={action} className="flex flex-col gap-2">
      <div>
        <button disabled={pending || disabled} className="state-layer inline-flex h-11 items-center gap-1.5 rounded-bo-pill bg-bo-ink px-5 text-bo-nav font-semibold text-bo-on-ink disabled:opacity-50">
          {pending ? <Icon name="progress_activity" size={20} className="animate-spin" /> : <Icon name="refresh" size={20} />}
          Send {count} to Brevo
        </button>
      </div>
      {state?.ok && <p role="status" className="text-bo-body text-bo-success">{state.ok}</p>}
      {state?.error && <p role="alert" className="text-bo-body text-bo-danger">{state.error}</p>}
    </form>
  );
}
