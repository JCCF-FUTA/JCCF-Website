'use client';

import { useActionState } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';
import { setLive, type LiveState } from './content/actions';

const field = 'w-full rounded-lg border border-outline bg-surface px-4 py-3 text-body-lg text-on-surface outline-none focus:border-2 focus:border-primary focus:px-[15px] disabled:opacity-60';

/**
 * Home → live switch: one big button. "We're live now" turns the banner on across the site; "End live
 * banner" turns it off. The stream title and link are under Details. Saves through the same server action
 * as before (Sanity site settings), with a line in History.
 */
export function LiveCard({ current, canSave }: { current: { isLive: boolean; liveTitle?: string; liveVideoId?: string }; canSave: boolean }) {
  const [state, action, pending] = useActionState<LiveState, FormData>(setLive, undefined);
  const live = state?.isLive ?? current.isLive;
  return (
    <section aria-labelledby="live-title" className={cn('flex flex-col gap-3 rounded-2xl border p-4 medium:p-5', live ? 'border-live bg-surface' : 'border-outline-variant bg-surface')}>
      <div className="flex items-center gap-2">
        <span className={cn('size-2.5 rounded-full', live ? 'animate-pulse bg-live' : 'bg-outline')} aria-hidden />
        <h2 id="live-title" className="text-title-md font-semibold">{live ? 'The live banner is on' : 'Live banner'}</h2>
      </div>
      <form action={action} className="flex flex-col gap-3">
        {/* The button sets the new state; Details keep the title and link as they are. */}
        <input type="hidden" name="isLive" value={live ? '' : 'on'} />
        <button disabled={!canSave || pending}
          className={cn('state-layer inline-flex h-14 w-full items-center justify-center gap-2 rounded-full text-title-sm font-semibold disabled:opacity-50',
            live ? 'border border-outline-variant bg-surface text-on-surface' : 'bg-primary text-on-primary')}>
          {pending ? <Icon name="progress_activity" size={24} className="animate-spin" /> : <Icon name={live ? 'stop_circle' : 'sensors'} size={24} />}
          {live ? 'End live banner' : 'We’re live now'}
        </button>
        <details className="group">
          <summary className="inline-flex min-h-12 cursor-pointer list-none items-center gap-1 text-label-lg font-semibold text-primary">
            <Icon name="expand_more" size={20} className="transition-transform group-open:rotate-180" /> Details
          </summary>
          <div className="mt-2 grid gap-3 medium:grid-cols-2">
            <label className="flex flex-col gap-1.5">
              <span className="text-label-lg font-semibold">Stream title <span className="font-normal text-on-surface-variant">(optional)</span></span>
              <input name="liveTitle" defaultValue={current.liveTitle ?? ''} maxLength={120} disabled={!canSave} className={field} placeholder="Sunday Service" />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-label-lg font-semibold">YouTube link <span className="font-normal text-on-surface-variant">(optional)</span></span>
              <input name="liveVideoId" defaultValue={current.liveVideoId ?? ''} disabled={!canSave} className={field} placeholder="Empty: the channel’s live page" />
            </label>
          </div>
        </details>
      </form>
      {state?.ok && <p role="status" className="text-body-md">{state.ok}</p>}
      {state?.error && <p role="alert" className="text-body-md text-error">{state.error}</p>}
      {!canSave && <p className="text-body-sm text-on-surface-variant">Switching it from here needs <code>SANITY_API_WRITE_TOKEN</code>.</p>}
    </section>
  );
}
