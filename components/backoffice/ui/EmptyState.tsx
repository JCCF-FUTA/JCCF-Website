import { cn } from '@/lib/cn';

/** EmptyState: what an empty list says, and the one thing to do next. Dashed `line`, centred text. */
export function EmptyState({ title, children, action, className }: { title?: string; children?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center gap-3 rounded-bo-xl border border-dashed border-bo-line bg-bo-surface p-8 text-center', className)}>
      {title && <p className="text-bo-title text-bo-ink">{title}</p>}
      {children && <div className="max-w-[60ch] text-bo-body text-bo-ink-muted">{children}</div>}
      {action}
    </div>
  );
}
