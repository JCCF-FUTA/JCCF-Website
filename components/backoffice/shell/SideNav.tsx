'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';
import { activeFor, NAV_STORAGE, NAV_TOP, openSections, parseOpen, sectionsFor, type NavLink, type NavSection, type SectionId } from '@/app/backoffice/nav';
import { setRailAttr } from './theme';

/** A badge's count and what it means in words ("2 unread messages · 1 prayer request"). */
export type BadgeInfo = { n: number; label: string };
export type NavBadges = { inbox?: BadgeInfo };

export function Count({ b, className }: { b?: BadgeInfo; className?: string }) {
  if (!b?.n) return null;
  return (
    <span title={b.label} className={cn('min-w-6 rounded-bo-pill bg-bo-brand px-1.5 text-center text-bo-caption leading-6 text-bo-on-brand tabular-nums', className)}>
      <span aria-hidden>{b.n > 99 ? '99+' : b.n}</span><span className="sr-only">{b.label}</span>
    </span>
  );
}

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));
};

/** The nav's open sections and folded state, kept in localStorage (read after mount, never on the server). */
function useNavState(sections: NavSection[], current: SectionId | null) {
  const [open, setOpen] = useState<SectionId[]>(() => openSections(null, current, sections));
  const [rail, setRail] = useState(false);
  const loaded = useRef(false);

  useEffect(() => {
    let saved: SectionId[] | null = null;
    try { saved = parseOpen(localStorage.getItem(NAV_STORAGE.open)); } catch { /* private mode */ }
    setOpen(openSections(saved, current, sections));
    setRail(document.querySelector('[data-bo]')?.getAttribute('data-nav-rail') === 'true');
    loaded.current = true;
    // Only on mount (later page changes are handled below), so `current` and `sections` are left out on purpose.
  }, []);

  // The current page's section always opens.
  useEffect(() => {
    if (loaded.current && current) setOpen((o) => (o.includes(current) ? o : [...o, current]));
  }, [current]);

  const toggle = useCallback((id: SectionId) => {
    setOpen((o) => {
      const next = o.includes(id) ? o.filter((x) => x !== id) : [...o, id];
      try { localStorage.setItem(NAV_STORAGE.open, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, []);

  const toggleRail = useCallback(() => {
    setRail((r) => {
      const next = !r;
      setRailAttr(next);
      try { localStorage.setItem(NAV_STORAGE.rail, String(next)); } catch { /* ignore */ }
      return next;
    });
  }, []);

  return { open, toggle, rail, toggleRail };
}

/**
 * The side nav (768px and up; DESIGN-BACKOFFICE.md › Layout). Full width (256px) or folded to the 76px icon
 * rail. Between 768 and 1023px it is always the rail. Which one shows is decided in CSS by the `bo-rail:`
 * variant (data-nav-rail on the back office root), so there's no flash on load.
 */
export function SideNav({ badges, isAdmin }: { badges: NavBadges; isAdmin: boolean }) {
  const path = usePathname();
  const sections = sectionsFor(isAdmin);
  const here = activeFor(path, sections);
  const { open, toggle, rail, toggleRail } = useNavState(sections, here.section);

  // `[` folds and unfolds the nav (laptops only, never while typing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '[' || e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
      if (!window.matchMedia('(min-width: 64rem)').matches) return;
      e.preventDefault();
      toggleRail();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleRail]);

  return (
    <aside className={cn(
      'sticky top-0 hidden h-svh shrink-0 flex-col border-r border-bo-line bg-bo-surface transition-[width] bo-ease motion-reduce:transition-none min-[48rem]:flex',
      'w-bo-nav bo-rail:w-bo-rail',
      'min-[80rem]:top-6 min-[80rem]:h-[calc(100svh-3rem)] min-[80rem]:rounded-l-bo-shell min-[80rem]:border-r-0',
    )}>
      <div className="flex h-bo-topbar shrink-0 items-center px-5 bo-rail:justify-center bo-rail:px-0">
        <Link href="/backoffice" className="flex items-center gap-3 rounded-bo-pill" aria-label="JCCF FUTA back office, Home">
          <Image src="/brand/jccf-logo-160.webp" alt="" width={36} height={36} className="size-9" />
          <span className="text-bo-body-strong leading-tight bo-rail:hidden">JCCF FUTA<span className="block text-bo-caption text-bo-ink-muted">Back office</span></span>
        </Link>
      </div>

      {/* Full nav */}
      <nav aria-label="Back office" className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pb-3 bo-rail:hidden">
        <ul className="flex flex-col gap-0.5">
          {NAV_TOP.map((l) => <li key={l.id}><Item link={l} on={here.item === l.id} badge={l.badge ? badges[l.badge] : undefined} /></li>)}
        </ul>
        {sections.map((s) => <Section key={s.id} s={s} open={open.includes(s.id)} onToggle={() => toggle(s.id)} item={here.item} />)}
      </nav>

      {/* Rail */}
      <nav aria-label="Back office" className="hidden min-h-0 flex-1 flex-col items-center gap-1 py-1 bo-rail:flex">
        {NAV_TOP.map((l) => (
          <RailLink key={l.id} href={l.href} icon={l.icon} label={l.label} on={here.item === l.id} badge={l.badge ? badges[l.badge] : undefined} />
        ))}
        <span aria-hidden className="my-2 h-px w-8 bg-bo-line" />
        {sections.map((s) => <RailSection key={s.id} s={s} on={here.section === s.id} item={here.item} path={path} />)}
      </nav>

      <div className="flex shrink-0 flex-col gap-0.5 border-t border-bo-line p-3 bo-rail:items-center">
        <a href="/" target="_blank" rel="noopener noreferrer"
          className="flex min-h-11 items-center gap-3 rounded-bo-pill px-3 text-bo-nav text-bo-ink hover:bg-bo-surface-muted bo-rail:hidden">
          <Icon name="open_in_new" size={20} /> View the website <span className="sr-only">(opens in a new tab)</span>
        </a>
        <span className="hidden bo-rail:block">
          <RailLink href="/" external icon="open_in_new" label="View the website" on={false} />
        </span>
        <button type="button" onClick={toggleRail} aria-pressed={rail} aria-keyshortcuts="["
          aria-label={rail ? 'Unfold the menu' : 'Fold the menu'}
          className="group/tip relative hidden min-h-11 items-center gap-3 rounded-bo-pill px-3 text-bo-nav text-bo-ink-muted hover:bg-bo-surface-muted hover:text-bo-ink min-[64rem]:flex bo-rail:size-12 bo-rail:justify-center bo-rail:px-0">
          <Icon name={rail ? 'left_panel_open' : 'left_panel_close'} size={20} />
          <span className="bo-rail:hidden">Fold menu</span>
          <Tip>Unfold menu  [</Tip>
        </button>
      </div>
    </aside>
  );
}

/** A nav item: a pill link at least 44px tall; the current page gets the tint and a small red dot. */
function Item({ link, on, badge, onNavigate }: { link: NavLink; on: boolean; badge?: BadgeInfo; onNavigate?: () => void }) {
  return (
    <Link href={link.href} aria-current={on ? 'page' : undefined} onClick={onNavigate}
      className={cn('relative flex min-h-11 items-center gap-3 rounded-bo-pill px-3 text-bo-nav transition-colors bo-ease',
        on ? 'bg-bo-brand-tint text-bo-ink' : 'text-bo-ink hover:bg-bo-surface-muted')}>
      <Icon name={link.icon} size={20} className={on ? 'text-bo-brand-strong' : 'text-bo-ink-muted'} />
      <span className="min-w-0 flex-1 truncate">{link.label}</span>
      <Count b={badge} />
      {on && <span aria-hidden className="size-1.5 rounded-bo-pill bg-bo-brand" />}
    </Link>
  );
}

/** A foldable section: the header is a real button with aria-expanded; folded items can't be tabbed to. */
function Section({ s, open, onToggle, item }: { s: NavSection; open: boolean; onToggle: () => void; item: string | null }) {
  const id = useId();
  return (
    <div className="mt-4">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={onToggle}
        className="flex min-h-11 w-full items-center gap-2 rounded-bo-pill px-3 text-left text-bo-section text-bo-ink-muted uppercase hover:bg-bo-surface-muted hover:text-bo-ink">
        <span className="flex-1">{s.label}</span>
        <Icon name="keyboard_arrow_down" size={20} className={cn('transition-transform bo-ease motion-reduce:transition-none', open ? 'rotate-0' : '-rotate-90')} />
      </button>
      <div id={id} inert={!open} className={cn('grid transition-[grid-template-rows] bo-ease motion-reduce:transition-none', open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]')}>
        <ul className="flex min-h-0 flex-col gap-0.5 overflow-hidden">
          {s.items.map((l) => <li key={l.id}><Item link={l} on={item === l.id} /></li>)}
        </ul>
      </div>
    </div>
  );
}

/** A label that shows beside a rail button on hover and keyboard focus. The button has its own aria-label. */
function Tip({ children }: { children: React.ReactNode }) {
  return (
    <span aria-hidden className="pointer-events-none absolute top-1/2 left-full z-50 ml-3 hidden -translate-y-1/2 rounded-bo-sm bg-bo-ink px-2.5 py-1 text-bo-caption whitespace-pre text-bo-on-ink opacity-0 shadow-bo-pop transition-opacity bo-ease group-hover/tip:opacity-100 group-focus-visible/tip:opacity-100 bo-rail:block">
      {children}
    </span>
  );
}

const railBtn = (on: boolean) => cn('group/tip relative flex size-12 items-center justify-center rounded-bo-pill transition-colors bo-ease',
  on ? 'bg-bo-ink text-bo-on-ink' : 'text-bo-ink hover:bg-bo-surface-muted');

function RailLink({ href, icon, label, on, badge, external }: { href: string; icon: string; label: string; on: boolean; badge?: BadgeInfo; external?: boolean }) {
  const name = badge?.n ? `${label}, ${badge.label}` : label;
  const inner = (
    <>
      <Icon name={icon} size={24} />
      {badge?.n ? <span aria-hidden className="absolute top-1 right-1 size-2.5 rounded-bo-pill border-2 border-bo-surface bg-bo-brand" /> : null}
      <Tip>{label}</Tip>
    </>
  );
  return external
    ? <a href={href} target="_blank" rel="noopener noreferrer" aria-label={`${name} (opens in a new tab)`} className={railBtn(on)}>{inner}</a>
    : <Link href={href} aria-label={name} aria-current={on ? 'page' : undefined} className={railBtn(on)}>{inner}</Link>;
}

/**
 * A section on the rail: a round button that opens a flyout with the section's items. Arrow keys move
 * through the items, Esc closes it and returns to the button, a click outside closes it.
 */
function RailSection({ s, on, item, path }: { s: NavSection; on: boolean; item: string | null; path: string }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => setOpen(false), [path]);

  useEffect(() => {
    if (!open) return;
    const r = btn.current?.getBoundingClientRect();
    if (r) setPos({ top: Math.min(r.top, window.innerHeight - 16 - (s.items.length * 48 + 56)), left: r.right + 12 });
    const first = () => menu.current?.querySelector<HTMLElement>('a')?.focus();
    const t = window.setTimeout(first, 0);
    const outside = (e: MouseEvent) => {
      if (!menu.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', outside);
    return () => { window.clearTimeout(t); document.removeEventListener('mousedown', outside); };
  }, [open, s.items.length]);

  const onKey = (e: React.KeyboardEvent) => {
    const links = Array.from(menu.current?.querySelectorAll<HTMLElement>('a') ?? []);
    const i = links.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape') { e.preventDefault(); setOpen(false); btn.current?.focus(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); links[(i + 1) % links.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); links[(i - 1 + links.length) % links.length]?.focus(); }
    else if (e.key === 'Home') { e.preventDefault(); links[0]?.focus(); }
    else if (e.key === 'End') { e.preventDefault(); links.at(-1)?.focus(); }
    else if (e.key === 'Tab') setOpen(false);
  };

  return (
    <>
      <button ref={btn} type="button" aria-expanded={open} aria-controls={id} aria-label={s.label}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); } }}
        className={railBtn(on)}>
        <Icon name={s.icon} size={24} />
        {!open && <Tip>{s.label}</Tip>}
      </button>
      <div ref={menu} id={id} hidden={!open} onKeyDown={onKey} style={pos ? { top: pos.top, left: pos.left } : undefined}
        className="fixed z-50 w-64 rounded-bo-lg border border-bo-line bg-bo-surface p-2 shadow-bo-pop">
        <p className="px-3 pt-1 pb-2 text-bo-section text-bo-ink-muted uppercase">{s.label}</p>
        <ul className="flex flex-col gap-0.5">
          {s.items.map((l) => <li key={l.id}><Item link={l} on={item === l.id} onNavigate={() => setOpen(false)} /></li>)}
        </ul>
      </div>
    </>
  );
}
