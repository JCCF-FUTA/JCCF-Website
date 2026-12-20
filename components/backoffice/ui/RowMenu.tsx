'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';

/**
 * The ⋯ menu on a row or a page: secondary actions out of the way. Delete goes last and always confirms
 * (ConfirmButton), and is a soft delete. Opens below the button, right-aligned; Esc or a click outside
 * closes it; ↑/↓ move between items. Items are ordinary forms and links, so server actions work inside.
 */
export function RowMenu({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpen(false); trigger.current?.focus(); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const items = [...(box.current?.querySelectorAll<HTMLElement>('[data-menu] a, [data-menu] button') ?? [])];
      if (!items.length) return;
      e.preventDefault();
      const at = items.indexOf(document.activeElement as HTMLElement);
      items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key); };
  }, [open]);
  return (
    <div ref={box} className={cn('relative inline-flex', className)}>
      <button ref={trigger} type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={id} aria-label={label} title={label}
        className="inline-flex size-11 items-center justify-center rounded-bo-pill text-bo-ink-muted transition-colors bo-ease hover:bg-bo-surface-muted hover:text-bo-ink">
        <Icon name="more_horiz" size={20} />
      </button>
      {open && (
        <div id={id} data-menu
          className="absolute top-full right-0 z-30 mt-1 flex min-w-56 flex-col rounded-bo-md border border-bo-line bg-bo-surface p-1 text-bo-ink shadow-bo-pop [&_a]:min-h-11 [&_a]:w-full [&_a]:justify-start [&_a]:rounded-bo-sm [&_a]:border-0 [&_button]:min-h-11 [&_button]:w-full [&_button]:justify-start [&_button]:rounded-bo-sm [&_button]:border-0 [&_form]:w-full">
          {children}
        </div>
      )}
    </div>
  );
}
