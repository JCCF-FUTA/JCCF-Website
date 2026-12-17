import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalPage, type LegalSection } from '@/components/legal/LegalPage';
import { SITE } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Terms of Use',
  description: 'The short terms for using jccffuta.org, the website of the Joint Christian Campus Fellowship, FUTA.',
  alternates: { canonical: `${SITE.url}/terms` },
};

/** Change this date whenever the terms change. */
const UPDATED = '17 December 2026';
const EMAIL = 'futajccf@gmail.com';
const Mail = () => <a href={`mailto:${EMAIL}`}>{EMAIL}</a>;

const sections: LegalSection[] = [
  {
    id: 'who-runs-the-site',
    title: 'Who runs this site',
    body: (
      <p>
        www.jccffuta.org is run by the Joint Christian Campus Fellowship (JCCF), Federal University of Technology, Akure, Nigeria. By using the site, you agree to these terms. How we handle your information is explained in our <Link href="/privacy">Privacy Policy</Link>.
      </p>
    ),
  },
  {
    id: 'content',
    title: 'What the content is for',
    body: (
      <p>
        Everything on the site (programmes, sermons, blog posts, fellowship details) is shared for information and for fellowship. We work to keep it accurate, but dates, venues and details can change, so check with the Household or your fellowship when it matters. Sermons, photos and writing belong to JCCF FUTA or to the people who made them. You’re welcome to share links; please ask before reusing them elsewhere.
      </p>
    ),
  },
  {
    id: 'forms',
    title: 'Using the forms',
    body: (
      <>
        <p>Please use the contact, prayer and newsletter forms honestly and for their purpose. Don’t send spam, abuse, threats or anything unlawful, don’t pretend to be someone else, and don’t try to get around the spam checks or overload the site.</p>
        <p>We may delete abusive or misleading submissions, and block connections that misuse the forms.</p>
      </>
    ),
  },
  {
    id: 'giving',
    title: 'Giving',
    body: (
      <p>
        Gifts to JCCF FUTA are voluntary and made by bank transfer to the official account shown on the <Link href="/give">Give</Link> page. The site doesn’t take card payments. Only use the account on that page; if anyone asks you to pay into a different account in JCCF’s name, check with us first. If you made a mistake with a transfer, contact us and the Financial Secretary/Treasurer will help where appropriate.
      </p>
    ),
  },
  {
    id: 'opportunities',
    title: 'Scholarships and other opportunities',
    body: (
      <p>
        The <Link href="/scholarships">Scholarships</Link> page lists opportunities run by other organisations, not by JCCF FUTA. We check each one and link to the sponsor’s own site, but we can’t promise that a listing is complete, still open or right for you. Sponsors can change their rules, dates and amounts at any time, so always check the sponsor’s own page before you apply. Genuine scholarships never ask you to pay to apply.
      </p>
    ),
  },
  {
    id: 'other-sites',
    title: 'Links to other sites',
    body: <p>The site links to and embeds other services, such as YouTube and Telegram. Their own terms apply there, and we aren’t responsible for their content.</p>,
  },
  {
    id: 'changes',
    title: 'Changes and contact',
    body: <p>We may update these terms; the date at the top shows when. Questions? Email <Mail />.</p>,
  },
];

const summary = [
  'The site is run by JCCF, FUTA, for information and fellowship.',
  'Use the forms honestly; we may remove abusive submissions.',
  'Giving is voluntary, by bank transfer to the account on the Give page only.',
  'Scholarships and opportunities are run by other organisations: always check the sponsor’s own page before you apply.',
  'Sermons, photos and writing belong to JCCF FUTA or their authors: share links freely, ask before reusing.',
  <>Questions: email <Mail />.</>,
];

/** Terms of Use. Purpose: the few plain rules for using the site. */
export default function TermsPage() {
  return <LegalPage title="Terms of Use" crumb="Terms of Use" updated={UPDATED} summary={summary} sections={sections} />;
}
