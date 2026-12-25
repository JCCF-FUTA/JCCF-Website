import Image from 'next/image';
import Link from 'next/link';
import { PHOTOS } from '@/lib/content/seed';
import { programmeLine } from '@/lib/format';
import type { Img, LiveStatus, Programme } from '@/lib/types';
import { LinkButton } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { SmartImage } from '@/components/ui/SmartImage';
import { Title } from '@/components/ui/Title';
import { FinderBar } from '@/components/fellowships/FinderBar';
import { Countdown } from '@/components/programmes/Countdown';
import { HeroSlider } from './HeroSlider';

const d = (n: number) => ({ '--d': n }) as React.CSSProperties;

/** Open on the programme slide while the programme is this close (and nothing is live). */
const PROGRAMME_FIRST_MS = 14 * 86_400_000;

/**
 * Home hero on stage (DESIGN §C05, amended by ANTI-SLOP.md): a slideshow of two full-screen slides.
 * 1. Welcome. Purpose: find a fellowship. "Find a fellowship" is the main button; the name search sits
 *    beside it (wide) or under it (phones). Every action fits inside the first screen.
 * 2. The next programme, on the same frame: its title, theme and buttons, and the countdown as the card.
 * No slide controls (the Household's call): it moves on by itself. It opens on the programme while one is
 * 14 days away or closer, otherwise on the welcome. With no upcoming programme it's the welcome alone.
 */
export function Hero({ programme, live, now, fellowshipCount }: { programme: Programme | null; live: LiveStatus; now: number; fellowshipCount: number }) {
  if (!programme) {
    return (
      <section data-hero className="theme-stage relative isolate">
        <Welcome live={live} fellowshipCount={fellowshipCount} priority />
      </section>
    );
  }
  const programmeFirst = !live.live && new Date(programme.start).getTime() - now <= PROGRAMME_FIRST_MS;
  return (
    <HeroSlider
      label="Welcome and next programme"
      initial={programmeFirst ? 1 : 0}
      slides={[
        { label: 'Welcome', content: <Welcome live={live} fellowshipCount={fellowshipCount} priority={!programmeFirst} /> },
        { label: `Next programme: ${programme.title}`, content: <ProgrammeSlide p={programme} now={now} priority={programmeFirst} /> },
      ]}
    />
  );
}

/**
 * The frame both slides share: a full-screen photo, the text column on the left and a light card on the
 * right (wide screens), or the card under the buttons (phones and tablets).
 */
function Slide({ image, imagePosition, priority, aside, below, children }: {
  image: Img; imagePosition: string; priority: boolean; aside: React.ReactNode; below: React.ReactNode; children: React.ReactNode;
}) {
  return (
    <div className="relative flex min-h-[100svh] flex-col overflow-hidden expanded:max-h-[900px]">
      <div className="absolute inset-0 -z-10" data-hero-bg>
        <SmartImage image={image} sizes="100vw" priority={priority} decorative imgClassName={imagePosition} />
      </div>
      <div className="overlay-stage absolute inset-0 -z-10" aria-hidden="true" />
      {/* Readability behind the text column on wide screens */}
      <div className="absolute inset-0 -z-10 hidden bg-gradient-to-r from-black/75 via-black/40 to-black/10 expanded:block" aria-hidden="true" />

      <div className="container-page grid flex-1 items-end gap-8 pt-24 pb-6 medium:pt-28 expanded:grid-cols-12 expanded:items-center expanded:gap-12 expanded:pt-28 expanded:pb-16">
        <div className="flex flex-col items-start gap-5 expanded:col-span-7">{children}</div>
        <div data-hero-item style={d(3)} className="hidden w-full expanded:col-span-5 expanded:block expanded:justify-self-end expanded:max-w-[440px]">
          {aside}
        </div>
      </div>
      <div className="container-page flex flex-col gap-2 pb-6 expanded:hidden" data-hero-item style={d(3)}>
        {below}
      </div>
    </div>
  );
}

const LEAD = 'max-w-[46ch] text-body-lg text-white/90 medium:text-[1.125rem] medium:leading-7';

/** Purpose: find a fellowship. "Find a fellowship" is the main button; the name search is the card. */
function Welcome({ live, fellowshipCount, priority }: { live: LiveStatus; fellowshipCount: number; priority: boolean }) {
  return (
    <Slide
      image={PHOTOS.stage}
      imagePosition="object-[50%_35%]"
      priority={priority}
      aside={live.live ? <LiveTeaser live={live} /> : (
        <div className="theme-light rounded-2xl p-6 shadow-elev-3">
          <h2 data-snow="heading" className="text-title-lg font-semibold">Know the fellowship’s name?</h2>
          <p className="mt-1 mb-4 text-body-md text-on-surface-variant">Search all {fellowshipCount} fellowships and Christian groups by name or abbreviation.</p>
          <FinderBar flat />
        </div>
      )}
      below={<FinderBar />}
    >
      <Title
        as="h1"
        size="hero"
        tone="stage"
        text={'Till we all come\nin the unity\n*of the faith*'}
        heroItem={0}
        className="text-[clamp(2.75rem,12vw,6rem)] expanded:text-[clamp(3.5rem,6.2vw,6rem)]"
      />
      <p data-hero-item style={d(1)} className={LEAD}>
        Every Protestant fellowship and Christian group at FUTA belongs to one Household, the Joint Christian Campus Fellowship. Find yours and visit this week.
      </p>
      <div data-hero-item style={d(2)} className="flex flex-wrap gap-3">
        <LinkButton href="/fellowships" size="lg" tone="stage" icon="search">Find a fellowship</LinkButton>
        {live.live ? (
          <LinkButton href="/media#live" size="lg" tone="stage" variant="filled-inverse">
            <span className="mr-2 inline-block size-2 rounded-full bg-live animate-live-pulse" aria-hidden="true" />
            Watch the live service
          </LinkButton>
        ) : (
          <LinkButton href="/media" size="lg" tone="stage" variant="outlined" icon="play_arrow">Watch sermons</LinkButton>
        )}
      </div>
    </Slide>
  );
}

/** Purpose: come to the next programme. Its title is the headline, the countdown is the card. */
function ProgrammeSlide({ p, now, priority }: { p: Programme; now: number; priority: boolean }) {
  const href = `/programmes/${p.slug}`;
  // The last word in red, like "of the faith" on the welcome slide.
  const words = p.title.replaceAll('*', '').trim().split(/\s+/);
  const title = words.length > 1 ? `${words.slice(0, -1).join(' ')} *${words.at(-1)}*` : `*${words[0]}*`;
  const countdown = (
    <div className="theme-light rounded-2xl p-4 shadow-elev-3 medium:p-6">
      <Countdown title={p.title} start={p.start} end={p.end} dateLine={programmeLine(p)} now={now} variant="light" hideTitle />
    </div>
  );
  return (
    <Slide
      image={PHOTOS.programmes}
      imagePosition="object-[50%_30%]"
      priority={priority}
      aside={countdown}
      below={countdown}
    >
      <Title
        as="h2"
        size="hero"
        tone="stage"
        text={title}
        heroItem={0}
        className="text-[clamp(2.75rem,12vw,6rem)] expanded:text-[clamp(3.5rem,6.2vw,6rem)]"
      />
      {p.theme && <p data-hero-item style={d(1)} className={LEAD}>{p.theme}</p>}
      <div data-hero-item style={d(2)} className="flex flex-wrap gap-3">
        <LinkButton href={href} size="lg" tone="stage" trailingIcon="arrow_forward">Programme details</LinkButton>
        {/* Phones: one button, so the slide fits the first screen (cn doesn't merge classes, hence the span) */}
        <span className="hidden medium:inline-flex"><LinkButton href="/programmes" size="lg" tone="stage" variant="outlined">All programmes</LinkButton></span>
      </div>
    </Slide>
  );
}

function LiveTeaser({ live }: { live: LiveStatus }) {
  return (
    <Link href="/media#live" className="group glass block overflow-hidden rounded-xl">
      <div className="relative aspect-video">
        {live.videoId ? (
          <Image src={`https://i.ytimg.com/vi/${live.videoId}/hqdefault_live.jpg`} alt="" fill sizes="(min-width: 840px) 420px, 100vw" className="object-cover" />
        ) : (
          <div className="tile-brand absolute inset-0" />
        )}
        <span className="absolute left-3 top-3 inline-flex h-7 items-center gap-1.5 rounded-full bg-live px-3 text-label-md font-semibold uppercase text-white">
          <span className="size-1.5 rounded-full bg-white animate-live-pulse" aria-hidden="true" /> Live
        </span>
        <span className="absolute inset-0 m-auto inline-flex size-16 items-center justify-center rounded-full bg-white/90 text-stage transition-transform group-hover:scale-105">
          <Icon name="play_arrow" filled size={32} />
        </span>
      </div>
      <div className="flex items-center justify-between gap-3 p-5">
        <div className="min-w-0">
          <p className="text-label-md font-semibold uppercase text-on-stage-variant">We are live</p>
          <p className="truncate text-title-md font-semibold">{live.title}</p>
        </div>
        <span className="inline-flex h-10 shrink-0 items-center rounded-full bg-white px-4 text-label-lg font-semibold text-stage">Join now</span>
      </div>
    </Link>
  );
}
