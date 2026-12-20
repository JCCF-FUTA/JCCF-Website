'use client';

import { useEffect, useState } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';

/**
 * Toast: a short confirmation that floats above the page and goes after 6 seconds (or with ×). Sits above
 * the phone tab bar. Announced politely; errors belong in a Notice instead, where they stay.
 */
export function Toast({ message, onDone }: { message: string | null | undefined; onDone?: () => void }) {
  const [shown, setShown] = useState(message ?? null);
  useEffect(() => {
    setShown(message ?? null);
    if (!message) return;
    const t = setTimeout(() => { setShown(null); onDone?.(); }, 6000);
    return () => clearTimeout(t);
  }, [message, onDone]);
  return (
    <div role="status" aria-live="polite"
      className={cn('pointer-events-none fixed inset-x-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-50 flex justify-center min-[48rem]:inset-x-auto min-[48rem]:right-8 min-[48rem]:bottom-8')}>
      {shown && (
        <div className="pointer-events-auto flex max-w-md items-center gap-3 rounded-bo-pill bg-bo-ink py-1.5 pr-1.5 pl-5 text-bo-body text-bo-on-ink shadow-bo-pop">
          <Icon name="check_circle" size={20} className="shrink-0" />
          <span className="min-w-0">{shown}</span>
          <button type="button" onClick={() => { setShown(null); onDone?.(); }} aria-label="Dismiss"
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-bo-pill hover:bg-bo-on-ink/15">
            <Icon name="close" size={20} />
          </button>
        </div>
      )}
    </div>
  );
}
