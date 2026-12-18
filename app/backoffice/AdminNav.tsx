'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';
import { locate, SECTIONS, type Badge } from './sections';

type Badges = Partial<Record<Badge, number>>;

function Count({ n, className }: { n?: number; className?: string }) {
  if (!n) return null;
  return <span className={cn('min-w-6 rounded-full bg-primary px-1.5 text-center text-label-sm leading-6 text-on-primary tabular-nums', className)}>{n}<span className="sr-only"> new</span></span>;
}

function SectionLinks({ badges, current, onPick }: { badges: Badges; current: string | undefined; onPick?: () => void }) {
  return (
    <ul className="flex flex-col gap-1">
      {SECTIONS.map((s) => (
        <li key={s.key}>
          <Link href={s.href} onClick={onPick} aria-current={current === s.key ? 'page' : undefined}
            className={cn('flex h-12 items-center gap-3 rounded-full px-4 text-label-lg font-semibold transition-colors expanded:h-11 expanded:px-3',
              current === s.key ? 'bg-primary-container text-on-primary-container' : 'text-on-surface hover:bg-surface-container')}>
            <Icon name={s.icon} size={20} />
            <span className="flex-1">{s.label}</span>
            <Count n={s.badge ? badges[s.badge] : undefined} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Wide screens: the sidebar. Phones: a Menu button that opens the same list (it closes when you pick one). */
export function AdminNav({ badges }: { badges: Badges }) {
  const path = usePathname();
  const here = locate(path);
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
  const waiting = Object.values(badges).reduce((a, b) => a + (b ?? 0), 0);

  return (
    <>
      <div className="px-4 pb-3 expanded:hidden">
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="admin-menu"
          className="flex h-12 w-full items-center gap-3 rounded-full border border-outline-variant px-4 text-left text-label-lg font-semibold">
          <Icon name={open ? 'close' : 'menu'} size={20} />
          <span className="flex-1 truncate">{here?.section.label ?? 'Menu'}</span>
          {!open && <Count n={waiting} />}
          <span className="text-on-surface-variant">{open ? 'Close' : 'Menu'}</span>
        </button>
        {open && (
          <nav id="admin-menu" aria-label="Admin" className="mt-2 rounded-3xl border border-outline-variant bg-surface p-2">
            <SectionLinks badges={badges} current={here?.section.key} onPick={() => setOpen(false)} />
            <a href="/" target="_blank" rel="noopener noreferrer" className="mt-1 flex h-12 items-center gap-3 rounded-full px-4 text-label-lg font-semibold text-primary hover:bg-surface-container">
              <Icon name="open_in_new" size={20} /> View the website
            </a>
          </nav>
        )}
      </div>
      <nav aria-label="Admin" className="hidden expanded:block">
        <SectionLinks badges={badges} current={here?.section.key} />
      </nav>
    </>
  );
}

/** The tabs of the current section, above the page (only for sections with more than one). */
export function SectionTabs() {
  const path = usePathname();
  const here = locate(path);
  if (!here || here.section.tabs.length < 2) return null;
  return (
    <nav aria-label={here.section.label} className="-mx-1 mb-6 flex gap-1 overflow-x-auto px-1 pb-1">
      {here.section.tabs.map((t) => {
        const on = here.tab === t;
        return (
          <Link key={t.href} href={t.href} aria-current={on ? 'page' : undefined}
            className={cn('inline-flex h-10 shrink-0 items-center rounded-full px-4 text-label-lg font-semibold', on ? 'bg-primary-container text-on-primary-container' : 'hover:bg-surface-container')}>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
