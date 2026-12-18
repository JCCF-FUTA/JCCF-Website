import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalPage, type LegalSection } from '@/components/legal/LegalPage';
import { SITE } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: 'What JCCF FUTA collects on jccffuta.org, including from “Sign in with Google”, why we collect it, who helps us process it, how long we keep it, and how to have it deleted.',
  alternates: { canonical: `${SITE.url}/privacy` },
};

/** Change this date whenever the policy changes. */
const UPDATED = '18 December 2026';
const EMAIL = 'futajccf@gmail.com';

const Mail = () => <a href={`mailto:${EMAIL}`}>{EMAIL}</a>;
const Out = ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;

/*
 * Every statement here was checked against the code (Dec 2026). If the code changes, change this page:
 *  - Google scopes: Supabase's defaults, "email profile" (app/backoffice/actions.ts sets no extra scopes).
 *  - Cookies: only Supabase's sign-in cookies, set under /backoffice (proxy.ts). No analytics.
 *  - Retention: deleted contacts purged after 30 days (lib/lists/delete.ts, daily cron); form rate-limit
 *    hashes after a day (migration 0011). Messages, prayer requests and subscribers aren't deleted automatically.
 */
const sections: LegalSection[] = [
  {
    id: 'who-we-are',
    title: 'Who we are',
    body: (
      <>
        <p>
          This website, www.jccffuta.org, is run by the Joint Christian Campus Fellowship (JCCF), Federal University of Technology, Akure (FUTA), Ondo State, Nigeria. JCCF is the Household of the Christian fellowships on the FUTA campus. In this policy, “we” and “us” mean JCCF FUTA.
        </p>
        <p>
          For anything about your information, email us at <Mail />. This page explains, in plain words, what we collect, why, who helps us look after it, how long we keep it, and what you can ask us to do.
        </p>
      </>
    ),
  },
  {
    id: 'google-account',
    title: 'Information from your Google account',
    body: (
      <>
        <h3>Who signs in with Google</h3>
        <p>
          Only the JCCF FUTA backoffice, the private area where the Household executives manage the website, uses “Sign in with Google”. Members of the public never sign in. You can read, watch, give and use every form on the site without an account.
        </p>
        <h3>What we receive</h3>
        <p>
          We ask Google for two permissions (scopes) only: <code>email</code> and <code>profile</code>, the basic sign-in scopes. With them, Google tells our sign-in provider your name, your email address, your profile picture and an account ID. We ask for nothing else.
        </p>
        <h3>How we use it</h3>
        <ul>
          <li>To check whether your email address is on our list of authorised JCCF executive accounts. If it isn’t, you are refused and see a page saying so.</li>
          <li>To show which account is signed in.</li>
          <li>To record which account made a change in the backoffice (for example, editing a contact list), so the executives can see who changed what.</li>
        </ul>
        <p>Your name and profile picture are received with the sign-in, but the website itself doesn’t use them.</p>
        <h3>What we don’t do</h3>
        <ul>
          <li>We don’t read your Gmail, Google Drive, Calendar, Contacts or any other Google data. We don’t have permission to.</li>
          <li>We don’t sell it, and we don’t use it for advertising.</li>
          <li>We don’t share it with anyone, except Supabase, the service that runs our sign-in.</li>
          <li>We don’t use it, or anything else from Google, to train AI or machine-learning models.</li>
        </ul>
        <h3>Storage and how long we keep it</h3>
        <p>
          Supabase Auth keeps your sign-in record (name, email address, profile picture and account ID) while the account is in use. Supabase also keeps a record when someone signs in but isn’t on the executives list. To have your sign-in record deleted, email <Mail />. You can also remove the site’s access to your Google account at any time at{' '}
          <Out href="https://myaccount.google.com/permissions">myaccount.google.com/permissions</Out>.
        </p>
        <p>
          JCCF FUTA’s use and transfer of information received from Google APIs adheres to the{' '}
          <Out href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</Out>, including the Limited Use requirements.
        </p>
      </>
    ),
  },
  {
    id: 'what-you-give-us',
    title: 'Information you give us',
    body: (
      <>
        <h3>Newsletter</h3>
        <p>
          When you sign up, we keep your email address, where on the site you signed up, and when. We send one email confirming you’re subscribed, then programme reminders, JCCF news and the occasional devotional. Every email has an unsubscribe link. Our emails record whether they were delivered and opened and which links were clicked, so we can see what reaches people.
        </p>
        <h3>Scholarships email</h3>
        <p>
          If you ask for new scholarships every Monday on the <Link href="/scholarships">Scholarships</Link> page, we keep your email address and that you asked for them, and send one email confirming it. You get the Monday email only, not the newsletter, unless you sign up for that too. Turn it off with the link in any email.
        </p>
        <p>
          To find opportunities, our server reads public scholarship pages and feeds the executives have chosen, once a day, as “JCCF-FUTA-ScholarshipBot”. It also checks sponsors’ own pages to see whether applications are open, as “JCCFFUTA-OpportunityWatch”. Both follow each site’s robots.txt and keep only a title, a link and a short note for the executives. Nothing is published until an executive checks it and writes a summary in our own words.
        </p>
        <h3>Contact form</h3>
        <p>
          You give us your name, your email address, a phone number (optional, unless you ask us to call or WhatsApp you), an organisation (optional), what your message is about, and the message. Messages are read in the backoffice by the JCCF executives. For most topics, the executives also get the message by email so they can reply quickly, and you get a short email confirming we received it.
        </p>
        <p>
          <strong>Counselling and reports</strong> are kept private: they are read only in the backoffice by authorised executives. The email alert about them contains your name only, never your message, email address or phone number.
        </p>
        <h3>Prayer requests</h3>
        <p>
          Your name and contact details are optional, and you choose whether we may contact you. Prayer requests are read only by the executives in the backoffice. They are never published and never sent by email: the executives get an alert saying only that a new request has arrived.
        </p>
        <h3>Testimonies</h3>
        <p>
          When you share a testimony, we keep your name (unless you ask to stay anonymous), the programme, your testimony, an email address or phone number, and your agreement for us to share it. The executives read it first; only approved testimonies appear on the <Link href="/testimonies">Testimonies</Link> page, with your name or as “A JCCF member”. Your email or phone is never shown: only the executives see it, to follow up. The email alert to the executives says only who it’s from and the programme.
        </p>
        <h3>Contact lists kept by the executives</h3>
        <p>
          The executives keep contact lists for JCCF’s work: fellowship presidents, general secretaries, Household executives, unit assistants, alumni, university officials and fathers of the land. For each person they may record name, title, email address, phone number, fellowship, role and session, a short note, and a birthday as day and month only, never the year. We use these lists to contact people about JCCF, and the backoffice shows upcoming birthdays so the executives can send greetings.
        </p>
        <p>
          When a list is imported from a spreadsheet, the executive must confirm that everyone in it knows JCCF FUTA will contact them. The current Household executives and unit assistants appear on the public <Link href="/leadership">Leadership</Link> page with their name, office or unit, fellowship and photo. Nothing else from the lists is ever published.
        </p>
        <h3>Spam protection</h3>
        <p>
          The public forms use Cloudflare Turnstile to check that a person, not a bot, is sending them. Turnstile looks at signals from your browser and device. To stop floods of messages, we also count submissions from each connection. We store only a scrambled code (a keyed hash) for this, never your IP address, and delete it after a day.
        </p>
      </>
    ),
  },
  {
    id: 'automatic',
    title: 'Information collected automatically',
    body: (
      <>
        <p>
          We don’t use any analytics or advertising tools, and nothing on the site tracks you from page to page.
        </p>
        <p>
          Our host, Vercel, keeps standard server logs (such as IP address, browser and the pages requested) for a short time, to run the site and protect it from abuse. Our own code doesn’t log what you type into forms.
        </p>
      </>
    ),
  },
  {
    id: 'cookies',
    title: 'Cookies',
    body: (
      <>
        <p>
          Visitors to the public site get no cookies from us. The only cookies we set are the sign-in cookies for the backoffice. Supabase sets them when an executive signs in, and they keep that session open. They are named <code>sb-…-auth-token</code>, sometimes split into parts ending <code>.0</code>, <code>.1</code>, plus a short-lived <code>sb-…-auth-token-code-verifier</code> used during sign-in. They are deleted when you sign out.
        </p>
        <p>
          If you close the “live now” banner, your browser remembers that until you close the tab, using session storage rather than a cookie. The Turnstile spam check runs in a frame from Cloudflare (challenges.cloudflare.com) and doesn’t set cookies on our site.
        </p>
      </>
    ),
  },
  {
    id: 'service-providers',
    title: 'Who processes data for us',
    body: (
      <>
        <p>We use these services to run the site. Each one only receives what it needs for its job:</p>
        <ul>
          <li><strong>Vercel</strong>: hosts the website.</li>
          <li><strong>Supabase</strong>: our database (form submissions, subscribers, contact lists) and the backoffice sign-in.</li>
          <li><strong>Sanity</strong>: stores the website’s content, such as programmes, sermons, blog posts and fellowship details.</li>
          <li><strong>Cloudinary</strong>: stores and serves images and sermon audio, including executives’ photos.</li>
          <li><strong>Brevo</strong>: sends our newsletters and reports whether they were delivered, opened or clicked.</li>
          <li><strong>Resend</strong>: sends the site’s own emails: alerts to the executives and confirmations to you.</li>
          <li><strong>Cloudflare</strong>: runs our domain’s DNS and the Turnstile spam check.</li>
          <li><strong>Google</strong>: “Sign in with Google” for the backoffice, and the fonts in our emails.</li>
          <li><strong>YouTube</strong>: our videos. Thumbnails come from YouTube’s image servers. The player loads (from youtube-nocookie.com) only when you press play.</li>
          <li><strong>Telegram</strong>: some sermon pages show a post from our Telegram channel using Telegram’s widget, which loads when you scroll near it.</li>
        </ul>
        <p>Some of these providers store data outside Nigeria. We choose established providers that protect it with encryption and access controls.</p>
      </>
    ),
  },
  {
    id: 'how-long',
    title: 'How long we keep data',
    body: (
      <ul>
        <li><strong>Newsletter subscribers:</strong> until you unsubscribe. After that we keep your address marked “unsubscribed”, so it is never emailed again by mistake. Ask us and we will erase it completely.</li>
        <li><strong>Testimonies:</strong> approved ones stay on the site until you ask us to take yours down. One moved to “Recently deleted” is removed for good after 30 days.</li>
        <li><strong>Contact messages and prayer requests:</strong> kept in the backoffice so the executives can follow up. We don’t delete them automatically yet. Ask us and we will delete yours.</li>
        <li><strong>Counselling messages:</strong> kept privately in the backoffice, readable only by authorised executives.</li>
        <li><strong>Contact lists:</strong> while the person is relevant to JCCF’s work. A deleted contact stays in “Recently deleted” for 30 days, in case it was a mistake, and is then removed permanently. Their name, email address and phone number are also removed from the backoffice’s change history.</li>
        <li><strong>Backoffice sign-in records:</strong> while the account is in use, or until you ask us to delete it.</li>
        <li><strong>Spam-protection counts:</strong> one day.</li>
      </ul>
    ),
  },
  {
    id: 'your-rights',
    title: 'Your rights',
    body: (
      <>
        <p>
          Under Nigeria’s Data Protection Act 2023, you can ask to see the information we hold about you, to correct it, to delete it, or to object to how we use it. Email <Mail /> and we will respond within 30 days.
        </p>
        <p>
          If you’re not happy with our answer, you can complain to the{' '}
          <Out href="https://ndpc.gov.ng">Nigeria Data Protection Commission</Out>.
        </p>
      </>
    ),
  },
  {
    id: 'security',
    title: 'Security',
    body: (
      <ul>
        <li>Only authorised JCCF executive accounts can open the backoffice, and the database checks this again for every request (row-level security). The public forms can only add a submission; they can’t read anyone else’s.</li>
        <li>The whole site uses HTTPS.</li>
        <li>We never see or store passwords: Google handles sign-in.</li>
        <li>The forms have spam checks and limits on how often they can be sent.</li>
      </ul>
    ),
  },
  {
    id: 'children',
    title: 'Children',
    body: <p>The site is for university students and staff. We don’t knowingly collect information from children under 13. If you think a child has sent us their details, email <Mail /> and we will delete them.</p>,
  },
  {
    id: 'changes',
    title: 'Changes to this policy',
    body: <p>When this policy changes, we update the date at the top of this page.</p>,
  },
];

const summary = [
  'Members of the public never need an account. Only JCCF executives sign in, with Google, to manage the site.',
  'From Google we get an executive’s name, email address and profile picture, only to check they’re allowed into the backoffice and to show who’s signed in. We never read Gmail, Drive or any other Google data, and never use it for ads or to train AI.',
  'What you send through the forms is read only by the JCCF executives. Prayer requests and counselling messages are never put in an email.',
  'No analytics, no advertising, and no cookies for public visitors. We never sell your information.',
  <>You can ask to see, correct or delete your information at any time: email <Mail />.</>,
];

/** Privacy Policy. Purpose: say plainly what we collect, why, and what people can ask (and what Google requires). */
export default function PrivacyPage() {
  return <LegalPage title="Privacy Policy" crumb="Privacy Policy" updated={UPDATED} summary={summary} sections={sections} />;
}
