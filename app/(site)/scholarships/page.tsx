import type { Metadata } from 'next';
import Link from 'next/link';
import { NewsletterForm } from '@/components/engage/NewsletterForm';
import { OpportunityCard } from '@/components/scholarships/OpportunityCard';
import { LinkButton } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PageHero } from '@/components/ui/PageHero';
import { lagosDayOf } from '@/lib/automations/dates';
import { applyFilters, LEVEL_OPTIONS, opensSoon, readFilters, SAFETY } from '@/lib/scholarships/browse';
import { TYPE_LABEL, TYPES } from '@/lib/scholarships/filter';
import { getPublicScholarships } from '@/lib/scholarships/public';
import { openingLabel } from '@/lib/scholarships/watchlist';

const TITLE = 'Scholarships & internships for FUTA students · JCCF FUTA';
const DESCRIPTION = 'Open scholarships, internships, fellowships and grants FUTA students can apply for, checked by the JCCF FUTA executives, with deadlines and links to each sponsor’s own site. New ones by email every Monday.';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: '/scholarships' },
  openGraph: { title: TITLE, description: DESCRIPTION, url: '/scholarships' },
};

const select = 'h-12 w-full rounded-lg border border-outline bg-surface px-3 text-body-lg text-on-surface outline-none focus:border-2 focus:border-primary';

/**
 * /scholarships: what's open now (approved by the executives, not closed), filtered from the URL; the
 * watchlist scholarships that usually open in the next two months; the starter list; and the Monday email.
 * Reads only the public views (lib/scholarships/public.ts).
 */
export default async function ScholarshipsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [sp, data] = await Promise.all([searchParams, getPublicScholarships()]);
  const today = lagosDayOf();
  const f = readFilters(sp);
  const open = data.opportunities.filter((o) => !o.deadline || o.deadline.slice(0, 10) >= today);
  const shown = applyFilters(open, f, today);
  const filtered = !!(f.type || f.level || f.field || f.closing);
  const soon = opensSoon(data.watchlist, today);

  return (
    <>
      <PageHero
        crumb="Scholarships"
        compact
        title="Scholarships and internships"
        intro="Open scholarships, internships, fellowships and grants that FUTA students can apply for. The JCCF executives check each one and link you to the sponsor’s own site."
      />
      <section className="section">
        <div className="container-page grid gap-10 expanded:grid-cols-12">
          <div className="flex min-w-0 flex-col gap-8 expanded:col-span-8">
            <p className="flex items-start gap-3 rounded-2xl bg-surface-container-low p-4 text-body-lg" data-reveal="up">
              <Icon name="shield" size={24} className="mt-0.5 text-primary" />
              <span><strong>Stay safe.</strong> {SAFETY}</span>
            </p>

            <form method="get" action="/scholarships" aria-label="Filter opportunities" className="flex flex-col gap-4" data-reveal="up">
              <div className="grid gap-3 medium:grid-cols-3">
                <label className="flex flex-col gap-1.5">
                  <span className="text-label-lg font-semibold">Type</span>
                  <select name="type" defaultValue={f.type} className={select}>
                    <option value="">All types</option>
                    {TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}s</option>)}
                  </select>
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-label-lg font-semibold">Your level</span>
                  <select name="level" defaultValue={f.level} className={select}>
                    <option value="">Any level</option>
                    {LEVEL_OPTIONS.map((l) => <option key={l} value={l}>{l}</option>)}
                  </select>
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-label-lg font-semibold">Field</span>
                  <select name="field" defaultValue={f.field} className={select}>
                    <option value="">All fields</option>
                    <option value="stem">STEM</option>
                    <option value="all">Open to all programmes</option>
                  </select>
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                <label className="flex min-h-12 items-center gap-3 text-body-lg">
                  <input type="checkbox" name="closing" value="30" defaultChecked={f.closing} className="size-5 accent-primary" />
                  Closing in the next 30 days
                </label>
                <button type="submit" className="state-layer inline-flex h-12 items-center gap-2 rounded-full bg-primary px-6 text-label-lg font-semibold text-on-primary">
                  <Icon name="filter_list" size={20} /> Show
                </button>
                {filtered && <Link href="/scholarships" className="inline-flex h-12 items-center text-label-lg font-semibold text-primary underline">Clear filters</Link>}
              </div>
            </form>

            <div className="flex flex-col gap-4">
              <h2 className="text-title-lg font-semibold" aria-live="polite">
                {shown.length ? `${shown.length} open now` : filtered && open.length ? 'Nothing matches those filters' : 'Open now'}
              </h2>
              {!open.length ? (
                <div className="flex flex-col items-start gap-4 rounded-2xl border border-dashed border-outline-variant p-6 medium:p-8">
                  <p className="text-title-md font-semibold">No open opportunities right now.</p>
                  <p className="text-body-lg text-on-surface-variant">Check back soon, or get them by email every Monday.</p>
                  <LinkButton href="#subscribe" variant="tonal" icon="mail">Get them every Monday</LinkButton>
                </div>
              ) : !shown.length ? (
                <p className="text-body-lg text-on-surface-variant">{open.length} {open.length === 1 ? 'is' : 'are'} open, but not for those choices. <Link href="/scholarships" className="font-semibold text-primary underline">See all of them</Link>.</p>
              ) : (
                <ul className="flex flex-col gap-4">
                  {shown.map((o) => <li key={o.id} data-reveal="up"><OpportunityCard o={o} today={today} /></li>)}
                </ul>
              )}
            </div>

            {soon.length > 0 && (
              <section aria-labelledby="soon-title" className="flex flex-col gap-4 border-t border-outline-variant pt-8">
                <div className="flex flex-col gap-1">
                  <h2 id="soon-title" className="text-title-lg font-semibold">Usually opens soon</h2>
                  <p className="text-body-lg text-on-surface-variant">Not open yet. These come back around this time every year, so get your papers ready and keep an eye on the official site.</p>
                </div>
                <ul className="flex flex-col divide-y divide-outline-variant">
                  {soon.map((w) => (
                    <li key={w.id} className="flex flex-col gap-1 py-4">
                      <p className="text-title-md font-semibold">{w.name}</p>
                      <p className="text-body-md"><span className="font-semibold">Usually opens in {openingLabel(w.usual_opening)}.</span> Not open yet.</p>
                      <p className="text-body-md text-on-surface-variant">{[w.levels.length ? (w.levels.includes('Any') ? 'Any level' : w.levels.join(', ')) : null, w.fields, w.min_cgpa && w.min_cgpa !== 'Any' ? `CGPA ${w.min_cgpa}` : null, w.amount].filter(Boolean).join(' · ')}</p>
                      {w.other_requirements && <p className="text-body-md text-on-surface-variant">{w.other_requirements}</p>}
                      {w.official_url && <a href={w.official_url} target="_blank" rel="noopener nofollow noreferrer" className="inline-flex min-h-12 items-center gap-1 self-start font-semibold text-primary underline">Official site <Icon name="north_east" size={16} /></a>}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          <aside className="flex flex-col gap-6 expanded:col-span-4">
            {data.starterPdf && (
              <div className="flex flex-col gap-3 rounded-2xl bg-surface-container-low p-6" data-reveal="up">
                <h2 className="text-title-lg font-semibold">Starter list</h2>
                <p className="text-body-lg">Twenty national scholarships for undergraduates: who can apply, when they usually open and what they pay.</p>
                <p className="text-body-md text-on-surface-variant">Compiled by Dr B. M. Macaulay. Shared with thanks.</p>
                <div><LinkButton href={data.starterPdf} external variant="outlined" icon="download">Download the list (PDF)</LinkButton></div>
              </div>
            )}
            <div id="subscribe" className="flex scroll-mt-28 flex-col gap-4 rounded-2xl bg-primary-container p-6 text-on-primary-container expanded:sticky expanded:top-24" data-reveal="up">
              <h2 className="text-title-lg font-semibold">Get new scholarships every Monday</h2>
              <p className="text-body-lg">One email on Monday morning with what’s new and what closes soon. Nothing new, no email. Unsubscribe any time.</p>
              <NewsletterForm source="scholarships" endpoint="/api/scholarships/subscribe" submitLabel="Sign me up" success="Done. You’ll get an email on Monday mornings when there’s something new." stacked />
            </div>
          </aside>
        </div>
      </section>
    </>
  );
}
