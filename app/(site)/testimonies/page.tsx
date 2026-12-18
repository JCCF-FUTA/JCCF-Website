import type { Metadata } from 'next';
import Link from 'next/link';
import { TestimonyForm } from '@/components/forms/TestimonyForm';
import { PageHero } from '@/components/ui/PageHero';
import { cn } from '@/lib/cn';
import { getPastProgrammes } from '@/lib/data';
import { getApprovedTestimonies } from '@/lib/testimonies-public';

export const metadata: Metadata = {
  title: 'Testimonies',
  description: 'What God has done in the lives of FUTA students at JCCF programmes and beyond. Read testimonies, and share yours.',
  alternates: { canonical: '/testimonies' },
};

const day = (iso: string | null) => (iso ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Lagos' }).format(new Date(iso)) : '');

/**
 * /testimonies: approved testimonies, newest first, with a programme filter (?programme=slug), and the
 * "Share your testimony" form (#share; a past programme's page links here with its programme chosen).
 */
export default async function TestimoniesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const want = typeof sp.programme === 'string' ? sp.programme : '';
  const [{ items }, past] = await Promise.all([getApprovedTestimonies(), getPastProgrammes(Date.now()).catch(() => [])]);
  const programmes = past.map((p) => ({ slug: p.slug, title: p.title })).reverse();
  const withTestimonies = programmes.filter((p) => items.some((t) => t.programme_id === p.slug));
  const shown = want ? items.filter((t) => t.programme_id === want) : items;
  const chip = (active: boolean) => cn('inline-flex min-h-12 items-center rounded-full border px-4 text-label-lg font-semibold', active ? 'border-primary bg-primary-container text-on-primary-container' : 'border-outline-variant hover:bg-surface-container');

  return (
    <>
      <PageHero crumb="Testimonies" compact title="Testimonies" intro="“And they overcame him by the blood of the Lamb, and by the word of their testimony” (Revelation 12:11). Read what God has done, and tell us your story." />
      <section className="section">
        <div className="container-page grid gap-12 expanded:grid-cols-12">
          <div className="flex min-w-0 flex-col gap-6 expanded:col-span-7">
            {withTestimonies.length > 0 && (
              <nav aria-label="Filter by programme" className="flex flex-wrap gap-2">
                <Link href="/testimonies" className={chip(!want)} aria-current={!want ? 'page' : undefined}>All</Link>
                {withTestimonies.map((p) => <Link key={p.slug} href={`/testimonies?programme=${encodeURIComponent(p.slug)}`} className={chip(want === p.slug)} aria-current={want === p.slug ? 'page' : undefined}>{p.title}</Link>)}
              </nav>
            )}
            {!shown.length ? (
              <div className="flex flex-col items-start gap-3 rounded-2xl border border-dashed border-outline-variant p-6 medium:p-8">
                <p className="text-title-md font-semibold">{want ? 'No testimonies from this programme yet.' : 'No testimonies yet.'}</p>
                <p className="text-body-lg text-on-surface-variant">Be the first: share what God did for you.</p>
              </div>
            ) : (
              <ul className="flex flex-col gap-4">
                {shown.map((t) => (
                  <li key={t.id} data-reveal="up">
                    <figure className="flex flex-col gap-4 rounded-2xl border border-outline-variant bg-surface p-6">
                      <blockquote className="flex flex-col gap-3 text-body-lg">
                        {t.body.split(/\n\s*\n/).map((para, i) => <p key={i}>{para}</p>)}
                      </blockquote>
                      <figcaption className="text-body-md text-on-surface-variant">
                        <span className="font-semibold text-on-surface">{t.display_name}</span>
                        {(t.programme_title || t.programme_other) && <> · {t.programme_id ? <Link href={`/programmes/${t.programme_id}`} className="text-primary underline">{t.programme_title}</Link> : t.programme_other}</>}
                        {t.approved_at && <> · {day(t.approved_at)}</>}
                      </figcaption>
                    </figure>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <aside id="share" className="scroll-mt-28 expanded:col-span-5">
            <div className="flex flex-col gap-4 rounded-2xl bg-surface-container-low p-6 expanded:sticky expanded:top-24">
              <h2 className="text-title-lg font-semibold">Share your testimony</h2>
              <p className="text-body-lg text-on-surface-variant">Big or small, it can encourage someone else. We read every one before it goes up.</p>
              <TestimonyForm programmes={programmes} programme={want} />
            </div>
          </aside>
        </div>
      </section>
    </>
  );
}
