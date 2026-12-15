import Link from 'next/link';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';

/** Shared pieces for the admin pages: plain and functional (DESIGN §12 Owner pages). */

export function PageTitle({ title, intro, actions }: { title: string; intro?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-8 flex flex-col gap-4 medium:flex-row medium:items-end medium:justify-between">
      <div className="flex flex-col gap-1">
        <h1 className="text-headline-sm font-semibold">{title}</h1>
        {intro && <p className="max-w-[70ch] text-body-lg text-on-surface-variant">{intro}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Notice({ tone = 'info', title, children, className }: { tone?: 'info' | 'warn' | 'error'; title?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('flex gap-3 rounded-xl p-4 text-body-md', tone === 'error' ? 'border border-error bg-error-container text-on-error-container' : tone === 'warn' ? 'bg-tertiary-container text-on-tertiary-container' : 'bg-surface-container text-on-surface', className)} role={tone === 'error' ? 'alert' : tone === 'warn' ? 'note' : undefined}>
      <Icon name={tone === 'error' ? 'error' : 'info'} size={20} className="mt-px shrink-0" />
      <div className="flex flex-col gap-1">
        {title && <p className="font-semibold">{title}</p>}
        <div>{children}</div>
      </div>
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-dashed border-outline-variant bg-surface p-8 text-center text-body-lg text-on-surface-variant">{children}</p>;
}

/** Pill button for admin actions. `href` makes it a link. */
export function AdminButton({ href, icon, children, variant = 'filled', type = 'submit', className, external, ...rest }: {
  href?: string;
  icon?: string;
  children: React.ReactNode;
  variant?: 'filled' | 'outlined' | 'text' | 'danger';
  type?: 'submit' | 'button';
  className?: string;
  external?: boolean;
} & Omit<React.ComponentProps<'button'>, 'type' | 'className' | 'children'>) {
  const cls = cn(
    'state-layer inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-full px-4 text-label-lg font-semibold transition-colors disabled:pointer-events-none disabled:opacity-50',
    variant === 'filled' && 'bg-primary text-on-primary',
    variant === 'outlined' && 'border border-outline-variant bg-surface text-on-surface',
    variant === 'text' && 'text-primary',
    variant === 'danger' && 'border border-error text-error',
    className,
  );
  const inner = <>{icon && <Icon name={icon} size={20} />}{children}</>;
  if (href) {
    return external
      ? <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>{inner}<span className="sr-only"> (opens in a new tab)</span></a>
      : <Link href={href} className={cls}>{inner}</Link>;
  }
  return <button type={type} className={cls} {...rest}>{inner}</button>;
}

export function StatusPill({ tone, children }: { tone: 'ok' | 'off' | 'warn' | 'neutral'; children: React.ReactNode }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-label-md font-semibold',
      tone === 'ok' && 'bg-[#dcf5e3] text-[#0b5a28]',
      tone === 'off' && 'bg-surface-container-high text-on-surface-variant',
      tone === 'warn' && 'bg-tertiary-container text-on-tertiary-container',
      tone === 'neutral' && 'bg-primary-container text-on-primary-container')}>
      {children}
    </span>
  );
}

export function Panel({ title, action, children, className }: { title?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-2xl border border-outline-variant bg-surface p-5 medium:p-6', className)}>
      {(title || action) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title && <h2 className="text-title-md font-semibold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
