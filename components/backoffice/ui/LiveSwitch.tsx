'use client';

import { useActionState, useId } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';
import { Button } from './Button';
import { inputClass } from './Field';
import { Toast } from './Toast';

export type LiveSwitchState = { error?: string; ok?: string; isLive?: boolean } | undefined;

/**
 * LiveSwitch: turns the "We're live" banner on the website on and off.
 * - Off: a plain card with the ink pill "We're live now". It stays calm on purpose: Home's one red
 *   highlight belongs to the most urgent number (StatCard), and the switch is easy to find by its size.
 * - On: a success-tint card, a pulsing green dot (it is live) and the outline pill "End live banner".
 * The button reports its state with aria-pressed. Stream title and link sit under Details.
 * `action` is the server action that saves it (app/backoffice/content/actions.ts › setLive).
 */
export function LiveSwitch({ current, canSave, action: save }: {
  current: { isLive: boolean; liveTitle?: string; liveVideoId?: string };
  canSave: boolean;
  action: (prev: LiveSwitchState, form: FormData) => Promise<LiveSwitchState>;
}) {
  const [state, action, pending] = useActionState<LiveSwitchState, FormData>(save, undefined);
  const titleId = useId();
  const live = state?.isLive ?? current.isLive;
  return (
    <section aria-labelledby={titleId}
      className={cn('flex flex-col gap-4 rounded-bo-xl p-5 min-[48rem]:p-6', live ? 'bg-bo-success-tint text-bo-ink' : 'border border-bo-line bg-bo-surface text-bo-ink shadow-bo-card')}>
      <form action={action} className="flex flex-col gap-4">
        <div className="flex flex-col gap-4 min-[48rem]:flex-row min-[48rem]:items-center min-[48rem]:justify-between">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 id={titleId} className="flex items-center gap-2 text-bo-title">
              <span className={cn('size-2.5 shrink-0 rounded-bo-pill', live ? 'animate-live-pulse bg-bo-success' : 'bg-bo-line-strong')} aria-hidden="true" />
              {live ? 'The live banner is on' : 'Going live?'}
            </h2>
            <p className={cn('text-bo-body', !live && 'text-bo-ink-muted')}>{live
              ? `Every page of the website shows the live banner${current.liveTitle ? ` for “${current.liveTitle}”` : ''}.`
              : 'One tap puts the live banner on every page of the website.'}</p>
          </div>
          {/* The button sets the new state; Details keep the title and link as they are. */}
          <input type="hidden" name="isLive" value={live ? '' : 'on'} />
          <Button size="lg" variant={live ? 'secondary' : 'primary'} aria-pressed={live} disabled={!canSave} pending={pending}
            icon={live ? 'stop_circle' : 'sensors'} className="w-full min-[48rem]:w-auto">
            {live ? 'End live banner' : 'We’re live now'}
          </Button>
        </div>
        <details className="group">
          <summary className="inline-flex min-h-11 list-none items-center gap-1 rounded-bo-pill text-bo-nav font-semibold">
            <Icon name="keyboard_arrow_down" size={20} className="transition-transform bo-ease group-open:rotate-180" /> Details
          </summary>
          <div className="mt-2 grid gap-3 min-[48rem]:grid-cols-2">
            <label className="flex flex-col gap-1.5">
              <span className="text-bo-nav font-semibold">Stream title (optional)</span>
              <input name="liveTitle" defaultValue={current.liveTitle ?? ''} maxLength={120} disabled={!canSave} className={inputClass} placeholder="Sunday Service" />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-bo-nav font-semibold">YouTube link (optional)</span>
              <input name="liveVideoId" defaultValue={current.liveVideoId ?? ''} disabled={!canSave} className={inputClass} placeholder="Empty: the channel’s live page" />
            </label>
          </div>
        </details>
      </form>
      {state?.error && <p role="alert" className="rounded-bo-md bg-bo-danger-tint p-3 text-bo-body text-bo-ink">{state.error}</p>}
      {!canSave && <p className="text-bo-small text-bo-ink-muted">Switching it from here needs <code>SANITY_API_WRITE_TOKEN</code>.</p>}
      <Toast message={state?.ok} />
    </section>
  );
}
