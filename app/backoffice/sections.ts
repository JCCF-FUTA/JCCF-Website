/**
 * The backoffice's sections: one menu item each, and the tabs inside it. Pages keep their addresses (so
 * links in emails and bookmarks still work); this file decides which section and tab a page belongs to.
 * Shared by the sidebar, the phone tab bar and the tabs above each page.
 */
export type Tab = {
  label: string;
  href: string;
  /** Other address starts that open this tab (beyond href itself) */
  also?: string[];
  /** Address starts that belong to another tab even though they start with href */
  not?: string[];
  /** Only this exact address (an overview whose children are other tabs) */
  exact?: boolean;
};
export type Badge = 'inbox';
export type Section = { key: string; label: string; icon: string; href: string; tabs: Tab[]; badge?: Badge; /** In the phone tab bar (the rest go under More). */ bar?: boolean };

/**
 * Group 9: six places. Each page belongs to one section and at most one tab; there is no third level
 * (sub-pages use sections on the page, or a Back button on detail pages).
 */
export const SECTIONS: Section[] = [
  { key: 'home', label: 'Home', icon: 'home', href: '/backoffice', bar: true, tabs: [{ label: 'Home', href: '/backoffice', exact: true }] },
  {
    key: 'inbox', label: 'Inbox', icon: 'inbox', href: '/backoffice/messages', badge: 'inbox', bar: true,
    tabs: [
      { label: 'Contact messages', href: '/backoffice/messages' },
      { label: 'Prayer requests', href: '/backoffice/prayer' },
    ],
  },
  {
    key: 'content', label: 'Content', icon: 'edit_note', href: '/backoffice/programmes', bar: true,
    tabs: [
      { label: 'Programmes & sermons', href: '/backoffice/programmes', also: ['/backoffice/sermons'] },
      { label: 'Testimonies', href: '/backoffice/testimonies' },
      { label: 'Opportunities', href: '/backoffice/scholarships' },
      { label: 'Fellowships', href: '/backoffice/fellowships' },
      { label: 'Blog', href: '/backoffice/blog' },
    ],
  },
  {
    key: 'messages', label: 'Messages', icon: 'mail', href: '/backoffice/newsletters', bar: true,
    tabs: [
      { label: 'Messages', href: '/backoffice/newsletters' },
      { label: 'Automatic & sending', href: '/backoffice/automations', also: ['/backoffice/sending', '/backoffice/announcements'] },
    ],
  },
  {
    key: 'people', label: 'People', icon: 'groups', href: '/backoffice/subscribers',
    tabs: [
      { label: 'Subscribers', href: '/backoffice/subscribers' },
      { label: 'Lists', href: '/backoffice/contacts', also: ['/backoffice/leadership', '/backoffice/lists'] },
      { label: 'Birthdays', href: '/backoffice/birthdays' },
    ],
  },
  {
    key: 'settings', label: 'Settings', icon: 'settings', href: '/backoffice/settings',
    tabs: [{ label: 'Settings', href: '/backoffice/settings', also: ['/backoffice/content', '/backoffice/leaders'] }],
  },
];

const under = (path: string, start: string) => path === start || path.startsWith(`${start}/`);

export function tabMatches(t: Tab, path: string): boolean {
  if (t.exact) return path === t.href;
  if (t.not?.some((n) => under(path, n))) return false;
  return under(path, t.href) || !!t.also?.some((a) => under(path, a));
}

/** The section and tab a page belongs to. The longest matching tab wins (Units under Settings, Import under Programmes). */
export function locate(path: string): { section: Section; tab: Tab } | null {
  let best: { section: Section; tab: Tab; len: number } | null = null;
  for (const section of SECTIONS) for (const tab of section.tabs) {
    if (!tabMatches(tab, path)) continue;
    const len = tab.exact ? Infinity : Math.max(tab.href.length, ...(tab.also ?? []).filter((a) => under(path, a)).map((a) => a.length));
    if (!best || len > best.len) best = { section, tab, len };
  }
  return best && { section: best.section, tab: best.tab };
}

/** "2 unread messages · 1 prayer request": what the Inbox badge counts, in words. */
export function inboxLabel(messages: number, prayer: number) {
  const parts = [messages ? `${messages} unread message${messages === 1 ? '' : 's'}` : '', prayer ? `${prayer} prayer request${prayer === 1 ? '' : 's'}` : ''].filter(Boolean);
  return parts.join(' · ') || 'Nothing waiting';
}

