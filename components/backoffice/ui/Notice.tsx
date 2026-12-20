import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';

/**
 * Notice: a short message in the page flow (saved, set-up needed, something failed). Tinted panel, ink text,
 * the icon carries the tone. Errors are announced (role="alert"); a success is a status.
 */
export type NoticeTone = 'info' | 'warn' | 'error' | 'success';

const TONE: Record<NoticeTone, { box: string; icon: string; name: string }> = {
  info: { box: 'bg-bo-info-tint', icon: 'text-bo-info', name: 'info' },
  warn: { box: 'bg-bo-warning-tint', icon: 'text-bo-warning', name: 'warning' },
  error: { box: 'bg-bo-danger-tint', icon: 'text-bo-danger', name: 'error' },
  success: { box: 'bg-bo-success-tint', icon: 'text-bo-success', name: 'check_circle' },
};

export function Notice({ tone = 'info', title, children, className }: { tone?: NoticeTone; title?: string; children?: React.ReactNode; className?: string }) {
  const t = TONE[tone];
  return (
    <div className={cn('flex gap-3 rounded-bo-md p-4 text-bo-body text-bo-ink', t.box, className)}
      role={tone === 'error' ? 'alert' : tone === 'success' ? 'status' : undefined}>
      <Icon name={t.name} size={20} className={cn('mt-0.5 shrink-0', t.icon)} />
      <div className="flex min-w-0 flex-col gap-1">
        {title && <p className="text-bo-body-strong">{title}</p>}
        {children && <div className="min-w-0 break-words">{children}</div>}
      </div>
    </div>
  );
}
