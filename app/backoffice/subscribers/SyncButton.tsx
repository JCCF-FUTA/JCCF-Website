'use client';

import { useActionState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { syncToBrevo, type SyncState } from './actions';

export function SyncButton({ count, disabled }: { count: number; disabled?: boolean }) {
  const [state, action, pending] = useActionState<SyncState>(syncToBrevo, undefined);
  return (
    <form action={action} className="flex flex-col gap-2">
      <div>
        <button disabled={pending || disabled} className="state-layer inline-flex h-11 items-center gap-1.5 rounded-full bg-primary px-5 text-label-lg font-semibold text-on-primary disabled:opacity-50">
          {pending ? <Icon name="progress_activity" size={20} className="animate-spin" /> : <Icon name="refresh" size={20} />}
          Send {count} to Brevo
        </button>
      </div>
      {state?.ok && <p role="status" className="text-body-md text-[#0b5a28]">{state.ok}</p>}
      {state?.error && <p role="alert" className="text-body-md text-error">{state.error}</p>}
    </form>
  );
}
