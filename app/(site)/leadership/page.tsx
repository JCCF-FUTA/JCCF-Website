import type { Metadata } from 'next';
import { getGenerations, getLeaders } from '@/lib/data';
import { ordinal } from '@/lib/leadership/offices';
import { ExecutiveCard } from '@/components/leadership/ExecutiveCard';
import { LeadershipArchive, type ArchiveGeneration } from '@/components/leadership/LeadershipArchive';
import { PageHero } from '@/components/ui/PageHero';
import { SectionHeader } from '@/components/ui/SectionHeader';

export const revalidate = 300;

export const metadata: Metadata = {
  title: 'Leadership',
  description: 'The current Household Executive of JCCF FUTA, every past generation of executives, and the staff advisers and patrons.',
};

/**
 * Purpose: see who leads the Household now, and find who served in any past generation.
 * Only names, offices, fellowships and photos are shown; no generation document holds contact details.
 */
export default async function LeadershipPage() {
  const [{ current, all }, leaders] = await Promise.all([getGenerations(), getLeaders()]);
  const advisers = leaders.filter((l) => l.group === 'adviser');
  // The browser gets names, offices and fellowships only: photos and bios stay on the server-rendered cards.
  const archive: ArchiveGeneration[] = all.map((g) => ({
    number: g.number, name: g.name, session: g.session, theme: g.theme, isCurrent: g.isCurrent,
    members: g.members.map((m) => ({ office: m.office, fullName: m.fullName, fellowship: m.fellowship })),
  }));

  return (
    <>
      <PageHero
        crumb="Leadership"
        title="Leadership"
        intro="The Household Executive is chosen prayerfully each session from final-year students of FUTA, nominated by their fellowships and approved by the Committee of Presidents."
      />

      <section id="current" aria-labelledby="current-title" className="section scroll-mt-24">
        <div className="container-page">
          {current ? (
            <>
              <SectionHeader
                id="current-title"
                eyebrow={[`${ordinal(current.number)} generation`, current.session].filter(Boolean).join(' · ')}
                title={current.name || 'Household Executive'}
                lead={current.theme ? <>Theme: <span className="font-semibold text-on-surface">{current.theme}</span></> : undefined}
              />
              {current.members.length ? (
                <ul data-reveal-stagger className="grid grid-cols-2 gap-x-4 gap-y-10 medium:grid-cols-3 expanded:grid-cols-4 expanded:gap-x-6">
                  {current.members.map((m) => <li key={`${m.office}-${m.fullName}`}><ExecutiveCard m={m} /></li>)}
                </ul>
              ) : (
                <p className="max-w-prose rounded-xl border border-dashed border-outline-variant p-6 text-body-lg text-on-surface-variant">
                  The officers of the {ordinal(current.number)} generation will be listed here once their names are added.
                </p>
              )}
            </>
          ) : (
            <>
              <SectionHeader id="current-title" title="Household Executive" />
              <p className="max-w-prose rounded-xl border border-dashed border-outline-variant p-6 text-body-lg text-on-surface-variant">
                The current Household Executive will be listed here with their offices, fellowships and photos once the names are confirmed.
              </p>
            </>
          )}
        </div>
      </section>

      <section aria-labelledby="past-title" className="section bg-surface-container-low">
        <div className="container-page">
          <SectionHeader
            id="past-title"
            title="Past generations"
            lead={current
              ? `The Household has had ${current.number} generations of executives since 1996/97. Open one to see who served, or search by name.`
              : 'Every Household Executive since 1996/97. Open one to see who served, or search by name.'}
          />
          <LeadershipArchive generations={archive} />
        </div>
      </section>

      {advisers.length > 0 && (
        <section aria-labelledby="advisers-title" className="section">
          <div className="container-page">
            <SectionHeader id="advisers-title" title="Staff advisers and patrons" lead="Born-again members of staff who guide the Household and stand with it before the University." />
            <ul data-reveal-stagger className="grid gap-4 medium:grid-cols-2 expanded:grid-cols-3">
              {advisers.map((a) => (
                <li key={a.name} className="flex items-center gap-4 rounded-xl border border-outline-variant bg-surface-container-lowest p-5">
                  <span className="inline-flex size-14 shrink-0 items-center justify-center rounded-full bg-primary-container font-display text-title-lg text-on-primary-container" aria-hidden="true">
                    {a.name.replace(/^(Prof\.|Dr\.?|\(Mrs\)|Venerable|Ven\.|Rev\.|\s)+/gi, '').slice(0, 1)}
                  </span>
                  <div>
                    <p className="text-title-md font-semibold">{a.name}</p>
                    <p className="text-label-md font-semibold uppercase text-primary">{a.office}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </>
  );
}
