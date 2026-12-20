'use client';

import { usePathname } from 'next/navigation';
import { cn } from '@/lib/cn';
import { locate } from '@/app/backoffice/sections';
import { Tabs } from '../ui/Tabs';

/**
 * The pages of the current place, as pill tabs above the page. Inbox (contact messages, prayer requests)
 * always shows them; the other places only under 1024px, where the side nav is the rail or the phone bar
 * and their pages would otherwise be one tap further away.
 */
export function SectionTabs() {
  const path = usePathname();
  const here = locate(path);
  if (!here || here.section.tabs.length < 2) return null;
  // Only on the tab pages themselves, not on a detail page under one (those have the breadcrumb).
  const onTab = here.section.tabs.some((t) => t.href === path || t.also?.includes(path));
  if (!onTab) return null;
  return (
    <Tabs label={here.section.label} className={cn('mb-6', here.section.key !== 'inbox' && 'min-[64rem]:hidden')}
      items={here.section.tabs.map((t) => ({ label: t.label, href: t.href, current: here.tab === t }))} />
  );
}
