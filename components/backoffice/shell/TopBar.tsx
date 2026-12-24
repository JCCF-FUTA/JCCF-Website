'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';
import { crumbsFor, sectionsFor } from '@/app/backoffice/nav';
import { Drawer } from '../ui/Drawer';
import { StatusChip } from '../ui/StatusChip';
import { useBoTheme, type ThemePref } from './theme';
import { SeasonalEffects } from '@/components/SeasonalEffects';

export type Me = { name: string | null; email: string; preview: boolean };
type NeedItem = { key: string; chip: string; title: string; href: string; meta: string };

const iconBtn = 'relative inline-flex size-11 shrink-0 items-center justify-center rounded-bo-pill text-bo-ink transition-colors bo-ease hover:bg-bo-surface';
const initial = (me: Me) => (me.name?.trim()[0] ?? me.email.trim()[0] ?? '?').toUpperCase();

/** Close a popover on Esc (focus back to its button) or a click outside it. */
function usePopover(open: boolean, close: () => void, box: React.RefObject<HTMLElement | null>, trigger: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { close(); trigger.current?.focus(); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const items = [...(box.current?.querySelectorAll<HTMLElement>('[data-menu] a, [data-menu] button') ?? [])];
      if (!items.length) return;
      e.preventDefault();
      const at = items.indexOf(document.activeElement as HTMLElement);
      items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key); };
  }, [open, close, box, trigger]);
}

/**
 * The top bar (DESIGN-BACKOFFICE.md › Layout). Laptops: where you are, search, the bell (what needs you),
 * a Live chip while the banner is on, the theme switch and your profile. Phones: logo (or Back on a detail
 * page), a search button and your avatar.
 */
export function TopBar({ me, isAdmin, live, bell, signOut }: {
  me: Me;
  isAdmin: boolean;
  live: boolean;
  /** How many things need you: the badge on the bell. */
  bell: { n: number; label: string };
  signOut: () => Promise<void>;
}) {
  const path = usePathname();
  const crumbs = crumbsFor(path, sectionsFor(isAdmin));
  const [searching, setSearching] = useState(false);
  useEffect(() => setSearching(false), [path]);

  return (
    <header className="sticky top-0 z-30 border-b border-bo-line bg-bo-surface min-[48rem]:static min-[48rem]:border-b-0 min-[48rem]:bg-transparent">
      {/* Phones */}
      <div className="flex h-16 items-center gap-1 px-3 min-[48rem]:hidden">
        {crumbs.parent ? (
          <Link href={crumbs.parent.href} className="inline-flex min-h-11 min-w-0 items-center gap-1 rounded-bo-pill pr-3 pl-1 text-bo-nav text-bo-ink hover:bg-bo-surface-muted">
            <Icon name="arrow_back" size={24} /> <span className="truncate">{crumbs.parent.label}</span>
          </Link>
        ) : (
          <Link href="/backoffice" aria-label="JCCF FUTA back office, Home" className="flex min-h-11 items-center gap-2 rounded-bo-pill pr-2">
            <Image src="/brand/jccf-logo-160.webp" alt="" width={32} height={32} className="size-8" />
            <span className="text-bo-body-strong">{crumbs.title}</span>
          </Link>
        )}
        <span className="flex-1" />
        {live && <LiveChip compact />}
        <SeasonalEffects backoffice />
        <button type="button" onClick={() => setSearching(true)} aria-label="Search" className={cn(iconBtn, 'hover:bg-bo-surface-muted')}>
          <Icon name="search" size={24} />
        </button>
        <Profile me={me} signOut={signOut} compact />
      </div>

      {/* Laptops and tablets */}
      <div className="hidden h-bo-topbar items-center gap-3 px-8 min-[48rem]:flex">
        <div className="min-w-0 flex-1">
          {crumbs.parent ? (
            <nav aria-label="Breadcrumb">
              <ol className="flex min-w-0 items-center gap-1 text-bo-nav">
                <li className="min-w-0 truncate"><Link href={crumbs.parent.href} className="rounded-bo-sm text-bo-ink-muted hover:text-bo-ink hover:underline">{crumbs.parent.label}</Link></li>
                <li aria-hidden className="text-bo-ink-muted"><Icon name="chevron_right" size={20} /></li>
                <li aria-current="page" className="truncate text-bo-ink">{crumbs.title}</li>
              </ol>
            </nav>
          ) : (
            <p className="truncate text-bo-title text-bo-ink">{crumbs.title}</p>
          )}
        </div>
        <form action="/backoffice/search" role="search" className="relative hidden min-[64rem]:block">
          <label htmlFor="bo-search" className="sr-only">Search the back office</label>
          <Icon name="search" size={20} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-bo-ink-muted" />
          <input id="bo-search" name="q" type="search" placeholder="Search programmes, people, messages"
            className="h-11 w-72 rounded-bo-pill border border-bo-line bg-bo-surface pr-4 pl-11 text-bo-body text-bo-ink placeholder:text-bo-ink-muted min-[80rem]:w-80" />
        </form>
        <Link href="/backoffice/search" aria-label="Search" className={cn(iconBtn, 'min-[64rem]:hidden')}><Icon name="search" size={24} /></Link>
        {live && <LiveChip />}
        <Bell bell={bell} />
        <SeasonalEffects backoffice />
        <ThemeButton />
        <Profile me={me} signOut={signOut} />
      </div>

      <Drawer open={searching} onClose={() => setSearching(false)} title="Search" side="full">
        <form action="/backoffice/search" role="search" className="flex flex-col gap-3">
          <label htmlFor="bo-search-phone" className="text-bo-small text-bo-ink-muted">Programmes, sermons, people, messages and opportunities</label>
          <input id="bo-search-phone" name="q" type="search" autoFocus placeholder="Search"
            className="h-12 w-full rounded-bo-pill border border-bo-line-strong bg-bo-surface-muted px-5 text-bo-body text-bo-ink placeholder:text-bo-ink-muted" />
          <button className="inline-flex min-h-11 items-center justify-center rounded-bo-pill bg-bo-ink px-5 text-bo-nav font-semibold text-bo-on-ink">Search</button>
        </form>
      </Drawer>
    </header>
  );
}

function LiveChip({ compact }: { compact?: boolean }) {
  return (
    <Link href="/backoffice" className="rounded-bo-pill" aria-label="Live banner is on. Open Home to end it.">
      <StatusChip tone="success" pulse>{compact ? 'Live' : 'Live now'}</StatusChip>
    </Link>
  );
}

/** The bell: how many things need you, and the list when opened (loaded fresh each time). */
function Bell({ bell }: { bell: { n: number; label: string } }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NeedItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);
  usePopover(open, () => setOpen(false), box, trigger);

  useEffect(() => {
    if (!open) return;
    let gone = false;
    setFailed(false);
    fetch('/backoffice/needs', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { needs: NeedItem[] }) => { if (!gone) setItems(d.needs); })
      .catch(() => { if (!gone) setFailed(true); });
    return () => { gone = true; };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button ref={trigger} type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={id}
        aria-label={bell.n ? `Needs you: ${bell.label}` : 'Needs you: nothing waiting'} className={iconBtn}>
        <Icon name="notifications" size={24} />
        {bell.n > 0 && (
          <span aria-hidden className="absolute top-1 right-1 min-w-5 rounded-bo-pill bg-bo-brand px-1 text-center text-bo-caption leading-5 text-bo-on-brand tabular-nums">
            {bell.n > 99 ? '99+' : bell.n}
          </span>
        )}
      </button>
      {open && (
        <div id={id} data-menu className="absolute top-full right-0 z-40 mt-2 flex w-96 max-w-[calc(100vw-2rem)] flex-col rounded-bo-lg border border-bo-line bg-bo-surface p-2 text-bo-ink shadow-bo-pop">
          <p className="px-3 pt-2 pb-1 text-bo-section text-bo-ink-muted uppercase">Needs you</p>
          {failed ? (
            <p className="px-3 py-3 text-bo-small text-bo-ink-muted">The list didn’t load. Home has it too.</p>
          ) : items == null ? (
            <p className="px-3 py-3 text-bo-small text-bo-ink-muted" role="status">Loading…</p>
          ) : items.length === 0 ? (
            <p className="px-3 py-3 text-bo-small text-bo-ink-muted">Nothing needs you. Thank you.</p>
          ) : (
            <ul className="flex max-h-96 flex-col overflow-y-auto">
              {items.slice(0, 8).map((n) => (
                <li key={n.key}>
                  <Link href={n.href} onClick={() => setOpen(false)} className="flex min-h-11 flex-col gap-0.5 rounded-bo-sm px-3 py-2 hover:bg-bo-surface-muted">
                    <span className="text-bo-caption text-bo-ink-muted">{n.chip}{n.meta ? ` · ${n.meta}` : ''}</span>
                    <span className="text-bo-small text-bo-ink">{n.title}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Link href="/backoffice" onClick={() => setOpen(false)} className="mt-1 flex min-h-11 items-center justify-center rounded-bo-sm text-bo-nav text-bo-brand-strong hover:bg-bo-brand-tint">
            {items && items.length > 8 ? `See all ${items.length} on Home` : 'Open Home'}
          </Link>
        </div>
      )}
    </div>
  );
}

/** Light ↔ dark in one click. "Match my device" is in the profile menu. */
function ThemeButton() {
  const { dark, set } = useBoTheme();
  return (
    <button type="button" onClick={() => set(dark ? 'light' : 'dark')} aria-label={dark ? 'Use the light theme' : 'Use the dark theme'} className={iconBtn}>
      <Icon name={dark ? 'light_mode' : 'dark_mode'} size={24} />
    </button>
  );
}

const THEMES: { value: ThemePref; label: string; icon: string }[] = [
  { value: 'light', label: 'Light', icon: 'light_mode' },
  { value: 'dark', label: 'Dark', icon: 'dark_mode' },
  { value: 'system', label: 'Match my device', icon: 'contrast' },
];

/** Theme choice as three radio-like buttons (the profile menu and the phone More sheet). */
export function ThemeChoice({ className }: { className?: string }) {
  const { pref, set } = useBoTheme();
  return (
    <div role="group" aria-label="Theme" className={cn('flex flex-col', className)}>
      {THEMES.map((t) => (
        <button key={t.value} type="button" aria-pressed={pref === t.value} onClick={() => set(t.value)}
          className="flex min-h-11 w-full items-center gap-3 rounded-bo-sm px-3 text-left text-bo-nav text-bo-ink hover:bg-bo-surface-muted">
          <Icon name={t.icon} size={20} className="text-bo-ink-muted" />
          <span className="flex-1">{t.label}</span>
          {pref === t.value && <Icon name="check" size={20} />}
        </button>
      ))}
    </div>
  );
}

function Profile({ me, signOut, compact }: { me: Me; signOut: () => Promise<void>; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);
  usePopover(open, () => setOpen(false), box, trigger);
  const avatar = (
    <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-bo-pill bg-bo-brand-tint text-bo-body-strong text-bo-brand-strong">{initial(me)}</span>
  );
  const item = 'flex min-h-11 w-full items-center gap-3 rounded-bo-sm px-3 text-left text-bo-nav text-bo-ink hover:bg-bo-surface-muted disabled:opacity-50';

  return (
    <div ref={box} className="relative">
      <button ref={trigger} type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={id} aria-label="Your account"
        className={cn('flex min-h-11 items-center gap-2 rounded-bo-pill transition-colors bo-ease',
          compact ? 'size-11 justify-center hover:bg-bo-surface-muted' : 'border border-bo-line bg-bo-surface py-1 pr-3 pl-1 hover:bg-bo-surface-muted')}>
        {avatar}
        {!compact && (
          <span className="hidden max-w-44 min-w-0 flex-col text-left min-[80rem]:flex">
            <span className="truncate text-bo-nav text-bo-ink">{me.name ?? 'Signed in'}</span>
            <span className="truncate text-bo-caption text-bo-ink-muted">{me.email}</span>
          </span>
        )}
        {!compact && <Icon name="keyboard_arrow_down" size={20} className="text-bo-ink-muted" />}
      </button>
      {open && (
        <div id={id} data-menu className="absolute top-full right-0 z-40 mt-2 flex w-72 max-w-[calc(100vw-2rem)] flex-col rounded-bo-lg border border-bo-line bg-bo-surface p-2 text-bo-ink shadow-bo-pop">
          <div className="flex items-center gap-3 px-3 py-2">
            {avatar}
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-bo-body-strong">{me.name ?? 'Signed in'}</span>
              <span className="truncate text-bo-small text-bo-ink-muted" title={me.email}>{me.email}</span>
            </span>
          </div>
          <hr className="my-1 border-bo-line" />
          <Link href="/backoffice/settings" className={item}><Icon name="settings" size={20} className="text-bo-ink-muted" /> Settings</Link>
          <a href="/" target="_blank" rel="noopener noreferrer" className={item}>
            <Icon name="open_in_new" size={20} className="text-bo-ink-muted" /> View the website <span className="sr-only">(opens in a new tab)</span>
          </a>
          <hr className="my-1 border-bo-line" />
          <p className="px-3 pt-1 pb-1 text-bo-section text-bo-ink-muted uppercase">Theme</p>
          <ThemeChoice />
          <hr className="my-1 border-bo-line" />
          <form action={signOut}>
            <button disabled={me.preview} className={item}><Icon name="logout" size={20} className="text-bo-ink-muted" /> Sign out</button>
          </form>
        </div>
      )}
    </div>
  );
}
