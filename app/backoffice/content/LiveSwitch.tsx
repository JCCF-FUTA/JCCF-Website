'use client';

import { useActionState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { setLive, type LiveState } from './actions';

const field = 'w-full rounded-lg border border-outline bg-surface px-4 py-3 text-body-lg text-on-surface outline-none focus:border-2 focus:border-primary focus:px-[15px] disabled:opacity-60';

/** The one edit people make in a hurry, so it lives here rather than in the Studio. */
export function LiveSwitch({ current, canSave }: { current: { isLive: boolean; liveTitle?: string; liveVideoId?: string }; canSave: boolean }) {
  const [state, action, pending] = useActionState<LiveState, FormData>(setLive, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="inline-flex min-h-12 cursor-pointer items-center gap-3">
        <input type="checkbox" name="isLive" defaultChecked={current.isLive} disabled={!canSave} className="peer sr-only" />
        <span aria-hidden className="relative h-8 w-13 shrink-0 rounded-full bg-surface-container-highest ring-2 ring-outline ring-inset transition-colors after:absolute after:top-2 after:left-2 after:size-4 after:rounded-full after:bg-outline after:transition-all peer-checked:bg-primary peer-checked:ring-primary peer-checked:after:left-7 peer-checked:after:top-1 peer-checked:after:size-6 peer-checked:after:bg-on-primary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary" />
        <span className="font-semibold">We’re live now</span>
      </label>
      <div className="grid gap-4 medium:grid-cols-2">
        <label className="flex flex-col gap-1.5">
          <span className="text-label-lg font-semibold">Stream title <span className="font-normal text-on-surface-variant">(optional)</span></span>
          <input name="liveTitle" defaultValue={current.liveTitle ?? ''} maxLength={120} disabled={!canSave} className={field} placeholder="Sunday Service" />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-label-lg font-semibold">YouTube link <span className="font-normal text-on-surface-variant">(optional)</span></span>
          <input name="liveVideoId" defaultValue={current.liveVideoId ?? ''} disabled={!canSave} className={field} placeholder="Without it, the button opens the channel’s live page" />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={!canSave || pending} className="state-layer inline-flex h-11 items-center gap-1.5 rounded-full bg-primary px-5 text-label-lg font-semibold text-on-primary disabled:opacity-50">
          {pending ? <Icon name="progress_activity" size={20} className="animate-spin" /> : <Icon name="check" size={20} />} Update banner
        </button>
        {state?.ok && <p role="status" className="text-body-md text-[#0b5a28]">{state.ok}</p>}
        {state?.error && <p role="alert" className="text-body-md text-error">{state.error}</p>}
      </div>
      <p className="text-body-sm text-on-surface-variant">Turn it off when the service ends. The site also checks YouTube on its own during programme times when the YouTube key is set.</p>
    </form>
  );
}
