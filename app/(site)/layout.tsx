import { getPosts, getProgrammes, getSiteSettings } from '@/lib/data';
import { isPast } from '@/lib/format';
import { FOOTER_PROGRAMMES, showBlog } from '@/lib/site';
import { getLiveStatus } from '@/lib/live';
import { MotionProvider } from '@/lib/motion/MotionProvider';
import { NewsletterCard } from '@/components/engage/NewsletterCard';
import { BackButton } from '@/components/site/BackButton';
import { Header } from '@/components/site/Header';
import { Footer } from '@/components/site/Footer';
import { PreviewBanner } from '@/components/site/PreviewBanner';
import { SnackbarHost } from '@/components/ui/Snackbar';
import { SeasonalEffects } from '@/components/SeasonalEffects';

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const [settings, live, programmes, posts] = await Promise.all([getSiteSettings(), getLiveStatus(), getProgrammes(), getPosts()]);
  // Blog joins the menu, the footer and the sitemap once it has 3 or more published posts.
  const blog = showBlog(posts.length);
  // Footer: link each programme type to its next edition, or the most recent one.
  const now = Date.now();
  const programmeLinks = FOOTER_PROGRAMMES.map(({ label, kind }) => {
    const ofKind = programmes.filter((p) => p.kind === kind);
    const next = ofKind.find((p) => !isPast(p, now)) ?? ofKind.filter((p) => isPast(p, now)).at(-1);
    return { label, href: next ? `/programmes/${next.slug}` : '/programmes' };
  });
  return (
    <>
      <a href="#main" className="skip-link">Skip to content</a>
      <Header blog={blog} live={live} socials={{ ...settings.socials, whatsapp: settings.socials.whatsapp ?? settings.whatsappChannel }} />
      <SeasonalEffects />
      {/* Back: just under the fixed header, over the page's stage hero (heroes leave room with .hero-top).
          Pages with a breadcrumb show Back beside it instead (components/site/Crumbs.tsx), and this one hides. */}
      <div data-global-back className="pointer-events-none absolute inset-x-0 top-(--header-h) z-40">
        <div className="container-page"><BackButton tone="stage" className="pointer-events-auto" /></div>
      </div>
      <main id="main" tabIndex={-1} className="outline-none">
        {children}
      </main>
      <NewsletterCard source="site-wide" variant="band" />
      <Footer settings={settings} programmeLinks={programmeLinks} blog={blog} />
      <SnackbarHost />
      <PreviewBanner />
      <MotionProvider />
    </>
  );
}
