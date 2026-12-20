/**
 * The side nav (Group 10, DESIGN-BACKOFFICE.md › Layout): Home and Inbox always visible, then foldable
 * sections. Pure, so the server, the side nav, the phone "More" sheet and the tests share it.
 *
 * Which sections are open is kept in localStorage `bo.nav.open` (section ids); whether the nav is folded to
 * the icon rail in `bo.nav.rail`. The current page's section always opens.
 */
export type SectionId = 'content' | 'communication' | 'people' | 'settings' | 'advanced' | 'system';

export type NavLink = {
  id: string;
  label: string;
  href: string;
  icon: string;
  /** Other address starts that belong to this item. */
  also?: string[];
  exact?: boolean;
  badge?: 'inbox';
};

export type NavSection = {
  id: SectionId;
  label: string;
  icon: string;
  items: NavLink[];
  /** Open the first time (before anything is saved). */
  open: boolean;
  adminOnly?: boolean;
  /** Pages in this section that aren't one of its items (the Settings overview). */
  prefix?: string[];
};

export const NAV_STORAGE = { open: 'bo.nav.open', rail: 'bo.nav.rail', theme: 'bo.theme' } as const;

export const NAV_TOP: NavLink[] = [
  { id: 'home', label: 'Home', href: '/backoffice', icon: 'home', exact: true },
  { id: 'inbox', label: 'Inbox', href: '/backoffice/messages', icon: 'inbox', also: ['/backoffice/prayer'], badge: 'inbox' },
];

export const NAV_SECTIONS: NavSection[] = [
  {
    id: 'content', label: 'Content', icon: 'edit_note', open: true,
    items: [
      { id: 'programmes', label: 'Programmes & sermons', href: '/backoffice/programmes', icon: 'event', also: ['/backoffice/sermons'] },
      { id: 'testimonies', label: 'Testimonies', href: '/backoffice/testimonies', icon: 'forum' },
      { id: 'opportunities', label: 'Opportunities', href: '/backoffice/scholarships', icon: 'school' },
      { id: 'fellowships', label: 'Fellowships', href: '/backoffice/fellowships', icon: 'church' },
      { id: 'blog', label: 'Blog', href: '/backoffice/blog', icon: 'article' },
    ],
  },
  {
    id: 'communication', label: 'Communication', icon: 'mail', open: true,
    items: [
      { id: 'messages', label: 'Messages', href: '/backoffice/newsletters', icon: 'send' },
      { id: 'automatic', label: 'Automatic & sending', href: '/backoffice/automations', icon: 'schedule_send', also: ['/backoffice/sending', '/backoffice/announcements'] },
    ],
  },
  {
    id: 'people', label: 'People', icon: 'groups', open: false,
    items: [
      { id: 'subscribers', label: 'Subscribers', href: '/backoffice/subscribers', icon: 'person' },
      { id: 'lists', label: 'Lists', href: '/backoffice/contacts', icon: 'contacts', also: ['/backoffice/leadership', '/backoffice/lists'] },
      { id: 'birthdays', label: 'Birthdays', href: '/backoffice/birthdays', icon: 'cake' },
    ],
  },
  {
    id: 'settings', label: 'Settings', icon: 'settings', open: false, prefix: ['/backoffice/settings'],
    items: [
      { id: 'new-generation', label: 'New generation', href: '/backoffice/settings/new-generation', icon: 'group_add' },
      { id: 'website', label: 'Website', href: '/backoffice/settings/site', icon: 'web', also: ['/backoffice/content'] },
      { id: 'give', label: 'Give', href: '/backoffice/settings/give', icon: 'volunteer_activism' },
      { id: 'join', label: 'Join guide', href: '/backoffice/settings/join', icon: 'menu_book' },
      { id: 'history', label: 'History', href: '/backoffice/settings/history', icon: 'history' },
    ],
  },
  {
    id: 'advanced', label: 'Advanced', icon: 'tune', open: false, adminOnly: true,
    items: [
      { id: 'programme-types', label: 'Programme types', href: '/backoffice/settings/programme-types', icon: 'list_alt' },
      { id: 'units', label: 'Units', href: '/backoffice/settings/units', icon: 'groups_3' },
      { id: 'leaders', label: 'Advisers & patrons', href: '/backoffice/leaders', icon: 'workspace_premium' },
    ],
  },
  {
    id: 'system', label: 'System', icon: 'admin_panel_settings', open: false, adminOnly: true,
    items: [
      { id: 'services', label: 'Services', href: '/backoffice/settings/system#services', icon: 'dns' },
      { id: 'keys', label: 'Keys help', href: '/backoffice/settings/system#keys', icon: 'key' },
      { id: 'sending-setup', label: 'Sending setup', href: '/backoffice/settings/system#sending', icon: 'outgoing_mail' },
    ],
  },
];

export const sectionsFor = (isAdmin: boolean) => NAV_SECTIONS.filter((s) => isAdmin || !s.adminOnly);

const under = (path: string, start: string) => path === start || path.startsWith(`${start}/`);
const bare = (href: string) => href.split('#')[0];

/** How well an item matches a path: the length of the matching address, or 0. */
function score(link: NavLink, path: string): number {
  if (link.exact) return path === link.href ? Infinity : 0;
  return Math.max(0, ...[bare(link.href), ...(link.also ?? [])].filter((s) => under(path, s)).map((s) => s.length));
}

/**
 * The item and section a page belongs to (the longest matching address wins). Items that share an address
 * (System's three anchors on one page) resolve to the first.
 */
export function activeFor(path: string, sections: NavSection[] = NAV_SECTIONS): { section: SectionId | null; item: string | null } {
  let best: { section: SectionId | null; item: string; s: number } | null = null;
  for (const l of NAV_TOP) { const s = score(l, path); if (s && (!best || s > best.s)) best = { section: null, item: l.id, s }; }
  for (const sec of sections) for (const l of sec.items) { const s = score(l, path); if (s && (!best || s > best.s)) best = { section: sec.id, item: l.id, s }; }
  if (best) return { section: best.section, item: best.item };
  const sec = sections.find((x) => x.prefix?.some((p) => under(path, p)));
  return { section: sec?.id ?? null, item: null };
}

/** Saved section ids, read safely (anything odd: nothing saved). */
export function parseOpen(raw: string | null): SectionId[] | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is SectionId => NAV_SECTIONS.some((s) => s.id === x)) : null;
  } catch {
    return null;
  }
}

/** The sections to show open: what was saved (or the defaults), plus the current page's section. */
export function openSections(saved: SectionId[] | null, current: SectionId | null, sections: NavSection[] = NAV_SECTIONS): SectionId[] {
  const base = saved ?? sections.filter((s) => s.open).map((s) => s.id);
  const out = sections.map((s) => s.id).filter((id) => base.includes(id) || id === current);
  return out;
}

/** The label for the top bar: the item's name, and for a page below it, where it sits. */
export function crumbsFor(path: string, sections: NavSection[] = NAV_SECTIONS): { title: string; parent?: { label: string; href: string } } {
  const { item } = activeFor(path, sections);
  const link = [...NAV_TOP, ...sections.flatMap((s) => s.items)].find((l) => l.id === item);
  if (!link) return { title: path.startsWith('/backoffice/settings') ? 'Settings' : path.startsWith('/backoffice/search') ? 'Search' : path.startsWith('/backoffice/_design') ? 'Design system' : 'Back office' };
  const base = [bare(link.href), ...(link.also ?? [])].filter((s) => under(path, s)).sort((a, b) => b.length - a.length)[0] ?? bare(link.href);
  if (link.exact || path === base) return { title: link.label };
  const last = path.split('/').filter(Boolean).at(-1) ?? '';
  const named: Record<string, string> = { new: 'New', import: 'Import', start: 'Start a session', history: 'History', preview: 'Preview', deleted: 'Recently deleted', attention: 'Needs attention', export: 'Export' };
  return { title: named[last] ?? 'Details', parent: { label: link.label, href: base } };
}
