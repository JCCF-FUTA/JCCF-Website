'use client';

import { useActionState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { importDirectory, type ImportState } from './actions';

export function ImportButton({ count }: { count: number }) {
  const [state, action, pending] = useActionState<ImportState>(importDirectory, undefined);
  return (
    <form action={action} className="flex flex-col gap-2">
      <div>
        <button disabled={pending} className="state-layer inline-flex h-11 items-center gap-1.5 rounded-full bg-primary px-5 text-label-lg font-semibold text-on-primary disabled:opacity-60">
          {pending ? <Icon name="progress_activity" size={20} className="animate-spin" /> : <Icon name="download" size={20} />}
          {pending ? 'Copying… this takes a minute' : `Copy all ${count} into Sanity`}
        </button>
      </div>
      {state?.error && <p role="alert" className="text-body-md text-error">{state.error}</p>}
    </form>
  );
}
