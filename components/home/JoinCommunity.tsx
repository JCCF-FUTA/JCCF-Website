import Link from 'next/link';
import type { SiteSettings } from '@/lib/types';
import { LinkButton } from '@/components/ui/Button';
import { Brand, type BrandName } from '@/components/ui/Brand';
import { Icon } from '@/components/ui/Icon';
import { Title } from '@/components/ui/Title';

const OTHERS: { key: Exclude<BrandName, 'whatsapp' | 'tiktok' | 'x' | 'google'>; label: string }[] = [
  { key: 'telegram', label: 'Telegram' },
  { key: 'instagram', label: 'Instagram' },
  { key: 'youtube', label: 'YouTube' },
  { key: 'facebook', label: 'Facebook' },
];

/** "@handle" from a profile URL, or the bare host when the URL has no readable handle. */
function handle(url: string) {
  try {
    const u = new URL(url);
    const first = u.pathname.split('/').filter(Boolean)[0];
    if (!first || first === 'people') return u.hostname.replace(/^www\./, '');
    return first.startsWith('@') ? first : `@${first}`;
  } catch {
    return url;
  }
}

/**
 * Home → Join our community. The WhatsApp channel is the main action (dates and venue changes go there first);
 * the other platforms are a plain list of links, not icon tiles.
 */
export function JoinCommunity({ settings }: { settings: SiteSettings }) {
  const whatsapp = settings.socials.whatsapp ?? settings.whatsappChannel;
  const others = OTHERS.map((o) => ({ ...o, href: settings.socials[o.key] })).filter((o): o is typeof o & { href: string } => Boolean(o.href));
  if (!whatsapp && others.length === 0) return null;

  return (
    <section aria-labelledby="community-title" className="section">
      <div className="container-page grid gap-10 expanded:grid-cols-12 expanded:gap-12">
        <div className="flex flex-col items-start gap-5 expanded:col-span-5">
          <Title id="community-title" text="Join our community" />
          <p data-reveal="up" className="max-w-[44ch] text-body-lg text-on-surface-variant">
            Programme dates, venue changes and announcements go out on the JCCF FUTA WhatsApp channel first. Follow the Household on the platforms you already use.
          </p>
          {whatsapp && (
            <LinkButton href={whatsapp} size="lg" className="mt-1">
              <span className="inline-flex items-center gap-2"><Brand name="whatsapp" size={20} /> Join the WhatsApp channel</span>
            </LinkButton>
          )}
          <p data-reveal="up" className="text-body-lg text-on-surface-variant">
            A ministry, church or organisation that wants to work with us?{' '}
            <Link href="/contact?topic=collaborations" className="inline-flex min-h-12 items-center gap-1 font-semibold text-primary underline-offset-4 hover:underline">
              Partner with us <Icon name="arrow_forward" size={20} />
            </Link>
          </p>
        </div>

        {others.length > 0 && (
          <ul className="border-t border-outline-variant expanded:col-span-6 expanded:col-start-7 expanded:self-end" aria-label="Other places to follow JCCF FUTA">
            {others.map((o) => (
              <li key={o.key} className="border-b border-outline-variant">
                <a
                  href={o.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex min-h-16 items-center gap-4 py-3 transition-colors hover:text-primary"
                >
                  <Brand name={o.key} size={22} className="text-on-surface-variant transition-colors group-hover:text-primary" />
                  <span className="text-title-md font-semibold">{o.label}</span>
                  <span className="min-w-0 flex-1 truncate text-body-md text-on-surface-variant">{handle(o.href)}</span>
                  <Icon name="north_east" size={20} className="shrink-0 text-on-surface-variant transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary" />
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
