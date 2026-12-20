'use client';

import { useActionState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { importDirectory, type ImportState } from './actions';

export function ImportButton({ count }: { count: number }) {
  const [state, action, pending] = useActionState<ImportState>(importDirectory, undefined);
  return (
    <form action={action} className="flex flex-col gap-2">
      <div>
        <button disabled={pending} className="state-layer inline-flex h-11 items-center gap-1.5 rounded-bo-pill bg-bo-ink px-5 text-bo-nav font-semibold text-bo-on-ink disabled:opacity-60">
          {pending ? <Icon name="progress_activity" size={20} className="animate-spin" /> : <Icon name="download" size={20} />}
          {pending ? 'Copying… this takes a minute' : `Copy all ${count} into Sanity`}
        </button>
      </div>
      {state?.error && <p role="alert" className="text-bo-body text-bo-danger">{state.error}</p>}
    </form>
  );
}
