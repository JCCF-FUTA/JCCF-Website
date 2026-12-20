import type { Metadata } from 'next';
import Link from 'next/link';
import { getSiteSettings } from '@/lib/data';
import { Notice } from '@/components/backoffice/ui/Notice';
import { PhoneBar } from '@/components/backoffice/shell/PhoneBar';
import { SectionTabs } from '@/components/backoffice/shell/SectionTabs';
import { SideNav } from '@/components/backoffice/shell/SideNav';
import { THEME_SCRIPT, ThemeSync } from '@/components/backoffice/shell/theme';
import { TopBar } from '@/components/backoffice/shell/TopBar';
import { signOut } from './actions';
import { inboxLabel } from './sections';
import { getAdmin } from './guard';
import { unreadCount } from './messages/data';
import './backoffice.css';

export const metadata: Metadata = { title: 'Admin', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** Head counts for the badges. Errors (e.g. a table not created yet) just hide the badge. */
async function badgeCounts(admin: NonNullable<Awaited<ReturnType<typeof getAdmin>>>) {
  if (!admin.sb) return { messages: 0, prayer: 0, testimonies: 0, testMode: false };
  const [m, p, a, t] = await Promise.all([
    unreadCount(admin.sb),
    admin.sb.from('prayer_requests').select('id', { count: 'exact', head: true }).eq('prayed_for', false),
    admin.sb.from('automation_settings').select('test_mode').eq('id', true).maybeSingle(),
    admin.sb.from('testimonies').select('id', { count: 'exact', head: true }).eq('status', 'pending').is('deleted_at', null),
  ]);
  return { messages: m ?? 0, prayer: p.count ?? 0, testimonies: t.error ? 0 : t.count ?? 0, testMode: (a.data as { test_mode?: boolean } | null)?.test_mode === true };
}

/**
 * The back office root (DESIGN-BACKOFFICE.md). `data-bo` scopes the tokens in backoffice.css; the inline
 * script sets the theme and the folded nav before the first paint (so React leaves those attributes alone).
 */
function Root({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div data-bo="" suppressHydrationWarning className={className}>
      <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      <ThemeSync />
      {children}
    </div>
  );
}

export default async function OwnerLayout({ children }: { children: React.ReactNode }) {
  const admin = await getAdmin();
  if (!admin) {
    // Signed out (login page) or signed in with an account that isn't on the list: no navigation.
    return (
      <Root className="flex min-h-svh flex-col items-center justify-center bg-bo-bg px-4 py-10">
        <main className="w-full max-w-md">{children}</main>
      </Root>
    );
  }

  const [badges, settings] = await Promise.all([badgeCounts(admin), getSiteSettings().catch(() => null)]);
  const inbox = { n: badges.messages + badges.prayer, label: inboxLabel(badges.messages, badges.prayer) };
  const bellN = inbox.n + badges.testimonies;
  const bell = {
    n: bellN,
    label: [inbox.n ? inbox.label : '', badges.testimonies ? `${badges.testimonies} ${badges.testimonies === 1 ? 'testimony' : 'testimonies'} to review` : ''].filter(Boolean).join(' · ') || 'nothing waiting',
  };

  return (
    <Root className="min-h-svh bg-bo-bg min-[80rem]:p-6">
      <div className="flex min-h-svh min-[80rem]:min-h-[calc(100svh-3rem)] min-[80rem]:rounded-bo-shell min-[80rem]:border min-[80rem]:border-bo-line min-[80rem]:bg-bo-surface">
        <SideNav badges={{ inbox }} isAdmin={admin.isAdmin} />
        <div className="flex min-w-0 flex-1 flex-col bg-bo-bg min-[80rem]:my-2 min-[80rem]:mr-2 min-[80rem]:rounded-bo-xl">
          <TopBar me={{ name: admin.name, email: admin.email, preview: admin.preview }} isAdmin={admin.isAdmin} live={Boolean(settings?.isLive)} bell={bell} signOut={signOut} />
          <main id="main" className="w-full max-w-bo-content flex-1 px-4 pt-5 pb-[calc(6rem+env(safe-area-inset-bottom))] min-[48rem]:px-8 min-[48rem]:pt-2 min-[48rem]:pb-10 mx-auto">
            {(admin.preview || badges.testMode) && (
              <div className="mb-6 flex flex-col gap-3">
                {admin.preview && (
                  <Notice tone="warn" title="Preview">
                    Supabase isn’t connected, so this opens without a login and the inbox and subscriber lists are empty. Fellowship and content edits do save to Sanity if its write token is set. Preview only works on your computer (<code>npm run dev</code>), never on the live site.
                  </Notice>
                )}
                {badges.testMode && (
                  <Notice tone="warn" title="Automatic emails are in test mode">
                    Only the executives get them, marked [TEST]. <Link href="/backoffice/automations" className="font-semibold underline">Turn it off in Automatic emails</Link>.
                  </Notice>
                )}
              </div>
            )}
            <SectionTabs />
            {children}
          </main>
        </div>
      </div>
      <PhoneBar badges={{ inbox }} isAdmin={admin.isAdmin} preview={admin.preview} signOut={signOut} />
    </Root>
  );
}
