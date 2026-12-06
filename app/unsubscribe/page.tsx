import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { Button, buttonClasses } from '@/components/ui/Button';
import { findByToken, isToken } from '@/lib/newsletter/unsubscribe';
import { BackButton } from '@/components/site/BackButton';

export const metadata: Metadata = { title: 'Unsubscribe', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const CONTACT = 'info@jccffuta.org';

/** k•••@gmail.com: enough to recognise your address if the link was forwarded, not enough to read it. */
const mask = (email: string) => {
  const [user, domain] = email.split('@');
  return `${user.slice(0, 1)}${'•'.repeat(Math.min(6, Math.max(3, user.length - 1)))}@${domain}`;
};

type Search = { t?: string; done?: string; resubscribed?: string; error?: string };

/**
 * Where the "Unsubscribe" link in every newsletter lands. One question, one button, and it works
 * without JavaScript: the forms POST to /api/unsubscribe, which redirects back here.
 */
export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const t = sp.t ?? '';
  const sub = isToken(t) ? await findByToken(t) : null;
  const action = `/api/unsubscribe?t=${encodeURIComponent(t)}`;

  let view: { title: string; body: React.ReactNode; actions?: React.ReactNode };
  if (t === 'test' || t === 'preview') {
    view = { title: 'This link is from a test email', body: 'Nothing has changed. In a real newsletter, this link unsubscribes the person who received it.' };
  } else if (!isToken(t) || sp.error === 'link') {
    view = { title: 'This link is incomplete', body: <>Use the Unsubscribe link at the bottom of any JCCF FUTA email, or write to <a className="font-semibold text-primary underline" href={`mailto:${CONTACT}?subject=Unsubscribe`}>{CONTACT}</a> and we’ll take you off the list.</> };
  } else if (!sub) {
    view = { title: 'We couldn’t find this subscription', body: <>It may already have been removed. If you still get emails from us, write to <a className="font-semibold text-primary underline" href={`mailto:${CONTACT}?subject=Unsubscribe`}>{CONTACT}</a>.</> };
  } else if (sub.status === 'active' && sp.resubscribed) {
    view = {
      title: 'You’re subscribed again',
      body: `${mask(sub.email)} will get JCCF FUTA newsletters again. Every email has an unsubscribe link.`,
      actions: <Link href="/programmes" className={buttonClasses({ variant: 'filled' })}>See upcoming programmes</Link>,
    };
  } else if (sub.status === 'active') {
    view = {
      title: 'Unsubscribe from JCCF emails?',
      body: `${mask(sub.email)} will stop getting newsletters and letters from JCCF FUTA.`,
      actions: (
        <>
          <form method="post" action={action}>
            <input type="hidden" name="from" value="page" />
            <Button type="submit" variant="filled">Unsubscribe</Button>
          </form>
          <Link href="/" className={buttonClasses({ variant: 'text' })}>Keep me subscribed</Link>
        </>
      ),
    };
  } else {
    view = {
      title: 'You’re unsubscribed',
      body: `${mask(sub.email)} won’t get any more emails from JCCF FUTA.`,
      actions: sub.status === 'unsubscribed' && (
        <form method="post" action={action} className="flex flex-col items-start gap-2">
          <p className="text-body-md text-on-surface-variant">Changed your mind?</p>
          <input type="hidden" name="from" value="page" />
          <input type="hidden" name="action" value="resubscribe" />
          <Button type="submit" variant="outlined">Subscribe again</Button>
        </form>
      ),
    };
  }

  return (
    <div className="min-h-svh bg-surface">
      <header className="container-page flex h-20 items-center">
        <Link href="/" className="inline-flex min-h-12 items-center gap-2 font-semibold">
          <Image src="/brand/jccf-logo-160.webp" alt="" width={40} height={40} /> JCCF FUTA
        </Link>
      </header>
      <main className="container-page pt-4 pb-24 expanded:pt-8">
        <BackButton className="mb-8 expanded:mb-12" />
        <div className="flex max-w-[34rem] flex-col gap-5">
          <h1 className="type-headline text-headline-md text-balance">{view.title}</h1>
          <p className="text-body-lg text-pretty">{view.body}</p>
          {view.actions && <div className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-3">{view.actions}</div>}
        </div>
      </main>
    </div>
  );
}
