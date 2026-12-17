import type { Metadata } from 'next';
import { PrayerForm } from '@/components/forms/PrayerForm';
import { Icon } from '@/components/ui/Icon';
import { PageHero } from '@/components/ui/PageHero';

export const metadata: Metadata = {
  title: 'Prayer request',
  description: 'Send JCCF FUTA a private prayer request. It’s never published or put in an email.',
};

export default function PrayerPage() {
  return (
    <>
      <PageHero crumb="Prayer request" compact title="Send a prayer request" intro="“The effectual fervent prayer of a righteous man availeth much” (James 5:16)." />
      <section className="section">
        <div className="container-page grid gap-10 expanded:grid-cols-12">
          <aside className="expanded:col-span-4">
            <div className="flex flex-col gap-4 rounded-2xl bg-primary-container p-6 text-on-primary-container expanded:sticky expanded:top-24" data-reveal="up">
              <h2 className="flex items-center gap-2 text-title-lg font-semibold"><Icon name="lock" size={24} /> Kept private</h2>
              <p className="text-body-lg">Only a few people can open it, in our private backoffice: the JCCF FUTA Household and PRO accounts, and the website’s developer. It’s never published or put in an email.</p>
              <p className="text-body-lg">You don’t have to give your name or contact. Leave them blank to stay anonymous.</p>
            </div>
          </aside>
          <div className="expanded:col-span-8" data-reveal="up">
            <PrayerForm />
          </div>
        </div>
      </section>
    </>
  );
}
