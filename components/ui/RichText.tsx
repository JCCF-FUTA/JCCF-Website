import Image from 'next/image';
import { PortableText, type PortableTextBlock, type PortableTextComponents } from 'next-sanity';
import { LiteYouTube } from '@/components/media/LiteYouTube';
import { youtubeIdFrom } from '@/lib/sermons/audio-rules';

type BodyImage = { url?: string; asset?: { url?: string }; alt?: string; caption?: string; width?: number; height?: number; lqip?: string };

const components: PortableTextComponents = {
  types: {
    // Body pictures keep their own shape (no crop), load lazily and are served at reading width.
    image: ({ value }: { value: BodyImage }) => {
      const src = value.url ?? value.asset?.url;
      if (!src) return null;
      const w = value.width ?? 1600;
      const h = value.height ?? 900;
      return (
        <figure className="my-8">
          <Image
            src={src} alt={value.alt ?? ''} width={w} height={h} sizes="(min-width: 840px) 672px, 100vw"
            placeholder={value.lqip ? 'blur' : 'empty'} blurDataURL={value.lqip}
            className="h-auto w-full rounded-xl"
          />
          {value.caption && <figcaption className="mt-2 text-body-sm text-on-surface-variant">{value.caption}</figcaption>}
        </figure>
      );
    },
    // Same look as the newsletter's scripture block: red bar, pale background, the verse in the display face.
    scripture: ({ value }: { value: { verse?: string; reference?: string } }) =>
      value.verse ? (
        <figure className="my-8 rounded-r-xl border-l-4 border-primary bg-primary-container/40 px-5 py-5">
          <blockquote className="border-l-0 pl-0 font-display text-[1.375rem] leading-[1.35] uppercase text-on-surface">{value.verse}</blockquote>
          {value.reference && <figcaption className="mt-3 text-label-lg font-semibold text-primary">{value.reference}</figcaption>}
        </figure>
      ) : null,
    pullQuote: ({ value }: { value: { text?: string; attribution?: string } }) =>
      value.text ? (
        <figure className="my-10 text-center">
          <blockquote className="border-l-0 pl-0 font-display text-[1.75rem] leading-[1.25] text-balance uppercase text-on-surface">“{value.text}”</blockquote>
          {value.attribution && <figcaption className="mt-3 text-body-md text-on-surface-variant">{value.attribution}</figcaption>}
        </figure>
      ) : null,
    youtube: ({ value }: { value: { url?: string; title?: string } }) => {
      const id = value.url ? youtubeIdFrom(value.url) : null;
      if (!id) return null;
      return (
        <div className="my-8">
          <LiteYouTube id={id} title={value.title ?? 'Video'} thumbnail={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`} sizes="(min-width: 840px) 672px, 100vw" className="rounded-xl" />
        </div>
      );
    },
  },
  marks: {
    link: ({ children, value }) => {
      const href = (value as { href?: string })?.href ?? '#';
      const ext = /^https?:/.test(href);
      return <a href={href} {...(ext ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{children}</a>;
    },
    scripture: ({ children }) => <span className="text-on-surface-variant">{children}</span>,
  },
};

/** Portable Text in the reading style (DESIGN §C30). */
export function RichText({ value, className }: { value?: PortableTextBlock[]; className?: string }) {
  if (!value?.length) return null;
  return (
    <div className={`prose-jccf ${className ?? ''}`}>
      <PortableText value={value} components={components} />
    </div>
  );
}
