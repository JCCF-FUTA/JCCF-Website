import Link from 'next/link';
import { cn } from '@/lib/cn';

export type TabItem = { label: string; href: string; current?: boolean; count?: number };

/**
 * Tabs: pill tabs for sub-views inside a page. The current tab is the black (ink) pill. At most 5: more
 * than that become sections on the page. They scroll sideways inside their own row on narrow phones, never
 * the page.
 */
export function Tabs({ label, items, className }: { label: string; items: TabItem[]; className?: string }) {
  if (process.env.NODE_ENV !== 'production' && items.length > 5) console.warn(`[backoffice] Tabs “${label}” has ${items.length} tabs; the design system allows 5.`);
  return (
    <nav aria-label={label} className={cn('-mx-1 overflow-x-auto px-1 pb-1', className)}>
      <ul className="flex w-max gap-1">
        {items.map((t) => (
          <li key={t.href}>
            <Link href={t.href} aria-current={t.current ? 'page' : undefined}
              className={cn('inline-flex min-h-11 items-center gap-2 rounded-bo-pill px-4 text-bo-nav transition-colors bo-ease',
                t.current ? 'bg-bo-ink text-bo-on-ink' : 'text-bo-ink hover:bg-bo-surface-muted')}>
              {t.label}
              {t.count != null && t.count > 0 && <span className={cn('rounded-bo-pill px-1.5 text-bo-caption tabular-nums', t.current ? 'bg-bo-on-ink/20' : 'bg-bo-surface-muted text-bo-ink-muted')}>{t.count}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
