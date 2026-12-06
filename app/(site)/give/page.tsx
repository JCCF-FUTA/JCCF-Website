import type { Metadata } from 'next';
import { getGiveSettings } from '@/lib/data';
import { BankCard } from '@/components/give/BankCard';
import { Reveal } from '@/components/motion/Reveal';
import { Accordion } from '@/components/ui/Accordion';
import { PageHero } from '@/components/ui/PageHero';
import { SectionHeader } from '@/components/ui/SectionHeader';

export const revalidate = 300;

export const metadata: Metadata = {
  title: 'Give',
  description: 'Give to the JCCF FUTA Household by bank transfer to the official Joint Christian Campus Fellowship account.',
};

/** Give. Purpose: send a gift to the official account. Bank transfer only (Dec 2026). */
export default async function GivePage() {
  const give = await getGiveSettings();
  return (
    <>
      <PageHero crumb="Give" compact title="Give to the Household" intro="“Every man according as he purposeth in his heart, so let him give; not grudgingly, or of necessity: for God loveth a cheerful giver” (2 Corinthians 9:7)." />

      <section aria-label="Give" className="section">
        <div className="container-page grid gap-12 expanded:grid-cols-12 expanded:gap-16">
          <BankCard give={give} className="expanded:col-span-7" />

          <div className="expanded:col-span-5">
            <h2 id="where-title" className="text-title-lg font-semibold">Where your giving goes</h2>
            <Reveal as="dl" variant="stagger" aria-labelledby="where-title" className="mt-4 divide-y divide-outline-variant border-y border-outline-variant">
              {[
                { title: 'Household programmes', text: 'Combined services, the Prayer and Prophetic Week and Teaching Week: venues, sound, publicity and guest ministers.' },
                { title: 'Welfare', text: 'Care for Christians on campus, including the academic, social and spiritual needs of students (constitution, Article 2).' },
                { title: 'Outreach', text: 'Evangelism on campus and beyond, and support for the units that serve every programme.' },
              ].map((t) => (
                <div key={t.title} className="flex flex-col gap-1 py-5">
                  <dt className="text-title-md font-semibold">{t.title}</dt>
                  <dd className="text-body-lg text-on-surface-variant">{t.text}</dd>
                </div>
              ))}
            </Reveal>
          </div>
        </div>
      </section>

      <section aria-labelledby="faq-title" className="section bg-surface-container-low">
        <div className="container-page grid gap-10 expanded:grid-cols-12">
          <div className="expanded:col-span-4">
            <SectionHeader id="faq-title" title="Questions about giving" className="mb-0" />
          </div>
          <div className="expanded:col-span-8">
            <Accordion
              items={[
                { q: 'What should I write in the narration?', a: 'Your name and what the gift is for, for example “Offering”, “Partnership” or the name of a programme. It helps the Financial Secretary/Treasurer record your gift correctly.' },
                { q: 'Can I give towards a specific programme?', a: 'Yes. Write the programme’s name in the narration, for example “Prayer and Prophetic Week”.' },
                { q: 'Which account should I use?', a: 'Only the account on this page. If anyone asks you to pay into a different account in JCCF’s name, check with the Household through the contact page first.' },
                { q: 'What if I made a mistake?', a: 'Contact the Household through the contact page with the date, the amount and the name on your account. The Financial Secretary/Treasurer will help with refunds where appropriate.' },
              ]}
            />
          </div>
        </div>
      </section>
    </>
  );
}
