import { Crumbs } from '@/components/site/Crumbs';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getSermon, getSermons } from '@/lib/data';
import { formatLongDate } from '@/lib/format';
import { Icon } from '@/components/ui/Icon';
import { LiteYouTube } from '@/components/media/LiteYouTube';
import { SermonAudio } from '@/components/media/SermonAudio';
import { TelegramPost } from '@/components/media/TelegramPost';
import { sermonPlace } from '@/lib/programmes/programme-types';
import { youtubeUrls } from '@/lib/youtube-urls';

const linkClass = 'inline-flex min-h-12 items-center gap-1.5 rounded-full border border-outline-variant px-4 text-label-lg font-semibold text-primary hover:bg-surface-container';

export const revalidate = 300;

export async function generateStaticParams() {
  return (await getSermons()).map((s) => ({ slug: s.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const s = await getSermon((await params).slug);
  if (!s) return {};
  const image = s.thumbnail?.url ? `${s.thumbnail.url}?w=1200&h=630&fit=crop` : s.youtubeId ? `https://i.ytimg.com/vi/${s.youtubeId}/hqdefault.jpg` : null;
  return {
    title: s.title,
    description: s.summary ?? [s.preacher, s.scripture, s.series, formatLongDate(s.date)].filter(Boolean).join(' · '),
    alternates: { canonical: `/media/${s.slug}` },
    openGraph: { type: 'article', publishedTime: s.date, images: image ? [{ url: image }] : undefined },
  };
}

/** One sermon: YouTube video (lite embed), audio with download, notes, and an optional Telegram post. */
export default async function SermonPage({ params }: { params: Promise<{ slug: string }> }) {
  const s = await getSermon((await params).slug);
  if (!s) notFound();
  const paragraphs = s.notes?.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean) ?? [];
  const minister = [s.ministerTitle, s.preacher].filter(Boolean).join(' ');
  // Other sermons from the same programme, in day order
  const more = s.programme
    ? (await getSermons())
        .filter((x) => x.programme?.slug === s.programme!.slug && x.slug !== s.slug)
        .sort((a, b) => (a.dayNumber ?? 99) - (b.dayNumber ?? 99) || a.date.localeCompare(b.date))
        .slice(0, 6)
    : [];

  return (
    <article>
      <header className="theme-stage">
        <div className="container-page flex flex-col gap-5 hero-top pb-12 expanded:pb-16">
          <Crumbs items={[{ label: 'Sermons', href: '/media' }, ...(s.series ? [{ label: s.series }] : [])]} />
          <h1 data-snow="heading" className="type-display max-w-[22ch] text-display-lg text-balance" data-hero-item style={{ '--d': 1 } as React.CSSProperties}>{s.title}</h1>
          <p data-hero-item className="text-body-lg text-on-stage-variant">
            <time dateTime={s.date}>{formatLongDate(s.date)}</time>
            {minister && <> · {minister}</>}
            {s.programme && <> · <Link href={`/programmes/${s.programme.slug}`} className="underline hover:text-on-stage">{sermonPlace(s.programme.title, s.dayNumber)}</Link></>}
          </p>
          {s.scripture && <p data-hero-item className="text-title-md font-semibold text-on-stage">{s.scripture}</p>}
        </div>
      </header>

      <div className="container-page section">
        <div className="mx-auto flex max-w-prose flex-col gap-8">
          {s.summary && <p className="text-body-lg text-on-surface-variant">{s.summary}</p>}
          {s.youtubeId && (
            <LiteYouTube id={s.youtubeId} title={s.title} thumbnail={`https://i.ytimg.com/vi/${s.youtubeId}/hqdefault.jpg`} sizes="(min-width: 840px) 672px, 100vw" priority className="rounded-xl" />
          )}
          {s.audioUrl && <SermonAudio audioUrl={s.audioUrl} title={s.title} sizeMb={s.audioSizeMb} durationSec={s.durationSec} />}
          {(s.youtubeId || s.telegramUrl) && (
            <div className="flex flex-wrap gap-2">
              {s.youtubeId && <a href={youtubeUrls.watch(s.youtubeId)} target="_blank" rel="noopener noreferrer" className={linkClass}><Icon name="play_arrow" size={20} /> Watch on YouTube</a>}
              {s.telegramUrl && <a href={s.telegramUrl} target="_blank" rel="noopener noreferrer" className={linkClass}><Icon name="send" size={20} /> Listen on Telegram</a>}
            </div>
          )}
          {paragraphs.length > 0 && (
            <section aria-labelledby="notes" className="flex flex-col gap-4">
              <h2 id="notes" className="type-headline text-headline-sm">Sermon notes</h2>
              {paragraphs.map((p, i) => <p key={i} className="whitespace-pre-line text-body-lg">{p}</p>)}
            </section>
          )}
          {s.telegramPost && (
            <section aria-labelledby="telegram" className="flex flex-col gap-3">
              <h2 id="telegram" className="text-title-md font-semibold">On Telegram</h2>
              <TelegramPost post={s.telegramPost} />
            </section>
          )}
          {more.length > 0 && s.programme && (
            <section aria-labelledby="more" className="flex flex-col gap-4 border-t border-outline-variant pt-6">
              <h2 id="more" className="type-headline text-headline-sm">More from this programme</h2>
              <ul className="flex flex-col divide-y divide-outline-variant">
                {more.map((x) => (
                  <li key={x.slug}>
                    <Link href={`/media/${x.slug}`} className="flex min-h-12 flex-col gap-0.5 py-3 hover:text-primary">
                      <span className="text-title-md font-semibold">{x.title}</span>
                      <span className="text-body-md text-on-surface-variant">{[x.dayNumber ? `Day ${x.dayNumber}` : null, [x.ministerTitle, x.preacher].filter(Boolean).join(' ')].filter(Boolean).join(' · ')}</span>
                    </Link>
                  </li>
                ))}
              </ul>
              <Link href={`/media?programme=${encodeURIComponent(s.programme.slug)}`} className="inline-flex min-h-12 items-center gap-1 font-semibold text-primary">All sermons from this programme <Icon name="arrow_forward" size={20} /></Link>
            </section>
          )}
          <div className="border-t border-outline-variant pt-6">
            <Link href="/media" className="inline-flex h-12 items-center gap-1 text-label-lg font-semibold text-primary"><Icon name="arrow_back" size={20} /> All sermons</Link>
          </div>
        </div>
      </div>
    </article>
  );
}
