import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PastProgrammes, PastProgrammesFallback } from '@/components/programmes/PastProgrammes';
import { PageHero } from '@/components/ui/PageHero';
import { getPastProgrammes } from '@/lib/data';
import { showsOnPast } from '@/lib/programmes/series';
import { SITE } from '@/lib/site';

export const revalidate = 300;
export const metadata: Metadata = {
  title: 'Past programmes',
  description: 'Teaching Week, Prayer and Prophetic Week, Workers’ Retreat, Freshers’ Summit and more: recaps, recordings, sermons and photos from JCCF FUTA Household programmes.',
  alternates: { canonical: `${SITE.url}/programmes/past` },
};

export default async function PastProgrammesPage() {
  const programmes = (await getPastProgrammes()).filter(showsOnPast);
  return (
    <>
      <PageHero crumb="Past programmes" compact title="Past programmes" intro="Catch up on what you missed: recaps, recordings, sermons and photos, newest first." />
      <section className="section">
        <div className="container-page">
          {/* The series filter reads the URL, so it loads in the browser; the server sends every year without it. */}
          <Suspense fallback={<PastProgrammesFallback programmes={programmes} />}>
            <PastProgrammes programmes={programmes} />
          </Suspense>
        </div>
      </section>
    </>
  );
}
