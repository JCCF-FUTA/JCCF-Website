'use client';

import { useEffect, useId, useRef } from 'react';
import { cn } from '@/lib/cn';
import { Button } from './Button';

/**
 * Drawer: a panel over the page. `bottom` is the phone sheet (More, filters); `right` a side panel; `full`
 * covers the screen (phone search). A native modal <dialog>: focus stays inside, Esc closes it.
 */
export function Drawer({ open, onClose, title, children, side = 'bottom', className }: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  side?: 'bottom' | 'right' | 'full';
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const closed = () => onClose();
    d.addEventListener('close', closed);
    return () => d.removeEventListener('close', closed);
  }, [onClose]);
  return (
    <dialog ref={ref} aria-labelledby={titleId}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
      className={cn(
        'max-h-none max-w-none overflow-y-auto bg-bo-surface p-5 text-bo-ink shadow-bo-pop backdrop:bg-bo-ink/40',
        side === 'bottom' && 'fixed inset-x-0 top-auto bottom-0 m-0 max-h-[85svh] w-full rounded-t-bo-xl pb-[calc(1.25rem+env(safe-area-inset-bottom))]',
        side === 'right' && 'fixed inset-y-0 right-0 left-auto m-0 h-svh w-full max-w-md',
        side === 'full' && 'fixed inset-0 m-0 h-svh w-full',
        className,
      )}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id={titleId} className="text-bo-title">{title}</h2>
        <Button type="button" variant="icon" icon="close" aria-label="Close" onClick={onClose} />
      </div>
      {children}
    </dialog>
  );
}
