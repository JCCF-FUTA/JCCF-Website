import Link from 'next/link';
import { Icon } from '@/components/ui/Icon';
import { integrations } from '@/lib/integrations';
import { sanityWriteClient } from '@/lib/sanity/write';
import { LiveSwitch } from '../content/LiveSwitch';
import { requireExecutive } from '../guard';
import { Notice, PageTitle, Panel } from '../ui';

export const dynamic = 'force-dynamic';

type Place = { title: string; where: string; icon: string; href: string };

/** Everything on the website that isn't a programme, sermon or message, and where to change it. */
const PLACES: Place[] = [
  { title: 'Website', where: 'Live banner and stream times, the Home page’s featured programme, numbers and pinned sermon, contact details and social links', icon: 'web', href: '/backoffice/settings/site' },
  { title: 'Give page', where: 'The bank account on the Give page and the Home page', icon: 'volunteer_activism', href: '/backoffice/settings/give' },
  { title: 'Join guide', where: 'The Join JCCF page: who can apply, the steps, questions and this semester’s dates', icon: 'handshake', href: '/backoffice/settings/join' },
  { title: 'Programme types', where: 'Which sermon slots each kind of programme gets', icon: 'calendar_month', href: '/backoffice/settings/programme-types' },
  { title: 'Fellowships', where: 'The directory and each fellowship’s page', icon: 'church', href: '/backoffice/fellowships' },
  { title: 'Blog', where: 'News, devotionals and articles; turn a post into a newsletter', icon: 'article', href: '/backoffice/blog' },
  { title: 'Advisers & patrons', where: 'The Leadership page’s advisers and patrons (the Executive comes from Contact lists)', icon: 'person', href: '/backoffice/leaders' },
  { title: 'Units', where: 'The units students can join, on the About page', icon: 'diversity_3', href: '/backoffice/settings/units' },
  { title: 'History', where: 'Every publish and delete, with Undo', icon: 'history', href: '/backoffice/settings/history' },
];

export default async function SettingsPage() {
  await requireExecutive();
  const client = sanityWriteClient();
  const live = client
    ? await client.fetch<{ isLive?: boolean; liveTitle?: string; liveVideoId?: string } | null>(`*[_id == "siteSettings"][0]{ isLive, liveTitle, liveVideoId }`).catch(() => null)
    : null;

  return (
    <div className="flex flex-col gap-6">
      <PageTitle title="Settings" intro="Website settings save as a draft first: preview it, then publish. Every publish can be undone from History. Changes show on the site within a minute." />
      {!integrations.sanity && (
        <Notice tone="warn" title="Sanity isn’t connected yet">
          The site is showing its built-in content (lib/content/seed.ts and content/fellowships.csv). Once Sanity is set up (see the README), everything here can be edited.
        </Notice>
      )}

      <Panel title="Live banner">
        <LiveSwitch current={{ isLive: Boolean(live?.isLive), liveTitle: live?.liveTitle, liveVideoId: live?.liveVideoId }} canSave={Boolean(client)} />
        {!client && <p className="mt-3 text-body-sm text-on-surface-variant">Switching it from here needs <code>SANITY_API_WRITE_TOKEN</code>.</p>}
      </Panel>

      <ul className="grid gap-3 medium:grid-cols-2 expanded:grid-cols-3">
        {PLACES.map((p) => (
          <li key={p.href}>
            <Link href={p.href} className="flex h-full items-start gap-3 rounded-2xl border border-outline-variant bg-surface p-5 transition-colors hover:bg-surface-container">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-container text-on-surface-variant"><Icon name={p.icon} size={24} /></span>
              <span className="flex flex-col gap-0.5">
                <span className="font-semibold">{p.title}</span>
                <span className="text-body-md text-on-surface-variant">{p.where}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
