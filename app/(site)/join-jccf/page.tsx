import type { Metadata } from 'next';
import Link from 'next/link';
import { getJoinGuide } from '@/lib/data';
import { documentsNeeded } from '@/lib/join/guide';
import { Illustration } from '@/components/join/Illustration';
import { PrintChecklist } from '@/components/join/PrintChecklist';
import { Accordion } from '@/components/ui/Accordion';
import { LinkButton } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PageHero } from '@/components/ui/PageHero';
import { RichText } from '@/components/ui/RichText';
import { SectionHeader } from '@/components/ui/SectionHeader';

export const revalidate = 300;

export const metadata: Metadata = {
  title: 'Register your fellowship with JCCF',
  description: 'How a student fellowship or Christian group at FUTA registers with the Joint Christian Campus Fellowship: who can apply, each step, and what you’ll need.',
  alternates: { canonical: '/join-jccf' },
};

const CONTACT = '/contact?topic=general&subject=Fellowship%20registration';

/** "Read them on the About page" → a link to the statement of faith. */
function withAboutLink(answer: string) {
  const at = answer.indexOf('About page');
  if (at === -1) return answer;
  return <>{answer.slice(0, at)}<Link href="/about#doctrine-title" className="font-semibold text-primary underline underline-offset-4">About page</Link>{answer.slice(at + 'About page'.length)}</>;
}

/**
 * Purpose: a fellowship leader learns whether they can register with JCCF and exactly how.
 * Second audience: a student looking for a fellowship, sent to the finder straight away.
 * Every word comes from the constitution (lib/join/guide.ts) or from Studio; empty Studio fields are hidden.
 */
export default async function JoinJccfPage() {
  const g = await getJoinGuide();
  const docs = documentsNeeded(g);

  return (
    <>
      <PageHero crumb="Join JCCF" compact title="Register your fellowship" intro={g.intro} />

      <div className="container-page pt-8 medium:pt-10 print:hidden">
        <Link
          href="/fellowships"
          className="group state-layer flex min-h-16 items-center gap-4 rounded-xl border border-outline-variant bg-surface-container-low px-5 py-4 text-body-lg"
        >
          <Icon name="search" className="shrink-0 text-primary" />
          <span className="flex-1">
            <span className="font-semibold">Looking for a fellowship to join?</span> Find one near you
          </span>
          <Icon name="arrow_forward" className="shrink-0 text-primary transition-transform duration-300 group-hover:translate-x-1 motion-reduce:transition-none" />
        </Link>
      </div>

      <section aria-labelledby="who-title" className="section">
        <div className="container-page">
          <SectionHeader id="who-title" title="Who can apply" lead="The registration committee checks every point below, for your fellowship and for the leader who brings the application." />
          <div className="grid gap-10 medium:grid-cols-2 expanded:gap-16">
            {g.requirements.map((r) => (
              <div key={r._key}>
                <h3 className="mb-4 text-title-lg font-semibold">{r.title}</h3>
                <ul className="flex flex-col gap-3">
                  {r.items.map((item) => (
                    <li key={item} className="flex gap-3 text-body-lg">
                      <Icon name="check" size={20} className="mt-0.5 shrink-0 text-primary" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <p className="mt-8 text-body-lg text-on-surface-variant">
            Your doctrine is compared with <Link href="/about#doctrine-title" className="font-semibold text-primary underline underline-offset-4">what JCCF believes</Link>.
          </p>
        </div>
      </section>

      <section aria-labelledby="how-title" className="section bg-surface-container-low">
        <div className="container-page grid gap-12 expanded:grid-cols-12 expanded:gap-16">
          <div className="expanded:col-span-8">
            <SectionHeader id="how-title" title="How to register" lead={g.timing} />
            {g.applicationWindow && (
              <p className="-mt-4 mb-10 max-w-prose rounded-xl bg-tertiary-container px-5 py-4 text-body-lg text-on-tertiary-container">
                <span className="font-semibold">This semester: </span>{g.applicationWindow}
              </p>
            )}
            <ol className="flex flex-col">
              {g.steps.map((s, i) => (
                <li key={s._key} className="relative grid gap-3 pb-14 pl-16 last:pb-0 expanded:grid-cols-[minmax(0,1fr)_10.5rem] expanded:gap-8 print:break-inside-avoid print:pb-6">
                  <span aria-hidden="true" className="absolute left-0 top-0 flex size-12 items-center justify-center rounded-full border-2 border-primary bg-surface font-display text-headline-sm tabular-nums text-primary">
                    {i + 1}
                  </span>
                  {i < g.steps.length - 1 && <span aria-hidden="true" className="absolute bottom-2 left-6 top-14 w-0.5 -translate-x-1/2 bg-outline-variant print:hidden" />}
                  <div className="expanded:order-2 print:hidden">
                    <Illustration name={s.illustration} className="h-16 w-24 expanded:h-auto expanded:w-full" />
                  </div>
                  <div className="min-w-0 pt-2">
                    <h3 className="text-title-lg font-semibold text-balance">{s.title}</h3>
                    <RichText value={s.body} className="mt-2" />
                    {!!s.documents?.length && (
                      <ul className="mt-4 flex flex-col gap-2 rounded-lg bg-surface-container-lowest p-4" aria-label="Documents for this step">
                        {s.documents.map((d) => (
                          <li key={d} className="flex gap-3 text-body-md">
                            <Icon name="article" size={20} className="shrink-0 text-primary" />
                            <span>{d}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <aside aria-labelledby="need-title" className="expanded:col-span-4">
            <div className="flex flex-col gap-5 rounded-2xl border border-outline-variant bg-surface-container-lowest p-6 expanded:sticky expanded:top-24 expanded:p-8 print:border-black">
              <h2 id="need-title" className="text-title-lg font-semibold">What you’ll need</h2>
              <ul className="flex flex-col gap-4">
                {docs.map((d) => (
                  <li key={d} className="flex gap-3 text-body-lg">
                    <span aria-hidden="true" className="mt-1 size-5 shrink-0 rounded-xs border-2 border-primary print:border-black" />
                    <span>{d}</span>
                  </li>
                ))}
              </ul>
              {g.whereToApply && (
                <div>
                  <h3 className="text-title-md font-semibold">Where to hand it in</h3>
                  <p className="mt-1 whitespace-pre-line text-body-lg text-on-surface-variant">{g.whereToApply}</p>
                </div>
              )}
              <PrintChecklist />
            </div>
          </aside>
        </div>
      </section>

      {(g.universityRegistration || g.renewal) && (
        <section className="section">
          <div className="container-page grid gap-12 expanded:grid-cols-2">
            {g.universityRegistration && (
              <div>
                <h2 id="uni-title" className="type-headline mb-4 text-headline-md">Registering with the University</h2>
                <RichText value={g.universityRegistration} />
              </div>
            )}
            {g.renewal && (
              <div>
                <h2 id="renew-title" className="type-headline mb-4 text-headline-md">Renewing your registration</h2>
                <RichText value={g.renewal} />
              </div>
            )}
          </div>
        </section>
      )}

      {g.faq.length > 0 && (
        <section aria-labelledby="faq-title" className={g.universityRegistration || g.renewal ? 'section bg-surface-container-low' : 'section'}>
          <div className="container-page max-w-[52rem]">
            <SectionHeader id="faq-title" title="Questions" />
            <Accordion items={g.faq.map((f) => ({ q: f.question, a: withAboutLink(f.answer) }))} />
          </div>
        </section>
      )}

      <section aria-labelledby="ask-title" className="section pt-0 print:hidden">
        <div className="container-page">
          <div className="flex flex-col items-start gap-4 border-t border-outline-variant pt-12 medium:flex-row medium:items-center medium:justify-between">
            <div>
              <h2 id="ask-title" className="type-headline text-headline-md">Questions about registering?</h2>
              <p className="mt-2 max-w-prose text-body-lg text-on-surface-variant">Write to the Secretariat and the executives will answer.</p>
            </div>
            <LinkButton href={CONTACT} size="lg" icon="mail">Contact the Secretariat</LinkButton>
          </div>
        </div>
      </section>
    </>
  );
}
