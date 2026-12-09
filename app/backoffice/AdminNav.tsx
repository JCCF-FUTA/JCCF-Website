'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';

export type NavGroup = { label?: string; items: { href: string; label: string; icon: string; badge?: number }[] };

/** Sidebar on wide screens, a scrolling tab row on phones. Highlights the current section. */
export function AdminNav({ groups }: { groups: NavGroup[] }) {
  const path = usePathname();
  const active = (href: string) => (href === '/backoffice' ? path === '/backoffice' : path === href || path.startsWith(`${href}/`));
  const all = groups.flatMap((g) => g.items);
  return (
    <>
      <nav aria-label="Admin" className="flex gap-1 overflow-x-auto px-4 pb-2 expanded:hidden">
        {all.map((l) => (
          <Link key={l.href} href={l.href} aria-current={active(l.href) ? 'page' : undefined}
            className={cn('inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-label-lg font-semibold', active(l.href) ? 'bg-primary-container text-on-primary-container' : 'hover:bg-surface-container')}>
            <Icon name={l.icon} size={20} /> {l.label}
            {!!l.badge && <span className="rounded-full bg-primary px-1.5 text-label-sm text-on-primary tabular-nums">{l.badge}</span>}
          </Link>
        ))}
      </nav>
      <nav aria-label="Admin" className="hidden flex-col gap-6 expanded:flex">
        {groups.map((g, i) => (
          <div key={g.label ?? i} className="flex flex-col gap-1">
            {g.label && <p className="px-3 pb-1 text-label-md font-semibold uppercase text-on-surface-variant">{g.label}</p>}
            {g.items.map((l) => (
              <Link key={l.href} href={l.href} aria-current={active(l.href) ? 'page' : undefined}
                className={cn('flex h-11 items-center gap-3 rounded-full px-3 text-label-lg font-semibold transition-colors', active(l.href) ? 'bg-primary-container text-on-primary-container' : 'text-on-surface hover:bg-surface-container')}>
                <Icon name={l.icon} size={20} />
                <span className="flex-1">{l.label}</span>
                {!!l.badge && <span className="min-w-6 rounded-full bg-primary px-1.5 text-center text-label-sm leading-6 text-on-primary tabular-nums">{l.badge}</span>}
              </Link>
            ))}
          </div>
        ))}
      </nav>
    </>
  );
}
