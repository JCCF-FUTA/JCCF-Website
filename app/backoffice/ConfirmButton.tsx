'use client';

import { useFormStatus } from 'react-dom';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';

/** Submit button that asks first (for deletes). Without JavaScript it submits straight away. */
export function ConfirmButton({ question, icon, children, className }: { question: string; icon?: string; children: React.ReactNode; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      disabled={pending}
      onClick={(e) => { if (!window.confirm(question)) e.preventDefault(); }}
      className={cn('state-layer inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-full px-3 text-label-lg font-semibold text-primary disabled:opacity-50', className)}
    >
      {pending ? <Icon name="progress_activity" size={20} className="animate-spin" /> : icon && <Icon name={icon} size={20} />}
      {children}
    </button>
  );
}
