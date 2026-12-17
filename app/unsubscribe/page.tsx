import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { Button, buttonClasses } from '@/components/ui/Button';
import { loadPreferences, type Preferences } from '@/lib/newsletter/preferences';
import { findByToken, isToken } from '@/lib/newsletter/unsubscribe';
import { BackButton } from '@/components/site/BackButton';

export const metadata: Metadata = { title: 'Your emails', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const CONTACT = 'info@jccffuta.org';

/** k•••@gmail.com: enough to recognise your address if the link was forwarded, not enough to read it. */
const mask = (email: string) => {
  const [user, domain] = email.split('@');
  return `${user.slice(0, 1)}${'•'.repeat(Math.min(6, Math.max(3, user.length - 1)))}@${domain}`;
};

type Search = { t?: string; done?: string; resubscribed?: string; saved?: string; error?: string };

const field = 'h-14 w-full rounded-full border border-outline bg-surface-container-lowest px-5 text-body-lg text-on-surface outline-none transition-colors focus:border-2 focus:border-primary';
const choice = 'flex min-h-12 items-start gap-3 rounded-2xl px-1 py-2 text-body-lg';
const box = 'mt-1 size-5 shrink-0 accent-primary';

/** "Manage your emails": what they get, by the link's private token. Mobile first; works without JavaScript. */
function ManageForm({ action, p }: { action: string; p: Preferences }) {
  return (
    <form method="post" action={action} className="flex flex-col gap-8">
      <input type="hidden" name="from" value="page" />
      <input type="hidden" name="action" value="preferences" />
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-2 text-title-md font-semibold">Programme reminders</legend>
        {([
          ['all', 'All reminders', 'From 50 days before a programme to the day itself, and a recap after.'],
          ['fewer', 'Fewer', 'A week before, on the day, and the recap.'],
          ['none', 'None', 'No reminders or recaps.'],
        ] as const).map(([v, label, hint]) => (
          <label key={v} className={choice}>
            <input type="radio" name="reminders" value={v} defaultChecked={p.reminders === v} className={box} />
            <span><span className="font-semibold">{label}</span><span className="block text-body-md text-on-surface-variant">{hint}</span></span>
          </label>
        ))}
      </fieldset>

      <fieldset className="flex flex-col gap-1">
        <legend className="mb-2 text-title-md font-semibold">Other emails</legend>
        <label className={choice}>
          <input type="checkbox" name="greetings" defaultChecked={p.greetings} className={box} />
          <span><span className="font-semibold">Greetings</span><span className="block text-body-md text-on-surface-variant">New month, new year, Easter, Christmas and other holidays.</span></span>
        </label>
        {p.birthday !== null && (
          <label className={choice}>
            <input type="hidden" name="birthday_shown" value="1" />
            <input type="checkbox" name="birthday" defaultChecked={p.birthday} className={box} />
            <span><span className="font-semibold">Birthday email</span><span className="block text-body-md text-on-surface-variant">A short note from the Household on your birthday.</span></span>
          </label>
        )}
        {p.scholarships !== null && (
          <label className={choice}>
            <input type="hidden" name="scholarships_shown" value="1" />
            <input type="checkbox" name="scholarships" defaultChecked={p.scholarships} className={box} />
            <span><span className="font-semibold">Scholarships and internships every Monday</span><span className="block text-body-md text-on-surface-variant">New ones and those closing soon. None when there’s nothing new.</span></span>
          </label>
        )}
        <label className={choice}>
          <input type="checkbox" name="newsletter" defaultChecked={p.newsletter} className={box} />
          <span><span className="font-semibold">Newsletters</span><span className="block text-body-md text-on-surface-variant">News and letters from the Household Executive.</span></span>
        </label>
      </fieldset>

      <div><Button type="submit" variant="filled">Save my choices</Button></div>
    </form>
  );
}

/**
 * Where "Manage your emails" and "Unsubscribe" in every email land: choose what to get, or stop
 * everything. Works without JavaScript: the forms POST to /api/unsubscribe, which redirects back here.
 */
export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const t = sp.t ?? '';
  const sub = isToken(t) ? await findByToken(t) : null;
  const action = `/api/unsubscribe?t=${encodeURIComponent(t)}`;

  let view: { title: string; body: React.ReactNode; actions?: React.ReactNode; manage?: React.ReactNode };
  if (t === 'test' || t === 'preview') {
    view = { title: 'This link is from a test email', body: 'Nothing has changed. In a real email, this link opens the reader’s own email choices.' };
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
    const prefs = await loadPreferences(t);
    view = {
      title: 'Your emails from JCCF FUTA',
      body: <>For {mask(sub.email)}. Choose what you’d like to get.</>,
      manage: (
        <>
          {sp.saved && <p role="status" className="rounded-2xl bg-primary-container px-5 py-4 text-body-lg text-on-primary-container">Saved. Your choices apply from the next email.</p>}
          {prefs && <ManageForm action={action} p={prefs} />}
          <section id="everything" aria-labelledby="everything-title" className="flex scroll-mt-8 flex-col gap-3 border-t border-outline-variant pt-8">
            <h2 id="everything-title" className="text-title-lg font-semibold">Unsubscribe from everything</h2>
            <p className="text-body-lg text-pretty">No newsletters, reminders, greetings, birthday or scholarship emails from JCCF FUTA.</p>
            <form method="post" action={action}>
              <input type="hidden" name="from" value="page" />
              <Button type="submit" variant="outlined">Unsubscribe from everything</Button>
            </form>
          </section>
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
          {view.manage && <div className="mt-4 flex flex-col gap-10">{view.manage}</div>}
        </div>
      </main>
    </div>
  );
}
