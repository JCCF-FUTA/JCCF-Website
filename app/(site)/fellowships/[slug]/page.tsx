import type { Metadata } from 'next';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { getFellowship, getFellowships } from '@/lib/data';
import { PHOTOS } from '@/lib/content/seed';
import { SHOW_SAMPLES, SITE } from '@/lib/site';
import { Brand } from '@/components/ui/Brand';
import { LinkButton } from '@/components/ui/Button';
import { StatusChip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { SmartImage } from '@/components/ui/SmartImage';
import { AlbumGallery } from '@/components/gallery/Lightbox';
import { splitPhones } from '@/lib/content/fellowship-sheet';
import { FellowshipPhotoCard, meetingSummary, whatsappHref } from '@/components/fellowships/FellowshipCard';

export const revalidate = 300;

/** Blank lines in the sheet / Studio separate paragraphs. */
const paragraphs = (t: string) => t.split(/\n\s*\n/).map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean);

/** Search-result snippet: the first paragraph, cut at a word near 160 characters. */
function metaDescription(t: string) {
  const first = paragraphs(t)[0] ?? '';
  if (first.length <= 160) return first;
  return `${first.slice(0, 157).replace(/\s+\S*$/, '')}…`;
}

const SOCIAL_LABELS = {
  instagram: 'Instagram', facebook: 'Facebook', youtube: 'YouTube', tiktok: 'TikTok', x: 'X', telegram: 'Telegram',
} as const;

export async function generateStaticParams() {
  return (await getFellowships()).map((f) => ({ slug: f.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const f = await getFellowship((await params).slug);
  if (!f) return {};
  return {
    title: `${f.name}${f.shortName ? ` (${f.shortName})` : ''}`,
    description: f.description ? metaDescription(f.description) : `${f.name} is a constituent fellowship of ${SITE.title}. ${meetingSummary(f)}${f.venue ? ` at ${f.venue}` : ''}.`,
    openGraph: f.image?.url ? { images: [{ url: f.image.url }] } : undefined,
  };
}

export default async function FellowshipPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [f, all] = await Promise.all([getFellowship(slug), getFellowships()]);
  if (!f) notFound();

  const wa = whatsappHref(f);
  const photos = (f.photos ?? []).map((p, i) => ({ ...p, alt: p.alt || `${f.name}, photo ${i + 1}` }));
  const mapUrl = f.mapUrl ?? (f.venue ? `https://maps.google.com/?q=${encodeURIComponent(`${f.venue}, Federal University of Technology Akure`)}` : undefined);
  const firstDay = f.meetingDays[0];
  const sameDay = firstDay ? all.filter((x) => x.slug !== f.slug && x.meetingDays.includes(firstDay)).slice(0, 5) : [];

  const info = [
    f.venue ? { icon: 'location_on', label: 'Venue', value: f.venue, href: mapUrl, linkLabel: 'Open in Maps' } : null,
    f.presidentName ? { icon: 'person', label: 'President', value: f.presidentName } : null,
  ].filter(Boolean) as { icon: string; label: string; value: string; href?: string; linkLabel?: string }[];

  const socials = (Object.keys(SOCIAL_LABELS) as (keyof typeof SOCIAL_LABELS)[])
    .map((key) => ({ key, href: f[key], label: SOCIAL_LABELS[key] }))
    .filter((s): s is typeof s & { href: string } => Boolean(s.href));

  /** Hero chips: one per day, with the time when that day has a single meeting. */
  const dayChips = f.meetingDays.map((d) => {
    const times = f.meetings.filter((m) => m.day === d).map((m) => m.time);
    return { day: d, text: `${d}s${times.length === 1 && times[0] ? ` · ${times[0]}` : ''}` };
  });

  return (
    <>
      <section className="theme-stage relative isolate overflow-hidden">
        <div className="absolute inset-0 -z-10 opacity-60" data-parallax>
          <SmartImage image={f.image ?? { ...PHOTOS.stage, alt: '' }} sizes="100vw" decorative priority imgClassName="scale-110 blur-[2px]" />
        </div>
        <div className="overlay-stage absolute inset-0 -z-10" aria-hidden="true" />
        <div className="container-page pt-28 pb-12 expanded:pb-16">
          <div data-hero-item>
            <LinkButton href="/fellowships" tone="stage" variant="outlined" size="sm" icon="arrow_back">Back to fellowships</LinkButton>
          </div>
          <div className="mt-8 flex flex-col gap-6 expanded:flex-row expanded:items-end">
            <span data-hero-item className={`relative inline-flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-full font-display text-title-lg ${f.logo?.url ? 'bg-white' : 'border-2 border-white/25 bg-white/10 text-white'}`}>
              {f.logo?.url ? <Image src={f.logo.url} alt={`${f.name} logo`} fill sizes="96px" className="object-contain p-1" /> : f.shortName ?? f.name.slice(0, 3)}
            </span>
            <div className="flex flex-col gap-4">
              <h1 className="type-display text-display-lg text-balance" data-hero-item style={{ '--d': 1 } as React.CSSProperties}>{f.name}</h1>
              <div data-hero-item className="flex flex-wrap gap-2">
                <StatusChip kind="stage">{f.type === 'group' ? 'Christian group' : 'Fellowship'}</StatusChip>
                {dayChips.map((c) => (
                  <StatusChip key={c.day} kind="stage" icon="calendar_month">{c.text}</StatusChip>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container-page grid gap-10 expanded:grid-cols-12">
          <div className="flex flex-col gap-8 expanded:col-span-8">
            <div data-reveal="up">
              <h2 className="type-headline text-headline-md">About {f.shortName ?? 'the fellowship'}</h2>
              <div className="mt-4 flex max-w-prose flex-col gap-4 text-body-lg text-on-surface-variant">
                {paragraphs(f.description ?? `${f.name} is a registered constituent fellowship of the JCCF FUTA Household.`).map((t, i) => <p key={i}>{t}</p>)}
              </div>
              {f.placeholder && SHOW_SAMPLES && (
                <p className="mt-4 flex max-w-prose items-start gap-2 rounded-md bg-tertiary-container p-4 text-body-lg text-on-tertiary-container">
                  <Icon name="info" size={20} className="mt-px" /> Meeting days, time and venue shown here are not yet confirmed by the fellowship. Please check with them before you visit.
                </p>
              )}
            </div>
            {f.history && (
              <div data-reveal="up">
                <h2 className="type-headline text-headline-md">Brief history</h2>
                <div className="mt-4 flex max-w-prose flex-col gap-4 text-body-lg text-on-surface-variant">
                  {paragraphs(f.history).map((t, i) => <p key={i}>{t}</p>)}
                </div>
              </div>
            )}
            {photos.length > 0 && (
              <div data-reveal="up">
                <h2 className="type-headline mb-4 text-headline-md">Photos</h2>
                <AlbumGallery
                  album={{ title: f.shortName ?? f.name, images: photos }}
                  columnsClassName={photos.length === 1 ? 'columns-1' : 'columns-2'}
                  sizes={photos.length === 1 ? '(min-width: 840px) 66vw, 100vw' : '(min-width: 840px) 33vw, 50vw'}
                />
              </div>
            )}
          </div>

          <aside className="expanded:col-span-4" aria-label="Fellowship details">
            <div className="flex flex-col gap-5 rounded-2xl border border-outline-variant bg-surface-container-lowest p-6 expanded:sticky expanded:top-24" data-reveal="up">
              <h2 className="text-title-lg font-semibold">Visit {f.shortName ?? f.name}</h2>
              {(info.length > 0 || f.meetings.length > 0) && (
                <dl className="flex flex-col gap-4">
                  {f.meetings.length > 0 && (
                    <div className="flex gap-3">
                      <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-container text-on-primary-container"><Icon name="calendar_month" size={20} /></span>
                      <div className="min-w-0">
                        <dt className="text-label-md font-semibold uppercase text-on-surface-variant">Meetings</dt>
                        <dd>
                          <ul className="flex flex-col gap-1.5 text-body-lg">
                            {f.meetings.map((m, i) => (
                              <li key={i}>
                                <span className="font-semibold">{m.day}</span>{m.time && ` · ${m.time}`}
                                {m.label && <span className="block text-body-md text-on-surface-variant">{m.label}</span>}
                              </li>
                            ))}
                          </ul>
                        </dd>
                      </div>
                    </div>
                  )}
                  {info.map((r) => (
                    <div key={r.label} className="flex gap-3">
                      <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-container text-on-primary-container"><Icon name={r.icon} size={20} /></span>
                      <div>
                        <dt className="text-label-md font-semibold uppercase text-on-surface-variant">{r.label}</dt>
                        <dd className="text-body-lg">{r.value}</dd>
                        {r.href && (
                          <a href={r.href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center gap-1 text-label-lg font-semibold text-primary">
                            {r.linkLabel} <Icon name="north_east" size={16} />
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </dl>
              )}
              <div className="flex flex-col gap-2">
                {wa && <LinkButton href={wa} className="w-full"><span className="inline-flex items-center gap-2"><Brand name="whatsapp" /> Message on WhatsApp</span></LinkButton>}
                {f.phone && splitPhones(f.phone).map((n) => (
                  <LinkButton key={n} href={`tel:${n.replace(/[^\d+]/g, '')}`} variant="outlined" icon="call" className="w-full">Call {n}</LinkButton>
                ))}
                {f.email && <LinkButton href={`mailto:${f.email}`} variant="outlined" icon="mail" className="w-full">Email {f.shortName ?? 'us'}</LinkButton>}
              </div>
              {(socials.length > 0 || f.website) && (
                <div className="flex flex-wrap gap-2">
                  {socials.map((s) => (
                    <a key={s.key} href={s.href} target="_blank" rel="noopener noreferrer" aria-label={`${f.shortName ?? f.name} on ${s.label}`} title={s.label}
                      className="state-layer inline-flex size-12 items-center justify-center rounded-full border border-outline-variant">
                      <Brand name={s.key} />
                    </a>
                  ))}
                  {f.website && (
                    <a href={f.website} target="_blank" rel="noopener noreferrer" aria-label={`${f.shortName ?? f.name} website`} title="Website"
                      className="state-layer inline-flex size-12 items-center justify-center rounded-full border border-outline-variant">
                      <Icon name="language" size={20} />
                    </a>
                  )}
                </div>
              )}
              {!wa && !f.phone && !f.email && <p className="text-body-sm text-on-surface-variant">Contact details coming soon.</p>}
            </div>
          </aside>
        </div>
      </section>

      {sameDay.length > 0 && (
        <section aria-labelledby="same-day" className="section bg-surface-container-low">
          <div className="container-page">
            <h2 id="same-day" className="type-headline mb-8 text-headline-md">Other fellowships meeting on <span className="text-primary">{firstDay}</span></h2>
            <ul data-reveal-stagger className="snap-row auto-cols-[70%] gap-4 medium:auto-cols-[40%] expanded:grid-flow-row expanded:grid-cols-5">
              {sameDay.map((x) => <li key={x.slug}><FellowshipPhotoCard f={x} /></li>)}
            </ul>
          </div>
        </section>
      )}
    </>
  );
}
