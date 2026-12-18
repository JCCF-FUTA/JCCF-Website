/**
 * The backoffice's sections (Group 8): one menu item each, and the tabs inside it. Pages keep their
 * addresses (so links in emails and bookmarks still work); this file decides which section and tab a page
 * belongs to. Shared by the sidebar, the phone menu and the tabs above each page.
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
export type Badge = 'inbox' | 'testimonies';
export type Section = { key: string; label: string; icon: string; href: string; tabs: Tab[]; badge?: Badge };

export const SECTIONS: Section[] = [
  { key: 'dashboard', label: 'Dashboard', icon: 'dashboard', href: '/backoffice', tabs: [{ label: 'Dashboard', href: '/backoffice', exact: true }] },
  {
    key: 'programmes', label: 'Programmes & Sermons', icon: 'calendar_month', href: '/backoffice/programmes',
    tabs: [
      { label: 'Programmes', href: '/backoffice/programmes', not: ['/backoffice/programmes/import'] },
      { label: 'Sermons', href: '/backoffice/sermons' },
      { label: 'Import', href: '/backoffice/programmes/import' },
    ],
  },
  {
    key: 'messages', label: 'Messages', icon: 'campaign', href: '/backoffice/newsletters',
    tabs: [
      { label: 'Newsletters', href: '/backoffice/newsletters' },
      { label: 'Automatic emails', href: '/backoffice/automations' },
      { label: 'Announcements', href: '/backoffice/announcements' },
      { label: 'Sending room', href: '/backoffice/sending' },
    ],
  },
  {
    key: 'audience', label: 'Audience', icon: 'groups', href: '/backoffice/subscribers',
    tabs: [
      { label: 'Subscribers', href: '/backoffice/subscribers' },
      { label: 'Email lists', href: '/backoffice/lists' },
    ],
  },
  {
    key: 'contacts', label: 'Contact lists', icon: 'contacts', href: '/backoffice/contacts',
    tabs: [
      { label: 'Lists', href: '/backoffice/contacts', also: ['/backoffice/leadership'] },
      { label: 'Birthdays', href: '/backoffice/birthdays' },
    ],
  },
  {
    key: 'inbox', label: 'Inbox', icon: 'inbox', href: '/backoffice/messages', badge: 'inbox',
    tabs: [
      { label: 'Contact form', href: '/backoffice/messages' },
      { label: 'Prayer requests', href: '/backoffice/prayer' },
    ],
  },
  { key: 'testimonies', label: 'Testimonies', icon: 'forum', href: '/backoffice/testimonies', badge: 'testimonies', tabs: [{ label: 'Testimonies', href: '/backoffice/testimonies' }] },
  { key: 'opportunities', label: 'Opportunities', icon: 'school', href: '/backoffice/scholarships', tabs: [{ label: 'Opportunities', href: '/backoffice/scholarships' }] },
  {
    key: 'settings', label: 'Settings', icon: 'settings', href: '/backoffice/settings',
    tabs: [
      { label: 'Overview', href: '/backoffice/settings', exact: true },
      { label: 'Website', href: '/backoffice/settings/site', also: ['/backoffice/content'] },
      { label: 'Give page', href: '/backoffice/settings/give' },
      { label: 'Join guide', href: '/backoffice/settings/join' },
      { label: 'Programme types', href: '/backoffice/settings/programme-types' },
      { label: 'Fellowships', href: '/backoffice/fellowships' },
      { label: 'Blog', href: '/backoffice/blog' },
      { label: 'Advisers & patrons', href: '/backoffice/leaders' },
      { label: 'Units', href: '/backoffice/settings/units' },
      { label: 'History', href: '/backoffice/settings/history' },
    ],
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
