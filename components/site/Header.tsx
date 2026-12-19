'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { navGroups, navLinks, type NavGroup } from '@/lib/site';
import type { LiveStatus, SiteSettings } from '@/lib/types';
import { LinkButton } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Brand } from '@/components/ui/Brand';
import { LiveBanner } from './LiveBanner';
import { useSitePath } from './useSitePath';

type Socials = SiteSettings['socials'];

/**
 * Top app bar + live banner + navigation (DESIGN §C01, C02, C24). Always stays at the top; turns solid once scrolled.
 * From 1024px the five menu groups sit across the header (a group opens a short list; Give is the button);
 * the menu button (and its full-screen drawer) is only for narrower screens.
 */
export function Header({ live, socials, blog = false }: { live: LiveStatus; socials: Socials; blog?: boolean }) {
  const pathname = useSitePath();
  const groups = navGroups(blog);
  const links = navLinks(groups);
  const [solid, setSolid] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        setSolid(window.scrollY > 80);
        ticking = false;
      });
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => setOpen(false), [pathname]);

  // The most specific link wins: on /programmes/past only "Past Programmes" is current, not "Programmes" too.
  const under = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const isActive = (href: string) =>
    href === '/' ? pathname === '/' : under(href) && !links.some((n) => n.href.length > href.length && n.href.startsWith(`${href}/`) && under(n.href));
  const watchHref = live.live ? '/media#live' : '/media';

  return (
    <>
      <div className="fixed inset-x-0 top-0 z-50">
        {live.live && <LiveBanner title={live.title} />}
        <header
          className={cn(
            'transition-[background-color,box-shadow,color] duration-300 ease-standard',
            solid
              ? 'bg-surface/85 text-on-surface shadow-elev-2 backdrop-blur-md'
              : // over a stage hero: stage red buttons in both modes
                'bg-transparent text-white [--md-sys-color-primary:#d60000] [--md-sys-color-on-primary:#fff]',
          )}
        >
          <div className="container-page flex h-16 items-center gap-2 expanded:h-18">
            <Link href="/" className="mr-auto flex min-h-12 items-center gap-3 rounded-full pr-2" aria-label="JCCF FUTA home">
              <Image src="/brand/jccf-logo-160.webp" alt="" width={40} height={40} priority className="size-10" />
              <span className="flex flex-col leading-none">
                <span className="font-display text-[1.375rem] uppercase tracking-wide">JCCF FUTA</span>
                <span className={cn('hidden text-[0.6875rem] font-medium medium:block', solid ? 'text-on-surface-variant' : 'text-white/70')}>
                  Joint Christian Campus Fellowship
                </span>
              </span>
            </Link>

            <nav aria-label="Main" className="hidden min-[64rem]:block">
              <ul className="flex items-center gap-1">
                {groups.filter((g) => g.href !== '/give').map((g) => g.items ? (
                  <li key={g.label}><GroupMenu group={g} isActive={isActive} solid={solid} pathname={pathname} /></li>
                ) : (
                  <li key={g.label}>
                    <Link
                      href={g.href}
                      aria-current={isActive(g.href) ? 'page' : undefined}
                      className={cn(
                        'state-layer relative inline-flex h-12 items-center rounded-full px-4 text-title-sm font-semibold',
                        isActive(g.href) && (solid ? 'text-primary' : 'text-white'),
                      )}
                    >
                      {g.label}
                      <span
                        aria-hidden="true"
                        className={cn(
                          'absolute inset-x-4 bottom-2 h-0.5 origin-left rounded-full transition-transform duration-500 ease-emphasized-decelerate',
                          solid ? 'bg-primary' : 'bg-stage-accent',
                          isActive(g.href) ? 'scale-x-100' : 'scale-x-0',
                        )}
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>

            {live.live && (
              <Link
                href={watchHref}
                className="hidden h-8 items-center gap-1.5 rounded-full bg-live px-3 text-label-md font-semibold uppercase text-white medium:inline-flex"
              >
                <span className="size-1.5 rounded-full bg-white animate-live-pulse" aria-hidden="true" /> Live
              </Link>
            )}

            <LinkButton href="/give" size="sm" tone={solid ? 'light' : 'stage'} className="ml-1" icon="volunteer_activism">
              Give
            </LinkButton>

            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-label="Open menu"
              aria-expanded={open}
              aria-controls="site-menu"
              className="state-layer -mr-2 inline-flex size-12 items-center justify-center rounded-full min-[64rem]:hidden"
            >
              <Icon name="menu" />
            </button>
          </div>
        </header>
      </div>

      <NavDrawer open={open} onClose={() => setOpen(false)} groups={groups} isActive={isActive} watchHref={watchHref} live={live.live} socials={socials} />
    </>
  );
}

/** One menu group (About, Programmes, Get involved) as a small dropdown on wide screens (never a hamburger there). */
function GroupMenu({ group, isActive, solid, pathname }: { group: NavGroup; isActive: (h: string) => boolean; solid: boolean; pathname: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const id = `menu-${group.label.toLowerCase().replace(/\W+/g, '-')}`;
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);
  const items = group.items ?? [];
  const current = items.some((n) => isActive(n.href));
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={id}
        className={cn('state-layer inline-flex h-12 items-center gap-1 rounded-full pr-3 pl-4 text-title-sm font-semibold', current && (solid ? 'text-primary' : 'text-white'))}
      >
        {group.label} <Icon name="keyboard_arrow_down" size={20} className={cn('transition-transform duration-200', open && 'rotate-180')} />
      </button>
      {open && (
        <ul id={id} className="theme-light absolute left-0 top-full mt-2 w-60 rounded-2xl bg-surface p-2 text-on-surface shadow-elev-3">
          {items.map((n) => (
            <li key={n.href}>
              <Link href={n.href} aria-current={isActive(n.href) ? 'page' : undefined}
                className={cn('flex min-h-12 items-center rounded-xl px-4 text-body-lg hover:bg-surface-container', isActive(n.href) && 'font-semibold text-primary')}>
                {n.label}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function NavDrawer({
  open, onClose, groups, isActive, watchHref, live, socials,
}: {
  open: boolean; onClose: () => void; groups: NavGroup[]; isActive: (h: string) => boolean; watchHref: string; live: boolean; socials: Socials;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      document.documentElement.style.overflow = 'hidden';
      window.dispatchEvent(new Event('jccf:scroll-lock'));
    } else if (!open && d.open) {
      d.close();
    }
  }, [open]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const onClose_ = () => {
      document.documentElement.style.overflow = '';
      window.dispatchEvent(new Event('jccf:scroll-unlock'));
      onClose();
    };
    d.addEventListener('close', onClose_);
    return () => d.removeEventListener('close', onClose_);
  }, [onClose]);

  const socialLinks = [
    { key: 'instagram', href: socials.instagram, label: 'Instagram' },
    { key: 'facebook', href: socials.facebook, label: 'Facebook' },
    { key: 'telegram', href: socials.telegram, label: 'Telegram' },
    { key: 'youtube', href: socials.youtube, label: 'YouTube' },
    { key: 'whatsapp', href: socials.whatsapp, label: 'WhatsApp' },
  ].filter((s) => s.href) as { key: 'instagram' | 'facebook' | 'telegram' | 'youtube' | 'whatsapp'; href: string; label: string }[];

  return (
    <dialog
      ref={ref}
      id="site-menu"
      aria-label="Site menu"
      data-lenis-prevent
      className="theme-stage m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto p-0 text-on-stage backdrop:bg-black/60 open:animate-[rise-in_400ms_cubic-bezier(.05,.7,.1,1)_both]"
    >
      <div className="container-page flex min-h-full flex-col pb-8">
        <div className="flex h-16 items-center justify-between expanded:h-18">
          <span className="font-display text-[1.375rem] uppercase tracking-wide">Menu</span>
          <button type="button" onClick={onClose} aria-label="Close menu" className="state-layer -mr-2 inline-flex size-12 items-center justify-center rounded-full">
            <Icon name="close" />
          </button>
        </div>

        <nav aria-label="Menu" className="mt-6 flex-1">
          <ul className="grid gap-x-10 gap-y-6 expanded:grid-cols-2">
            <li className="border-b border-stage-outline">
              <Link href="/" onClick={onClose} aria-current={isActive('/') ? 'page' : undefined} className="group flex min-h-14 items-center">
                <span className={cn('font-display text-[2rem] leading-tight uppercase transition-colors group-hover:text-stage-accent', isActive('/') && 'text-stage-accent')}>Home</span>
              </Link>
            </li>
            {groups.filter((g) => g.href !== '/give').map((g, gi) => (
              <li key={g.label} style={{ animation: `rise-in 400ms cubic-bezier(.05,.7,.1,1) ${80 + gi * 60}ms both` }}>
                {g.items ? (
                  <>
                    <h2 className="text-label-lg font-semibold uppercase tracking-wide text-on-stage-variant">{g.label}</h2>
                    <ul>
                      {g.items.map((item) => (
                        <li key={item.href} className="border-b border-stage-outline">
                          <Link href={item.href} onClick={onClose} aria-current={isActive(item.href) ? 'page' : undefined} className="group flex min-h-14 items-center">
                            <span className={cn('font-display text-[2rem] leading-tight uppercase transition-colors group-hover:text-stage-accent', isActive(item.href) && 'text-stage-accent')}>{item.label}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <div className="border-b border-stage-outline">
                    <Link href={g.href} onClick={onClose} aria-current={isActive(g.href) ? 'page' : undefined} className="group flex min-h-14 items-center">
                      <span className={cn('font-display text-[2rem] leading-tight uppercase transition-colors group-hover:text-stage-accent', isActive(g.href) && 'text-stage-accent')}>{g.label}</span>
                    </Link>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </nav>

        <div className="mt-10 flex flex-wrap items-center gap-3">
          <LinkButton href="/give" tone="stage" icon="volunteer_activism" onClick={onClose}>Give</LinkButton>
          <LinkButton href={watchHref} tone="stage" variant={live ? 'filled-inverse' : 'outlined'} icon={live ? undefined : 'live_tv'} onClick={onClose}>
            {live && <span className="mr-2 inline-block size-2 rounded-full bg-live animate-live-pulse" aria-hidden="true" />}
            Watch live
          </LinkButton>
          <div className="ml-auto flex gap-1">
            {socialLinks.map((s) => (
              <a key={s.key} href={s.href} target="_blank" rel="noopener noreferrer" aria-label={s.label}
                className="state-layer inline-flex size-12 items-center justify-center rounded-full border border-stage-outline">
                <Brand name={s.key} />
              </a>
            ))}
          </div>
        </div>
      </div>
    </dialog>
  );
}
