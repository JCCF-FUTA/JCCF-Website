'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';
import { Button, buttonClass, type ButtonVariant } from './Button';

/**
 * ConfirmDialog: asks before something that's hard to undo. A native <dialog> opened as a modal, so focus
 * stays inside it and Esc closes it. Cancel has focus first. `shadow-pop`, like every floating layer.
 */
export function ConfirmDialog({ open, title, children, confirmLabel = 'Yes', cancelLabel = 'Cancel', tone = 'danger', onConfirm, onClose }: {
  open: boolean;
  title: string;
  children?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  onConfirm: () => void;
  onClose: () => void;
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
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-bo-xl bg-bo-surface p-6 text-bo-ink shadow-bo-pop backdrop:bg-bo-ink/40"
      onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <h2 id={titleId} className="text-bo-title">{title}</h2>
      {children && <div className="mt-2 text-bo-body text-bo-ink-muted">{children}</div>}
      <div className="mt-6 flex flex-col-reverse gap-2 min-[40rem]:flex-row min-[40rem]:justify-end">
        <Button type="button" variant="secondary" onClick={onClose} autoFocus>{cancelLabel}</Button>
        <Button type="button" variant={tone === 'danger' ? 'danger-solid' : 'primary'} onClick={onConfirm}>{confirmLabel}</Button>
      </div>
    </dialog>
  );
}

/**
 * A submit button that asks first (deletes, removals). Inside any form, server actions included: after
 * "yes" it submits the form it belongs to. Without JavaScript it submits straight away.
 */
export function ConfirmButton({ question, body, confirmLabel, icon, children, className, variant = 'text', tone = 'danger', disabled }: {
  question: string;
  body?: React.ReactNode;
  confirmLabel?: string;
  icon?: string;
  children: React.ReactNode;
  className?: string;
  variant?: ButtonVariant;
  tone?: 'danger' | 'primary';
  disabled?: boolean;
}) {
  const { pending } = useFormStatus();
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const confirmed = useRef(false);
  const label = confirmLabel ?? (typeof children === 'string' ? children : 'Yes');
  return (
    <>
      <button ref={btn} type="submit" disabled={pending || disabled}
        onClick={(e) => {
          if (confirmed.current) { confirmed.current = false; return; }
          e.preventDefault();
          setOpen(true);
        }}
        className={cn(buttonClass(variant), className)}>
        {pending ? <Icon name="progress_activity" size={20} className="animate-spin" /> : icon && <Icon name={icon} size={20} />}
        {children}
      </button>
      <ConfirmDialog open={open} title={question} confirmLabel={label} tone={tone} onClose={() => setOpen(false)}
        onConfirm={() => {
          setOpen(false);
          confirmed.current = true;
          const b = btn.current;
          if (b?.form) b.form.requestSubmit(b); else b?.click();
          confirmed.current = false;
        }}>
        {body}
      </ConfirmDialog>
    </>
  );
}
