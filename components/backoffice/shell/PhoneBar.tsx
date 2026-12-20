'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useState } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';
import { activeFor, sectionsFor, type NavSection } from '@/app/backoffice/nav';
import { Drawer } from '../ui/Drawer';
import { type NavBadges } from './SideNav';
import { ThemeChoice } from './TopBar';

/** The four places in the phone bar; everything else is under More. */
const BAR = [
  { id: 'home', label: 'Home', href: '/backoffice', icon: 'home', match: (s: string | null, item: string | null) => item === 'home' },
  { id: 'inbox', label: 'Inbox', href: '/backoffice/messages', icon: 'inbox', match: (s: string | null, item: string | null) => item === 'inbox' },
  { id: 'content', label: 'Content', href: '/backoffice/programmes', icon: 'edit_note', match: (s: string | null) => s === 'content' },
  { id: 'messages', label: 'Messages', href: '/backoffice/newsletters', icon: 'mail', match: (s: string | null) => s === 'communication' },
] as const;
const IN_SHEET = ['people', 'settings', 'advanced', 'system'];

/**
 * Phones (under 768px): the bottom bar with Home, Inbox, Content, Messages and More. More opens a sheet
 * with People, Settings, Advanced and System as foldable sections, then View the website, the theme and
 * Sign out. 64px tall plus the safe area.
 */
export function PhoneBar({ badges, isAdmin, preview, signOut }: { badges: NavBadges; isAdmin: boolean; preview: boolean; signOut: () => Promise<void> }) {
  const path = usePathname();
  const sections = sectionsFor(isAdmin);
  const here = activeFor(path, sections);
  const [more, setMore] = useState(false);
  useEffect(() => setMore(false), [path]);
  const sheet = sections.filter((s) => IN_SHEET.includes(s.id));
  const moreOn = !BAR.some((b) => b.match(here.section, here.item)) && (here.section != null || here.item != null || path.startsWith('/backoffice/settings'));
  const tab = 'relative flex min-h-12 flex-1 flex-col items-center justify-center gap-1 text-bo-caption';
  const pill = (on: boolean) => cn('flex h-8 w-14 items-center justify-center rounded-bo-pill transition-colors bo-ease', on && 'bg-bo-brand-tint text-bo-brand-strong');

  return (
    <>
      <nav aria-label="Back office" className="fixed inset-x-0 bottom-0 z-40 border-t border-bo-line bg-bo-surface pb-[env(safe-area-inset-bottom)] min-[48rem]:hidden">
        <ul className="flex h-16 items-stretch">
          {BAR.map((b) => {
            const on = b.match(here.section, here.item);
            const badge = b.id === 'inbox' ? badges.inbox : undefined;
            return (
              <li key={b.id} className="flex flex-1">
                <Link href={b.href} aria-current={on ? 'page' : undefined} aria-label={badge?.n ? `${b.label}, ${badge.label}` : undefined}
                  className={cn(tab, on ? 'text-bo-ink' : 'text-bo-ink-muted')}>
                  <span className={pill(on)}><Icon name={b.icon} size={24} /></span>
                  {b.label}
                  {badge?.n ? (
                    <span aria-hidden className="absolute top-1 left-1/2 ml-2 min-w-5 rounded-bo-pill bg-bo-brand px-1 text-center text-bo-caption leading-5 text-bo-on-brand tabular-nums">
                      {badge.n > 99 ? '99+' : badge.n}
                    </span>
                  ) : null}
                </Link>
              </li>
            );
          })}
          <li className="flex flex-1">
            <button type="button" onClick={() => setMore(true)} aria-haspopup="dialog" aria-expanded={more}
              className={cn(tab, moreOn ? 'text-bo-ink' : 'text-bo-ink-muted')}>
              <span className={pill(moreOn)}><Icon name="menu" size={24} /></span>
              More
            </button>
          </li>
        </ul>
      </nav>
      <Drawer open={more} onClose={() => setMore(false)} title="More" className="min-[48rem]:hidden">
        <div className="flex flex-col gap-1">
          {sheet.map((s) => <SheetSection key={s.id} s={s} item={here.item} current={here.section === s.id} />)}
          <hr className="my-2 border-bo-line" />
          <a href="/" target="_blank" rel="noopener noreferrer" className="flex min-h-12 items-center gap-3 rounded-bo-pill px-3 text-bo-nav text-bo-ink hover:bg-bo-surface-muted">
            <Icon name="open_in_new" size={20} className="text-bo-ink-muted" /> View the website <span className="sr-only">(opens in a new tab)</span>
          </a>
          <p className="px-3 pt-3 pb-1 text-bo-section text-bo-ink-muted uppercase">Theme</p>
          <ThemeChoice />
          <hr className="my-2 border-bo-line" />
          <form action={signOut}>
            <button disabled={preview} className="flex min-h-12 w-full items-center gap-3 rounded-bo-pill px-3 text-bo-nav text-bo-ink hover:bg-bo-surface-muted disabled:opacity-50">
              <Icon name="logout" size={20} className="text-bo-ink-muted" /> Sign out
            </button>
          </form>
        </div>
      </Drawer>
    </>
  );
}

function SheetSection({ s, item, current }: { s: NavSection; item: string | null; current: boolean }) {
  const [open, setOpen] = useState(current);
  const id = useId();
  return (
    <div>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}
        className="flex min-h-12 w-full items-center gap-3 rounded-bo-pill px-3 text-left text-bo-body-strong text-bo-ink hover:bg-bo-surface-muted">
        <Icon name={s.icon} size={20} className="text-bo-ink-muted" />
        <span className="flex-1">{s.label}</span>
        <Icon name="keyboard_arrow_down" size={20} className={cn('transition-transform bo-ease motion-reduce:transition-none', open ? 'rotate-0' : '-rotate-90')} />
      </button>
      <ul id={id} hidden={!open} className="flex flex-col gap-0.5 pb-2 pl-6">
        {s.items.map((l) => {
          const on = item === l.id;
          return (
            <li key={l.id}>
              <Link href={l.href} aria-current={on ? 'page' : undefined}
                className={cn('flex min-h-11 items-center gap-3 rounded-bo-pill px-3 text-bo-nav', on ? 'bg-bo-brand-tint text-bo-ink' : 'text-bo-ink hover:bg-bo-surface-muted')}>
                <span className="flex-1">{l.label}</span>
                {on && <span aria-hidden className="size-1.5 rounded-bo-pill bg-bo-brand" />}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
