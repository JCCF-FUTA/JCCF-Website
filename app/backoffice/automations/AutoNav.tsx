import { Tabs } from '@/components/backoffice/ui/Tabs';

const PAGES = [
  { key: 'automatic', label: 'Automatic emails', href: '/backoffice/automations' },
  { key: 'sending', label: 'Sending room', href: '/backoffice/sending' },
  { key: 'announcements', label: 'Saturday announcements', href: '/backoffice/announcements' },
] as const;

/** Messages → Automatic & sending: the three parts of the tab, as pill tabs on the page (no third menu level). */
export function AutoNav({ current }: { current: (typeof PAGES)[number]['key'] }) {
  return <Tabs label="Automatic & sending" items={PAGES.map((p) => ({ label: p.label, href: p.href, current: current === p.key }))} />;
}
