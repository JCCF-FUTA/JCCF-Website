import { cn } from '@/lib/cn';
import { NewsletterForm } from './NewsletterForm';

/**
 * Newsletter sign-up (DESIGN §C18, PRD F7). The WhatsApp channel lives in Home → Join our community.
 * `band` is the sign-up above the footer on every page (the site's only email sign-up): a deep red card
 * floating across the seam between the page and the footer, heading on the left, form on the right.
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
    <div className={cn('grid gap-8 rounded-3xl bg-on-primary-container px-6 py-10 text-white medium:px-10 expanded:grid-cols-12 expanded:items-center expanded:gap-12 expanded:px-14 expanded:py-14', variant === 'band' && 'shadow-elev-3')}>
      <div className="flex flex-col gap-4 expanded:col-span-6">
        <h2 id={`newsletter-${source}`} className="type-headline text-headline-lg text-white">Subscribe to our newsletter</h2>
        <p className="max-w-[46ch] text-body-lg text-white/85">
          Household programme dates, announcements and devotionals in your inbox. Up to two emails a month. No spam.
        </p>
      </div>
      <div className="flex flex-col gap-3 expanded:col-span-6 expanded:col-start-7">
        <NewsletterForm source={source} tone="deep" />
        <p className="text-body-sm text-white/70">JCCF updates only. Unsubscribe any time.</p>
      </div>
    </div>
  );

  if (variant === 'band') {
    return (
      // Top half page colour, bottom half footer colour: the card sits across the join.
      <section aria-labelledby={`newsletter-${source}`} className={cn('bg-surface pt-12 expanded:pt-20', className)}>
        <div className="relative">
          <div aria-hidden="true" className="theme-stage absolute inset-x-0 bottom-0 h-1/2" />
          <div className="container-page relative">{card}</div>
        </div>
      </section>
    );
  }
  return <div className={className}>{card}</div>;
}
