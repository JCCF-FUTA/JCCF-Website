'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';
import { useSitePath } from './useSitePath';

/** Set once the visitor has moved between pages of this site in this tab (fallback for browsers without the Navigation API). */
let movedInsideSite = false;
let firstPath: string | null = null;

/**
 * /fellowships/lcf → /fellowships, /backoffice/newsletters/123 → /backoffice/newsletters, /about → /.
 * A contact's page (/backoffice/contacts/person/<id>) has no /person page above it: it goes to the list it
 * was opened from (?from=<list slug>), or to the contact lists.
 */
function parentOf(path: string, search: string) {
  if (/^\/backoffice\/contacts\/person\/[^/]+$/.test(path)) {
    const from = new URLSearchParams(search).get('from') ?? '';
    return /^[a-z0-9-]{1,60}$/.test(from) ? `/backoffice/contacts/${from}` : '/backoffice/contacts';
  }
  const parts = path.split('/').filter(Boolean);
  return parts.length > 1 ? `/${parts.slice(0, -1).join('/')}` : '/';
}

/** True when the previous history entry is a page of this site. */
function previousIsOnSite() {
  const nav = (window as unknown as { navigation?: { currentEntry?: { index: number }; entries?: () => { url: string | null }[] } }).navigation;
  if (nav?.currentEntry && nav.entries) {
    const prev = nav.entries()[nav.currentEntry.index - 1];
    if (!prev?.url) return false;
    try { return new URL(prev.url).origin === window.location.origin; } catch { return false; }
  }
  return movedInsideSite;
}

/**
 * "Back" on every page except Home, the backoffice Overview and the Studio. Goes back in history when the previous page is on this
 * site, otherwise to the parent page. No border, fill or shadow; readable on light and stage sections:
 * `tone` is the background it's placed on, and it re-checks what is actually underneath after each navigation.
 */
export function BackButton({ tone = 'light', className }: { tone?: 'light' | 'stage'; className?: string }) {
  const router = useRouter();
  const pathname = useSitePath();
  const ref = useRef<HTMLButtonElement>(null);
  const [on, setOn] = useState(tone);

  useEffect(() => {
    if (firstPath === null) firstPath = pathname;
    else if (pathname !== firstPath) movedInsideSite = true;

    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const under = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2).find((n) => !el.contains(n));
    if (under) setOn(under.closest('.theme-stage') ? 'stage' : 'light');
  }, [pathname]);

  // Home pages: the site's and the backoffice Overview (the admin home).
  if (pathname === '/' || pathname === '/backoffice' || pathname.startsWith('/studio')) return null;

  return (
    <button
      ref={ref}
      type="button"
      onClick={() => (previousIsOnSite() ? router.back() : router.push(parentOf(pathname, window.location.search)))}
      className={cn(
        '-ml-3 inline-flex min-h-12 min-w-12 items-center gap-2 rounded-full px-3 print:hidden text-label-lg font-semibold transition-colors duration-150 ease-standard',
        on === 'stage'
          ? 'text-on-stage-variant hover:text-stage-accent-text focus-visible:outline-glow'
          : 'text-on-surface-variant hover:text-primary',
        className,
      )}
    >
      <Icon name="arrow_back" size={20} />
      Back
    </button>
  );
}
