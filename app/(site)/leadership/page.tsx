import type { Metadata } from 'next';
import { getLeaders } from '@/lib/data';
import { initials } from '@/lib/leadership/offices';
import { getCurrentLeadership } from '@/lib/lists/public';
import { ordinal } from '@/lib/lists/sessions';
import { ExecutiveCard } from '@/components/leadership/ExecutiveCard';
import { PageHero } from '@/components/ui/PageHero';
import { SectionHeader } from '@/components/ui/SectionHeader';

export const revalidate = 300;

export const metadata: Metadata = {
  title: 'Leadership',
  description: 'Meet the people leading JCCF FUTA this session: the Household Executive, the unit assistants, and our staff advisers and patrons.',
};

/**
 * Purpose: see who leads the Household now. Only the current generation is public (from the contact lists'
 * public read, lib/lists/public.ts): names, offices or units, fellowships and Household photos. Past
 * generations stay in the admin.
 */
export default async function LeadershipPage() {
  const [{ session, executives, assistants }, leaders] = await Promise.all([getCurrentLeadership(), getLeaders()]);
  const advisers = leaders.filter((l) => l.group === 'adviser');
  // "The 29th generation (2026/2027 session)": the number comes from the sessions table, never from the years.
  const eyebrow = session ? `The ${ordinal(session.generation_number)} generation${session.label ? ` (${session.label} session)` : ''}` : undefined;

  return (
    <>
      <PageHero
        crumb="Leadership"
        title="Leadership"
        intro="Each session, we prayerfully choose the Household Executive from final-year students. Their fellowships put them forward and the Committee of Presidents approves them."
      />

      <section id="current" aria-labelledby="current-title" className="section scroll-mt-24">
        <div className="container-page">
          <SectionHeader
            id="current-title"
            eyebrow={eyebrow}
            title={session?.generation_name || 'Household Executive'}
            lead={session?.theme ? <>Theme: <span className="font-semibold text-on-surface">{session.theme}</span></> : undefined}
          />
          {executives.length ? (
            <ul data-reveal-stagger className="grid grid-cols-2 gap-x-4 gap-y-10 medium:grid-cols-3 expanded:grid-cols-4 expanded:gap-x-6">
              {executives.map((m) => <li key={`${m.office}-${m.fullName}`}><ExecutiveCard m={m} /></li>)}
            </ul>
          ) : (
            <p className="max-w-prose rounded-xl border border-dashed border-outline-variant p-6 text-body-lg text-on-surface-variant">
              {session
                ? `We’ll list the officers of the ${ordinal(session.generation_number)} generation here as soon as their names are in.`
                : 'We’ll list this session’s Household Executive here, with their offices, fellowships and photos, as soon as the names are confirmed.'}
            </p>
          )}
        </div>
      </section>

      {assistants.length > 0 && (
        <section aria-labelledby="assistants-title" className="section bg-surface-container-low">
          <div className="container-page">
            <SectionHeader id="assistants-title" title="Unit Assistants" lead="Each Household unit has an assistant coordinator, appointed by the Household Executive." />
            <ul data-reveal-stagger className="grid gap-x-6 gap-y-px overflow-hidden rounded-xl border border-outline-variant bg-outline-variant medium:grid-cols-2">
              {assistants.map((a) => (
                <li key={`${a.unit}-${a.full_name}`} className="flex flex-col gap-0.5 bg-surface-container-lowest p-5">
                  <p className="text-label-md font-semibold uppercase text-primary">{a.unit}</p>
                  <p className="text-title-md font-semibold">{a.full_name}</p>
                  {a.fellowship && <p className="text-body-md text-on-surface-variant">{a.fellowship}</p>}
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {advisers.length > 0 && (
        <section aria-labelledby="advisers-title" className="section">
          <div className="container-page">
            <SectionHeader id="advisers-title" title="Staff advisers and patrons" lead="Born-again members of staff who guide us and stand with us before the University." />
            <ul data-reveal-stagger className="grid gap-4 medium:grid-cols-2 expanded:grid-cols-3">
              {advisers.map((a) => (
                <li key={a.name} className="flex items-center gap-4 rounded-xl border border-outline-variant bg-surface-container-lowest p-5">
                  <span className="inline-flex size-14 shrink-0 items-center justify-center rounded-full bg-primary-container font-display text-title-lg text-on-primary-container" aria-hidden="true">
                    {initials(a.name)}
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
