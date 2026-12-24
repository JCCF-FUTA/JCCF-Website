import type { Metadata } from 'next';
import Link from 'next/link';
import {
  getFeaturedProgramme, getFellowshipCount, getGiveSettings, getLeaders, getPosts, getSiteSettings, getUpcomingProgrammes,
} from '@/lib/data';
import { getLiveStatus } from '@/lib/live';
import { getLatestVideos } from '@/lib/youtube';
import { youtubeUrls } from '@/lib/youtube-urls';
import { PHOTOS } from '@/lib/content/seed';
import { SITE } from '@/lib/site';
import { formatLongDate } from '@/lib/format';
import { officeRank } from '@/lib/leadership/offices';
import { getCurrentLeadership } from '@/lib/lists/public';
import { getPublicBirthdayBanners } from '@/lib/contacts/public-birthdays';
import { Hero } from '@/components/home/Hero';
import { GiveCta } from '@/components/home/GiveCta';
import { JoinCommunity } from '@/components/home/JoinCommunity';
import { Stats } from '@/components/home/Stats';
import { StartHere } from '@/components/home/StartHere';
import { Pillars } from '@/components/about/Pillars';
import { FeaturedProgramme, ProgrammeCard } from '@/components/programmes/ProgrammeCard';
import { SermonCard } from '@/components/media/SermonCard';
import { LivePlayer } from '@/components/media/LivePlayer';
import { PresidentSplit } from '@/components/leadership/PresidentSplit';
import { LinkButton } from '@/components/ui/Button';
import { Carousel } from '@/components/ui/Carousel';
import { Icon } from '@/components/ui/Icon';
import { PhotoBand } from '@/components/ui/PhotoBand';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { StatusChip } from '@/components/ui/Chip';

export const revalidate = 300;

/** The full title on the home page only (other pages: "Page · JCCF FUTA"), and its www canonical. */
export const metadata: Metadata = {
  title: { absolute: SITE.title },
  alternates: { canonical: '/' },
  // og:url, in the same form as the canonical and the JSON-LD: https://www.jccffuta.org, no trailing slash.
  // (A page's openGraph replaces the layout's, so the shared fields are repeated.)
  openGraph: { type: 'website', siteName: SITE.name, locale: 'en_NG', title: SITE.title, description: SITE.description, url: SITE.url },
};

/**
 * Home. Purpose (ANTI-SLOP Part B): help a FUTA student find a fellowship.
 * Second: see the next programme and watch live. Third: give.
 */
export default async function HomePage() {
  const now = Date.now();
  const settings = await getSiteSettings();
  const [live, featured, upcoming, fellowshipCount, videos, leaders, posts, give] = await Promise.all([
    getLiveStatus(),
    getFeaturedProgramme(now),
    getUpcomingProgrammes(now),
    getFellowshipCount(),
    getLatestVideos(9, settings.pinnedVideoId),
    getLeaders(),
    getPosts(),
    getGiveSettings(),
  ]);
  const [{ executives }, birthdays] = await Promise.all([getCurrentLeadership(), getPublicBirthdayBanners(new Date(now))]);

  const nextThree = upcoming.filter((p) => p.slug !== featured?.slug).slice(0, 3);
  // The current generation's President (first in office order), else an older Leader entry
  const head = executives[0];
  const president = head && officeRank(head.office) === 0
    ? { name: head.fullName, office: 'Household President', group: 'executive' as const, order: 1, photo: head.photo, quote: head.shortBio, department: head.fellowship, placeholder: head.placeholder }
    : leaders.find((l) => l.group === 'executive' && l.order === 1);
  const announcement = posts.find((p) => p.category === 'news' && new Date(p.date).getTime() <= now);

  // For Google's results: the site name ("JCCF FUTA") and the organisation behind it, with a square logo.
  const socials = settings.socials;
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: SITE.name,
      alternateName: ['Joint Christian Campus Fellowship, FUTA', 'JCCF'],
      url: SITE.url,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'Joint Christian Campus Fellowship, FUTA',
      alternateName: SITE.name,
      url: SITE.url,
      logo: `${SITE.url}/icon-512.png`,
      slogan: SITE.motto,
      foundingDate: '1996', // founded in the 1996/97 academic session
      sameAs: [socials.instagram, socials.facebook, socials.youtube, socials.telegram].filter(Boolean),
      parentOrganization: { '@type': 'CollegeOrUniversity', name: SITE.institution },
    },
  ];

  return (
    <>
      {jsonLd.map((d) => (
        <script key={d['@type']} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(d).replace(/</g, '\\u003c') }} />
      ))}

      {birthdays.length > 0 && <section aria-label="Birthday greetings" className="bg-primary-container py-6 text-on-primary-container">
        <div className="container-page flex flex-col gap-4">
          {birthdays.map((person) => <div key={`${person.name}-${person.dateWithoutYear}`} className="flex flex-col gap-1">
            <p className="font-semibold">Happy birthday, {person.name} · {person.dateWithoutYear}</p>
            <p className="text-body-md">We thank God for your life and pray He gives you wisdom, strength and joy in the year ahead.</p>
          </div>)}
        </div>
      </section>}

      <Hero programme={featured} live={live} now={now} fellowshipCount={fellowshipCount} />

      {/* Latest announcement + facts */}
      <section aria-label="JCCF at a glance" className="section">
        <div className="container-page flex flex-col gap-12 expanded:gap-16">
          {announcement && (
            <Link href={`/blog/${announcement.slug}`}
              className="group flex flex-col gap-2 rounded-xl border border-outline-variant bg-surface-container-lowest p-4 transition-colors hover:bg-surface-container-low medium:flex-row medium:items-center medium:gap-4 medium:px-6">
              <StatusChip kind="new" icon="campaign" className="self-start medium:self-auto">News</StatusChip>
              <span className="flex-1 text-title-md font-semibold">{announcement.title}</span>
              <span className="text-body-md text-on-surface-variant">{formatLongDate(announcement.date)}</span>
              <Icon name="arrow_forward" className="hidden text-primary transition-transform group-hover:translate-x-1 medium:block" />
            </Link>
          )}
          <Stats stats={settings.stats.map((s) => (/fellowship/i.test(s.label) ? { ...s, value: fellowshipCount } : s))} />
        </div>
      </section>

      {/* Start here */}
      <section aria-labelledby="start-title" className="section pt-0">
        <div className="container-page">
          <SectionHeader id="start-title" title="New to FUTA? Start here" />
          <StartHere
            fellowshipCount={fellowshipCount}
            photo={{ ...PHOTOS.findFellowship, alt: '' }}
            sermonPhoto={{ ...PHOTOS.sermons, alt: '' }}
            sermon={videos[0] ? { thumb: videos[0].thumbnail, title: videos[0].title } : null}
          />
        </div>
      </section>

      <Pillars />

      {/* Upcoming programmes */}
      {(featured || nextThree.length > 0) && (
        <section aria-labelledby="next-title" className="section bg-surface-container-low">
          <div className="container-page">
            <SectionHeader
              id="next-title"
              title="Upcoming programmes"
              lead="When the Household meets, every fellowship sets its own meeting aside and we all come together."
              action={<LinkButton href="/programmes" variant="outlined" trailingIcon="arrow_forward">All programmes</LinkButton>}
            />
            {featured && <FeaturedProgramme p={featured} now={now} backdrop={{ ...PHOTOS.programmes, alt: '' }} />}
            {nextThree.length > 0 && (
              <ul data-reveal-stagger className="mt-6 grid gap-6 medium:grid-cols-2 expanded:grid-cols-3">
                {nextThree.map((p) => <li key={p.slug}><ProgrammeCard p={p} now={now} /></li>)}
              </ul>
            )}
          </div>
        </section>
      )}

      <PhotoBand
        image={{ ...PHOTOS.history, alt: '' }}
        title="One Lord, one faith, one baptism"
        cite="Ephesians 4:5"
        body="At combined programmes, every fellowship sets its own meeting aside and we worship together as one Household."
        action={<LinkButton href="/about" tone="stage" variant="filled-inverse" trailingIcon="arrow_forward">Read our history</LinkButton>}
      />

      {/* Latest sermons, or the live player when live */}
      {live.live ? (
        <LivePlayer live={live} heading="h2" compactTop />
      ) : (
        <section aria-labelledby="sermons-title" className="section">
          <div className="container-page">
            <SectionHeader
              id="sermons-title"
              title="Latest sermons"
              lead={<>From our YouTube channel. Videos load only when you tap play, so they don’t use up your data. <a href={youtubeUrls.subscribe} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary">Subscribe on YouTube</a> to hear when we go live.</>}
              action={<LinkButton href="/media" variant="outlined" trailingIcon="arrow_forward">All sermons</LinkButton>}
            />
            <Carousel label="Latest sermons" autoPlay={3500} trackClassName="auto-cols-[85%] medium:auto-cols-[calc((100%-24px)/2)] expanded:auto-cols-[calc((100%-48px)/3)]">
              {videos.slice(0, 6).map((v) => <li key={v.id}><SermonCard v={v} /></li>)}
            </Carousel>
          </div>
        </section>
      )}

      {president && (
        // Light here: the dark Give band follows, and two dark bands in a row read as one block.
        <section aria-label="Household President" className="section bg-surface-container-low">
          <div className="container-page">
            <PresidentSplit president={president} tone="light" />
          </div>
        </section>
      )}

      <GiveCta image={{ ...PHOTOS.give, alt: '' }} give={give} />

      {/* Last before the newsletter band, which starts on the page colour: keep this one light. */}
      <JoinCommunity settings={settings} />
    </>
  );
}
