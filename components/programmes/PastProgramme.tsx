import Link from 'next/link';
import { Crumbs } from '@/components/site/Crumbs';
import { AlbumGallery } from '@/components/gallery/Lightbox';
import { NewsletterForm } from '@/components/engage/NewsletterForm';
import { LinkButton } from '@/components/ui/Button';
import { LiteYouTube } from '@/components/media/LiteYouTube';
import { SermonAudio } from '@/components/media/SermonAudio';
import { SermonCard } from '@/components/media/SermonCard';
import { StatusChip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { RichText } from '@/components/ui/RichText';
import { SmartImage } from '@/components/ui/SmartImage';
import { formatLongDate, formatRange, programmeLine } from '@/lib/format';
import { SERIES, seriesOf } from '@/lib/programmes/series';
import { youtubeIdFrom } from '@/lib/sermons/audio-rules';
import type { Programme, Video } from '@/lib/types';
import { PastCard } from './PastCard';

/**
 * A programme after its end date: what happened. Recap, the recording, the sermons with their audio,
 * the photos (lightbox), other editions of the same series, and "tell me about the next one".
 */
export function PastProgramme({ p, videos, editions }: { p: Programme; videos: Video[]; editions: Programme[] }) {
  const series = seriesOf(p);
  const s = SERIES[series];
  const recordingId = p.recordingUrl ? youtubeIdFrom(p.recordingUrl) : null;
  const photos = p.photos ?? [];
  const sermons = p.relatedSermons ?? [];
  // YouTube videos already listed as a sermon with its own page aren't shown twice.
  const extraVideos = videos.filter((v) => !sermons.some((x) => x.youtubeId === v.id) && v.id !== recordingId);
  const hero = p.flyer?.url ? p.flyer : photos[0];

  return (
    <>
      <section className="theme-stage relative isolate overflow-hidden">
        <div className="absolute inset-0 -z-10 opacity-30 blur-2xl" aria-hidden="true">
          <SmartImage image={hero} sizes="50vw" decorative />
        </div>
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-stage/60 to-stage" aria-hidden="true" />
        <div className="container-page hero-top grid gap-10 pb-16 expanded:grid-cols-12 expanded:items-center expanded:pb-24">
          <div className="relative mx-auto aspect-[4/5] w-full max-w-[420px] overflow-hidden rounded-xl shadow-elev-5 expanded:col-span-5" data-hero-item>
            <SmartImage image={hero} sizes="(min-width: 840px) 420px, 90vw" priority fallbackLabel={s.label} imgClassName={p.flyer?.url ? '' : 'object-center'} />
          </div>
          <div className="flex flex-col items-start gap-6 expanded:col-span-7">
            <Crumbs back={false} items={[{ label: 'Past programmes', href: '/programmes/past' }, { label: s.label, href: series === 'other' ? undefined : `/programmes/past?series=${series}` }]} />
            <div className="flex flex-wrap gap-2" data-hero-item>
              <StatusChip kind="stage">Past programme</StatusChip>
              {!!photos.length && <StatusChip kind="stage" icon="photo_library">{photos.length} photos</StatusChip>}
            </div>
            <h1 className="type-display text-display-lg text-balance" data-hero-item style={{ '--d': 1 } as React.CSSProperties}>{p.title}</h1>
            {p.theme && <p data-hero-item className="text-title-lg text-glow">{p.theme}</p>}
            <p data-hero-item className="flex items-center gap-2 text-body-lg text-on-stage-variant"><Icon name="calendar_month" /> {programmeLine(p)}</p>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container-page grid gap-12 expanded:grid-cols-12">
          <div className="flex flex-col gap-12 expanded:col-span-8">
            <div>
              <h2 className="type-headline mb-6 text-headline-md">{p.recap?.length ? 'What happened' : 'About this programme'}</h2>
              {p.recap?.length ? <RichText value={p.recap} /> : p.body?.length ? <RichText value={p.body} /> : <p className="prose-jccf text-on-surface-variant">{p.summary ?? 'We’re still writing up what happened. Check back soon.'}</p>}
            </div>

            {recordingId && (
              <div>
                <h2 className="type-headline mb-6 text-headline-md">Watch the recording</h2>
                <LiteYouTube id={recordingId} title={`${p.title}: recording`} thumbnail={`https://i.ytimg.com/vi/${recordingId}/hqdefault.jpg`} sizes="(min-width: 840px) 66vw, 100vw" className="rounded-xl" />
              </div>
            )}

            {sermons.length > 0 && (
              <div>
                <h2 className="type-headline mb-6 text-headline-md">Sermons</h2>
                <ul className="flex flex-col gap-4">
                  {sermons.map((x) => (
                    <li key={x.slug} className="flex flex-col gap-3 rounded-xl border border-outline-variant bg-surface-container-lowest p-5">
                      <div>
                        <h3 className="text-title-md font-semibold"><Link href={`/media/${x.slug}`} className="hover:text-primary">{x.title}</Link></h3>
                        <p className="text-body-md text-on-surface-variant">{[x.preacher, x.scripture, x.date ? formatLongDate(x.date) : null].filter(Boolean).join(' · ')}</p>
                      </div>
                      {x.audioUrl ? (
                        <SermonAudio audioUrl={x.audioUrl} title={x.title} sizeMb={x.audioSizeMb} durationSec={x.durationSec} />
                      ) : (
                        <Link href={`/media/${x.slug}`} className="inline-flex h-12 items-center gap-1 self-start text-label-lg font-semibold text-primary">
                          {x.youtubeId ? 'Watch the sermon' : 'Sermon notes'} <Icon name="arrow_forward" size={20} />
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <aside className="flex flex-col gap-6 expanded:col-span-4" aria-label="Programme details">
            <dl className="flex flex-col gap-4 rounded-2xl border border-outline-variant bg-surface-container-lowest p-6">
              {[
                { icon: 'calendar_month', label: 'Date', value: formatRange(p.start, p.end) },
                ...(p.venue ? [{ icon: 'location_on', label: 'Venue', value: p.venue }] : []),
                { icon: 'event', label: 'Series', value: s.full },
              ].map((r) => (
                <div key={r.label} className="flex gap-3">
                  <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-container text-on-primary-container"><Icon name={r.icon} size={20} /></span>
                  <div>
                    <dt className="text-label-md font-semibold uppercase text-on-surface-variant">{r.label}</dt>
                    <dd className="text-body-lg">{r.value}</dd>
                  </div>
                </div>
              ))}
            </dl>
            {/* Testimonies: the form on /testimonies, with this programme already chosen. */}
            <div className="flex flex-col items-start gap-3 rounded-2xl border border-outline-variant p-6">
              <h2 className="text-title-lg font-semibold">Were you there?</h2>
              <p className="text-body-md text-on-surface-variant">If God did something for you at {p.title}, tell us. It might encourage someone else.</p>
              <LinkButton href={`/testimonies?programme=${encodeURIComponent(p.slug)}#share`} variant="outlined" icon="favorite">Share your testimony</LinkButton>
            </div>
            {/* Notify me: the site's sign-up, tagged with the series, Turnstile included. */}
            <div className="flex flex-col gap-4 rounded-2xl bg-surface-container p-6 expanded:sticky expanded:top-24">
              <h2 className="text-title-lg font-semibold">Notify me about the next {series === 'other' ? 'programme' : s.full}</h2>
              <p className="text-body-md text-on-surface-variant">We’ll email you before it starts, with news and the odd devotional. Unsubscribe any time.</p>
              <NewsletterForm source={`next-${series}`} stacked />
            </div>
          </aside>
        </div>
      </section>

      {photos.length > 0 && (
        <section aria-labelledby="photos-title" className="section bg-surface-container-low">
          <div className="container-page">
            <h2 id="photos-title" className="type-headline mb-2 text-headline-md">Photos</h2>
            <p className="mb-8 text-body-md text-on-surface-variant">Tap a photo to see it full screen. Swipe or use the arrow keys for the next one.</p>
            <AlbumGallery album={{ title: p.title, images: photos }} />
            {!!p.telegramAlbumLinks?.length && (
              <ul className="mt-8 flex flex-wrap gap-3">
                {p.telegramAlbumLinks.map((href, i) => (
                  <li key={href}>
                    <a href={href} target="_blank" rel="noopener noreferrer" className="state-layer inline-flex h-12 items-center gap-2 rounded-full border border-outline-variant px-5 text-label-lg font-semibold">
                      More photos on Telegram{p.telegramAlbumLinks!.length > 1 ? ` (${i + 1})` : ''} <Icon name="open_in_new" size={16} />
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}
      {!photos.length && !!p.telegramAlbumLinks?.length && (
        <section aria-label="Photos" className="section pt-0">
          <div className="container-page flex flex-wrap gap-3">
            {p.telegramAlbumLinks.map((href, i) => (
              <a key={href} href={href} target="_blank" rel="noopener noreferrer" className="state-layer inline-flex h-12 items-center gap-2 rounded-full border border-outline-variant px-5 text-label-lg font-semibold">
                <Icon name="photo_library" size={20} /> Photos on Telegram{p.telegramAlbumLinks!.length > 1 ? ` (${i + 1})` : ''}
              </a>
            ))}
          </div>
        </section>
      )}

      {extraVideos.length > 0 && (
        <section aria-labelledby="videos-title" className="section">
          <div className="container-page">
            <h2 id="videos-title" className="type-headline mb-8 text-headline-md">Videos from {p.title}</h2>
            <ul className="grid gap-6 medium:grid-cols-2 expanded:grid-cols-3">
              {extraVideos.map((v) => <li key={v.id}><SermonCard v={v} /></li>)}
            </ul>
          </div>
        </section>
      )}

      {editions.length > 0 && (
        <section aria-labelledby="editions-title" className="section">
          <div className="container-page">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
              <h2 id="editions-title" className="type-headline text-headline-md">Other editions of {s.full}</h2>
              <Link href={`/programmes/past?series=${series}`} className="inline-flex h-12 items-center gap-1 text-label-lg font-semibold text-primary">
                All {s.label} editions <Icon name="arrow_forward" size={20} />
              </Link>
            </div>
            <ul className="grid gap-6 medium:grid-cols-2 expanded:grid-cols-3">
              {editions.slice(0, 3).map((x) => <li key={x.slug}><PastCard p={x} /></li>)}
            </ul>
          </div>
        </section>
      )}
    </>
  );
}
