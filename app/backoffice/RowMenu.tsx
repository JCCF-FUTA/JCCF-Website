'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';

/**
 * The ⋯ menu on a row or a page: secondary actions (Delete, Restore…) out of the way. Opens below the
 * button, right-aligned; Escape or a click outside closes it. Items are ordinary forms and links, so
 * server actions and ConfirmButton work inside it.
 */
export function RowMenu({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key); };
  }, [open]);
  return (
    <div ref={box} className={cn('relative inline-flex', className)}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={id} aria-label={label} title={label}
        className="state-layer inline-flex size-12 items-center justify-center rounded-full text-on-surface-variant">
        <Icon name="more_vert" size={20} />
      </button>
      {open && (
        <div id={id} className="absolute top-full right-0 z-30 mt-1 flex min-w-52 flex-col rounded-xl border border-outline-variant bg-surface p-1 shadow-lg [&_a]:h-12 [&_a]:w-full [&_a]:justify-start [&_button]:h-12 [&_button]:w-full [&_button]:justify-start [&_button]:rounded-lg [&_a]:rounded-lg">
          {children}
        </div>
      )}
    </div>
  );
}
