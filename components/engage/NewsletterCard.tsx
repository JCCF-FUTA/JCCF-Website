import { cn } from '@/lib/cn';
import { NewsletterForm } from './NewsletterForm';

/**
 * Newsletter sign-up (DESIGN §C18, PRD F7). The WhatsApp channel lives in Home → Join our community.
 * `band` is the sign-up above the footer on every page (the site's only email sign-up): a deep red card
 * on the page background, heading on the left, form on the right (restyled Dec 2026 from the team's reference).
 */
export function NewsletterCard({
  source,
  variant = 'card',
  className,
}: {
  source: string;
  variant?: 'card' | 'band';
  className?: string;
}) {
  const card = (
    <div className="grid gap-8 rounded-3xl bg-on-primary-container px-6 py-10 text-white medium:px-10 expanded:grid-cols-12 expanded:items-center expanded:gap-12 expanded:px-14 expanded:py-14">
      <div className="flex flex-col gap-4 expanded:col-span-6">
        <h2 id={`newsletter-${source}`} className="type-headline text-headline-lg text-white">Subscribe to our newsletter</h2>
        <p className="max-w-[46ch] text-body-lg text-white/85">
          Household programme dates, announcements and devotionals in your inbox. Up to two emails a month. No spam.
        </p>
      </div>
      <div className="flex flex-col gap-3 expanded:col-span-6 expanded:col-start-7">
        <p className="text-label-lg font-semibold text-white/85" aria-hidden="true">Stay up to date</p>
        <NewsletterForm source={source} tone="deep" />
        <p className="text-body-md text-white/75">We only use your email to send JCCF updates. Unsubscribe at any time.</p>
      </div>
    </div>
  );

  if (variant === 'band') {
    return (
      <section aria-labelledby={`newsletter-${source}`} className={cn('bg-surface', className)}>
        <div className="container-page py-12 expanded:py-20">{card}</div>
      </section>
    );
  }
  return <div className={className}>{card}</div>;
}
