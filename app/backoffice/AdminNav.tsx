'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';
import { BackButton } from '@/components/site/BackButton';
import { signOut } from './actions';
import { locate, SECTIONS, type Badge } from './sections';

/** A badge's count and what it means in words ("2 unread messages · 1 prayer request"). */
export type BadgeInfo = { n: number; label: string };
type Badges = Partial<Record<Badge, BadgeInfo>>;

function Count({ b, className }: { b?: BadgeInfo; className?: string }) {
  if (!b?.n) return null;
  return (
    <span title={b.label} className={cn('min-w-6 rounded-full bg-primary px-1.5 text-center text-label-sm leading-6 text-on-primary tabular-nums', className)}>
      <span aria-hidden>{b.n}</span><span className="sr-only">{b.label}</span>
    </span>
  );
}

/** Wide screens (768px and up): the sidebar list of the six places. */
export function AdminNav({ badges }: { badges: Badges }) {
  const here = locate(usePathname());
  return (
    <nav aria-label="Back office" className="hidden min-[48rem]:block">
      <ul className="flex flex-col gap-1">
        {SECTIONS.map((s) => (
          <li key={s.key}>
            <Link href={s.href} aria-current={here?.section.key === s.key ? 'page' : undefined}
              className={cn('flex h-12 items-center gap-3 rounded-full px-3 text-label-lg font-semibold transition-colors',
                here?.section.key === s.key ? 'bg-primary-container text-on-primary-container' : 'text-on-surface hover:bg-surface-container')}>
              <Icon name={s.icon} size={20} />
              <span className="flex-1">{s.label}</span>
              <Count b={s.badge ? badges[s.badge] : undefined} />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * Phones (under 768px): a bottom tab bar with Home, Inbox, Content, Messages and More. More opens a sheet
 * with People, Settings, View the website and Sign out. 64px tall plus the safe area; every target 48px+.
 */
export function PhoneTabBar({ badges, email, preview }: { badges: Badges; email: string; preview: boolean }) {
  const path = usePathname();
  const here = locate(path);
  const [more, setMore] = useState(false);
  const sheet = useRef<HTMLDialogElement>(null);
  useEffect(() => setMore(false), [path]);
  useEffect(() => {
    const d = sheet.current;
    if (!d) return;
    if (more && !d.open) d.showModal();
    if (!more && d.open) d.close();
  }, [more]);
  const inBar = SECTIONS.filter((s) => s.bar);
  const rest = SECTIONS.filter((s) => !s.bar);
  const moreActive = rest.some((s) => s.key === here?.section.key);
  const tab = 'relative flex min-h-12 flex-1 flex-col items-center justify-center gap-0.5 text-label-sm font-semibold';

  return (
    <>
      <nav aria-label="Back office" className="fixed inset-x-0 bottom-0 z-40 border-t border-outline-variant bg-surface pb-[env(safe-area-inset-bottom)] min-[48rem]:hidden">
        <ul className="flex h-16 items-stretch">
          {inBar.map((s) => {
            const on = here?.section.key === s.key;
            const b = s.badge ? badges[s.badge] : undefined;
            return (
              <li key={s.key} className="flex flex-1">
                <Link href={s.href} aria-current={on ? 'page' : undefined} className={cn(tab, on ? 'text-on-surface' : 'text-on-surface-variant')}>
                  <span className={cn('flex h-8 w-14 items-center justify-center rounded-full', on && 'bg-primary-container text-on-primary-container')}>
                    <Icon name={s.icon} size={24} />
                  </span>
                  {s.label}
                  {b?.n ? <Count b={b} className="absolute top-1 left-1/2 ml-2" /> : null}
                </Link>
              </li>
            );
          })}
          <li className="flex flex-1">
            <button type="button" onClick={() => setMore(true)} aria-haspopup="dialog" aria-expanded={more}
              className={cn(tab, moreActive ? 'text-on-surface' : 'text-on-surface-variant')}>
              <span className={cn('flex h-8 w-14 items-center justify-center rounded-full', moreActive && 'bg-primary-container text-on-primary-container')}>
                <Icon name="menu" size={24} />
              </span>
              More
            </button>
          </li>
        </ul>
      </nav>
      <dialog ref={sheet} onClose={() => setMore(false)} onClick={(e) => { if (e.target === e.currentTarget) setMore(false); }}
        aria-label="More" className="fixed inset-x-0 top-auto bottom-0 m-0 w-full max-w-none rounded-t-3xl bg-surface p-0 text-on-surface backdrop:bg-black/40 min-[48rem]:hidden">
        <div className="flex flex-col gap-1 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <p className="truncate px-4 pt-2 pb-1 text-body-sm text-on-surface-variant" title={email}>{email}</p>
          {rest.map((s) => (
            <Link key={s.key} href={s.href} aria-current={here?.section.key === s.key ? 'page' : undefined}
              className="flex h-14 items-center gap-4 rounded-full px-4 text-body-lg font-semibold hover:bg-surface-container">
              <Icon name={s.icon} size={24} /> {s.label}
            </Link>
          ))}
          <a href="/" target="_blank" rel="noopener noreferrer" className="flex h-14 items-center gap-4 rounded-full px-4 text-body-lg font-semibold text-primary hover:bg-surface-container">
            <Icon name="open_in_new" size={24} /> View the website
          </a>
          <form action={signOut}>
            <button disabled={preview} className="flex h-14 w-full items-center gap-4 rounded-full px-4 text-body-lg font-semibold hover:bg-surface-container disabled:opacity-50">
              <Icon name="logout" size={24} /> Sign out
            </button>
          </form>
          <button type="button" onClick={() => setMore(false)} className="mt-1 flex h-12 items-center justify-center rounded-full border border-outline-variant text-label-lg font-semibold">Close</button>
        </div>
      </dialog>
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
            className={cn('inline-flex h-12 shrink-0 items-center rounded-full px-4 text-label-lg font-semibold', on ? 'bg-primary-container text-on-primary-container' : 'hover:bg-surface-container')}>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** "Back" only on detail pages: not on a section's own pages (its tabs). */
export function DetailBack() {
  const path = usePathname();
  const isTabPage = SECTIONS.some((s) => s.href === path || s.tabs.some((t) => t.href === path));
  if (isTabPage) return null;
  return <BackButton className="mb-4" />;
}
