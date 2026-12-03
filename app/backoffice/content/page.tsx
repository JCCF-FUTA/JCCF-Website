import { Icon } from '@/components/ui/Icon';
import { integrations } from '@/lib/integrations';
import { sanityWriteClient } from '@/lib/sanity/write';
import { ACCESS, requireRole } from '../guard';
import { AdminButton, Notice, PageTitle, Panel } from '../ui';
import { LiveSwitch } from './LiveSwitch';

type Place = { title: string; where: string; icon: string; manage: string; add?: string; inAdmin?: boolean; ownerOnly?: boolean };

const create = (type: string) => `/studio/intent/create/template=${type};type=${type}/`;

/** Every part of the website someone can change, and where to change it. */
const PLACES: Place[] = [
  { title: 'Programmes', where: 'Home countdown, Programmes page, calendar links', icon: 'calendar_month', manage: '/studio/structure/programme', add: create('programme') },
  { title: 'Fellowships', where: 'Fellowships directory and each fellowship’s page', icon: 'church', manage: '/backoffice/fellowships', add: '/backoffice/fellowships/new', inAdmin: true },
  { title: 'Sermons: audio and notes', where: 'Sermon pages on Sermons & live. Paste the Cloudinary MP3 link and the YouTube ID.', icon: 'mic', manage: '/studio/structure/sermon', add: create('sermon') },
  { title: 'News & devotionals', where: 'News page and the Home page’s latest posts', icon: 'article', manage: '/studio/structure/post', add: create('post') },
  { title: 'Leaders', where: 'Leadership page and the Home page: Household Executive, coordinators, advisers', icon: 'groups', manage: '/studio/structure/leader', add: create('leader') },
  { title: 'Units', where: 'About page: the units students can join', icon: 'handshake', manage: '/studio/structure/unit', add: create('unit') },
  { title: 'Gallery', where: 'Gallery page albums', icon: 'photo_library', manage: '/studio/structure/galleryAlbum', add: create('galleryAlbum') },
  { title: 'Home page settings', where: 'Featured programme, numbers, pinned sermon, Instagram strip', icon: 'dashboard', manage: '/studio/structure/siteSettings' },
  { title: 'Contact & social links', where: 'Footer, Contact page, WhatsApp channel', icon: 'call', manage: '/studio/structure/siteSettings' },
  { title: 'Give page', where: 'Bank details, preset amounts and funds', icon: 'volunteer_activism', manage: '/studio/structure/giveSettings', ownerOnly: true },
];

export default async function ContentPage() {
  const { role } = await requireRole(ACCESS.content);
  const client = sanityWriteClient();
  const live = client
    ? await client.fetch<{ isLive?: boolean; liveTitle?: string; liveVideoId?: string } | null>(`*[_id == "siteSettings"][0]{ isLive, liveTitle, liveVideoId }`).catch(() => null)
    : null;
  const places = PLACES.filter((p) => !p.ownerOnly || role === 'owner');

  return (
    <div className="flex flex-col gap-6">
      <PageTitle
        title="Pages & content"
        intro="Fellowships are edited here. Everything else opens in the Studio, the content editor at /studio, signed in with your Sanity account. Published changes show on the site within a minute."
        actions={integrations.sanity && <AdminButton href="/studio" icon="open_in_new" variant="outlined" external>Open the Studio</AdminButton>}
      />

      {!integrations.sanity && (
        <Notice tone="warn" title="Sanity isn’t connected yet">
          The site is showing its built-in content (lib/content/seed.ts and content/fellowships.csv). Once Sanity is set up (see the README), every link below opens the right place to edit.
        </Notice>
      )}

      <Panel title="Live banner">
        <LiveSwitch current={{ isLive: Boolean(live?.isLive), liveTitle: live?.liveTitle, liveVideoId: live?.liveVideoId }} canSave={Boolean(client)} />
        {!client && <p className="mt-3 text-body-sm text-on-surface-variant">Switching it from here needs <code>SANITY_API_WRITE_TOKEN</code>. Until then, use Site settings in the Studio.</p>}
      </Panel>

      <section aria-labelledby="places" className="flex flex-col gap-3">
        <h2 id="places" className="text-title-md font-semibold">What you can change</h2>
        <ul className="grid gap-3 medium:grid-cols-2 expanded:grid-cols-3">
          {places.map((p) => {
            const usable = p.inAdmin || integrations.sanity;
            return (
              <li key={p.title} className="flex flex-col gap-3 rounded-2xl border border-outline-variant bg-surface p-5">
                <div className="flex items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-container text-on-surface-variant"><Icon name={p.icon} size={24} /></span>
                  <div>
                    <h3 className="font-semibold">{p.title}</h3>
                    <p className="text-body-md text-on-surface-variant">{p.where}</p>
                  </div>
                </div>
                <div className="mt-auto flex flex-wrap gap-2">
                  {usable ? (
                    <>
                      <AdminButton href={p.manage} icon={p.inAdmin ? 'edit' : 'open_in_new'} variant="outlined" external={!p.inAdmin}>{p.inAdmin ? 'Manage' : 'Edit in Studio'}</AdminButton>
                      {p.add && <AdminButton href={p.add} icon="add" variant="text" external={!p.inAdmin}>Add</AdminButton>}
                    </>
                  ) : <span className="text-body-sm text-on-surface-variant">Available once Sanity is connected</span>}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
