import Link from 'next/link';
import { cn } from '@/lib/cn';

const TABS = [
  { key: 'programmes', label: 'Programmes', href: '/backoffice/programmes' },
  { key: 'sermons', label: 'Sermons', href: '/backoffice/sermons' },
  { key: 'import', label: 'Import', href: '/backoffice/programmes/import' },
] as const;

/** Programmes & Sermons: one section, three tabs. */
export function ProgrammesTabs({ current }: { current: (typeof TABS)[number]['key'] }) {
  return (
    <nav aria-label="Programmes & Sermons" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
      {TABS.map((t) => (
        <Link key={t.key} href={t.href} aria-current={current === t.key ? 'page' : undefined}
          className={cn('inline-flex h-10 shrink-0 items-center rounded-full px-4 text-label-lg font-semibold', current === t.key ? 'bg-primary-container text-on-primary-container' : 'hover:bg-surface-container')}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
