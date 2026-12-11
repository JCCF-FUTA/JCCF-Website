'use client';

import { useEffect, useId, useRef } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';

/**
 * A modal for the contact list screens: opens when mounted, Esc or the close button shut it (onClose).
 * On phones it fills the width and scrolls inside, so long forms stay usable.
 */
export function Modal({ title, onClose, children, wide, tone }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean; tone?: 'danger' }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  // No close() on cleanup: in development React mounts twice, and closing would fire onClose at once.
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby={id}
      className={cn('m-auto max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] overflow-y-auto rounded-2xl bg-surface p-0 text-on-surface shadow-xl backdrop:bg-black/40',
        wide ? 'max-w-2xl' : 'max-w-lg')}>
      <div className="flex flex-col gap-4 p-5 medium:p-6">
        <div className="flex items-start justify-between gap-3">
          <h2 id={id} className={cn('text-title-lg font-semibold', tone === 'danger' && 'text-error')}>{title}</h2>
          <button type="button" onClick={() => ref.current?.close()} aria-label="Close"
            className="state-layer -m-2 inline-flex size-10 shrink-0 items-center justify-center rounded-full text-on-surface-variant">
            <Icon name="close" size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

/** Close the modal this button sits in (fires its onClose). */
export function closeModal(el: HTMLElement | null) {
  el?.closest('dialog')?.close();
}
