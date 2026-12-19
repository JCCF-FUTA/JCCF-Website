import Link from 'next/link';
import { cn } from '@/lib/cn';

const PAGES = [
  { key: 'automatic', label: 'Automatic emails', href: '/backoffice/automations' },
  { key: 'sending', label: 'Sending room', href: '/backoffice/sending' },
  { key: 'announcements', label: 'Saturday announcements', href: '/backoffice/announcements' },
] as const;

/** Messages → Automatic & sending: the three parts of the tab, as links on the page (no third menu level). */
export function AutoNav({ current }: { current: (typeof PAGES)[number]['key'] }) {
  return (
    <nav aria-label="Automatic & sending" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
      {PAGES.map((p) => (
        <Link key={p.key} href={p.href} aria-current={current === p.key ? 'page' : undefined}
          className={cn('inline-flex h-12 shrink-0 items-center rounded-full px-4 text-label-lg font-semibold', current === p.key ? 'bg-primary-container text-on-primary-container' : 'hover:bg-surface-container')}>
          {p.label}
        </Link>
      ))}
    </nav>
  );
}
