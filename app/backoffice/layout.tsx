import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { Icon } from '@/components/ui/Icon';
import { signOut } from './actions';
import { AdminNav, type NavGroup } from './AdminNav';
import { can, getAdmin } from './guard';

export const metadata: Metadata = { title: 'Admin', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** Head counts for the nav badges. Errors (e.g. a table not created yet) just hide the badge. */
async function badgeCounts(admin: NonNullable<Awaited<ReturnType<typeof getAdmin>>>) {
  if (!admin.sb) return { messages: 0, prayer: 0 };
  const [m, p] = await Promise.all([
    can(admin.role, 'messages') ? admin.sb.from('contact_messages').select('id', { count: 'exact', head: true }).eq('handled', false) : null,
    can(admin.role, 'prayer') ? admin.sb.from('prayer_requests').select('id', { count: 'exact', head: true }).eq('prayed_for', false) : null,
  ]);
  return { messages: m?.count ?? 0, prayer: p?.count ?? 0 };
}

/** Admin dashboard shell (DESIGN §12 Owner pages): plain and functional, no marketing motion. */
export default async function OwnerLayout({ children }: { children: React.ReactNode }) {
  const admin = await getAdmin();
  if (!admin) {
    // Signed out (login page) or signed in without a role: no navigation.
    return (
      <div className="min-h-svh bg-surface-container-low">
        <header className="border-b border-outline-variant bg-surface">
          <div className="container-page flex h-16 items-center gap-2 font-semibold">
            <Image src="/brand/jccf-logo-160.webp" alt="" width={32} height={32} /> JCCF FUTA · Admin
          </div>
        </header>
        <main className="container-page py-8">{children}</main>
      </div>
    );
  }

  const badges = await badgeCounts(admin);
  const r = admin.role;
  const groups: NavGroup[] = [
    { items: [{ href: '/backoffice', label: 'Overview', icon: 'dashboard' }] },
    {
      label: 'Website',
      items: [
        can(r, 'fellowships') && { href: '/backoffice/fellowships', label: 'Fellowships', icon: 'church' },
        can(r, 'content') && { href: '/backoffice/content', label: 'Pages & content', icon: 'web' },
      ].filter(Boolean) as NavGroup['items'],
    },
    {
      label: 'Audience',
      items: [
        can(r, 'newsletters') && { href: '/backoffice/newsletters', label: 'Newsletters', icon: 'campaign' },
        can(r, 'subscribers') && { href: '/backoffice/subscribers', label: 'Subscribers', icon: 'groups' },
      ].filter(Boolean) as NavGroup['items'],
    },
    {
      label: 'Inbox',
      items: [
        can(r, 'messages') && { href: '/backoffice/messages', label: 'Messages', icon: 'mail', badge: badges.messages },
        can(r, 'prayer') && { href: '/backoffice/prayer', label: 'Prayer requests', icon: 'favorite', badge: badges.prayer },
      ].filter(Boolean) as NavGroup['items'],
    },
    {
      label: 'Money',
      items: [can(r, 'payments') && { href: '/backoffice/payments', label: 'Payments', icon: 'payments' }].filter(Boolean) as NavGroup['items'],
    },
  ].filter((g) => g.items.length > 0);

  return (
    <div className="min-h-svh bg-surface-container-low expanded:grid expanded:grid-cols-[264px_1fr]">
      <aside className="border-b border-outline-variant bg-surface expanded:sticky expanded:top-0 expanded:flex expanded:h-svh expanded:flex-col expanded:border-r expanded:border-b-0">
        <div className="flex h-16 items-center gap-2 px-4 expanded:h-20 expanded:px-5">
          <Link href="/backoffice" className="mr-auto flex items-center gap-2 font-semibold">
            <Image src="/brand/jccf-logo-160.webp" alt="" width={36} height={36} />
            <span className="leading-tight">JCCF FUTA<span className="block text-body-sm font-normal text-on-surface-variant">Admin</span></span>
          </Link>
          <form action={signOut} className="expanded:hidden">
            <button className="inline-flex h-10 items-center gap-1 rounded-full border border-outline-variant px-3 text-label-lg font-semibold" disabled={admin.preview}><Icon name="logout" size={20} /> Sign out</button>
          </form>
        </div>
        <div className="expanded:flex-1 expanded:overflow-y-auto expanded:px-3 expanded:py-2">
          <AdminNav groups={groups} />
        </div>
        <div className="hidden flex-col gap-2 border-t border-outline-variant p-4 expanded:flex">
          <a href="/" target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-2 rounded-full px-3 text-label-lg font-semibold text-primary hover:bg-surface-container">
            <Icon name="open_in_new" size={20} /> View the website
          </a>
          <p className="truncate px-3 text-body-sm text-on-surface-variant" title={admin.email}>{admin.email}</p>
          <p className="px-3 text-label-md font-semibold uppercase text-on-surface-variant">{admin.role}</p>
          <form action={signOut}>
            <button className="inline-flex h-10 w-full items-center gap-2 rounded-full border border-outline-variant px-3 text-label-lg font-semibold disabled:opacity-50" disabled={admin.preview}><Icon name="logout" size={20} /> Sign out</button>
          </form>
        </div>
      </aside>
      <main className="min-w-0 px-4 py-8 medium:px-8 expanded:px-10 expanded:py-10">
        {admin.preview && (
          <p className="mb-6 flex items-start gap-2 rounded-xl bg-tertiary-container p-4 text-body-md text-on-tertiary-container">
            <Icon name="info" size={20} className="mt-px shrink-0" />
            <span><strong>Preview.</strong> Supabase isn’t connected, so this opens without a login and the inbox, subscriber and payment lists are empty. Fellowship and content edits do save to Sanity if its write token is set. Preview only works on your computer (<code>npm run dev</code>), never on the live site.</span>
          </p>
        )}
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
