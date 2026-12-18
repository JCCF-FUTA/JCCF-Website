/** Site-wide constants and integration switches. */

export const SITE = {
  name: 'JCCF FUTA',
  fullName: 'Joint Christian Campus Fellowship',
  /** One consistent title everywhere (PRD: SEO) */
  title: 'JCCF FUTA — Joint Christian Campus Fellowship',
  institution: 'Federal University of Technology, Akure',
  motto: 'Till we all come in the unity of the faith',
  mottoRef: 'Ephesians 4:13',
  founded: '1996/97',
  description:
    'Since the 1996/97 session, the Joint Christian Campus Fellowship (JCCF), FUTA has brought the Protestant fellowships and Christian groups at the Federal University of Technology, Akure together as one Household. Find a fellowship, see what’s coming up and watch sermons.',
  /** Canonical address: always www (the bare domain redirects there), even if NEXT_PUBLIC_SITE_URL omits it. */
  url: (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.jccffuta.org').replace(/\/$/, '').replace(/^https?:\/\/jccffuta\.org$/i, 'https://www.jccffuta.org'),
  youtubeChannelId: process.env.YOUTUBE_CHANNEL_ID || 'UCKBys_fv2AYhOVQ81RP0qug',
  youtubeHandle: '@jccf_futa',
  timeZone: 'Africa/Lagos',
} as const;

/**
 * Sample content (unconfirmed placeholders in lib/content/seed.ts) is shown only in development,
 * clearly marked "Sample". Production builds hide it, so nothing invented ever ships (ANTI-SLOP.md).
 * Set NEXT_PUBLIC_SHOW_SAMPLE_CONTENT=true on a preview deployment to review layouts with it.
 */
export const SHOW_SAMPLES =
  process.env.NODE_ENV !== 'production' || process.env.NEXT_PUBLIC_SHOW_SAMPLE_CONTENT === 'true';

// Which services are switched on lives in lib/integrations.ts (server only: it reads secret env names).

export type NavItem = { href: string; label: string };

/** Header shows these; the menu shows everything. */
export const MAIN_NAV: NavItem[] = [
  { href: '/about', label: 'About' },
  { href: '/fellowships', label: 'Fellowships' },
  { href: '/programmes', label: 'Programmes' },
  { href: '/media', label: 'Media' },
  { href: '/scholarships', label: 'Scholarships' },
];

export const MENU_NAV: NavItem[] = [
  { href: '/', label: 'Home' },
  { href: '/about', label: 'About' },
  { href: '/leadership', label: 'Leadership' },
  { href: '/fellowships', label: 'Fellowships' },
  { href: '/join-jccf', label: 'Join JCCF' },
  { href: '/programmes', label: 'Programmes' },
  { href: '/media', label: 'Media' },
  { href: '/blog', label: 'Blog' },
  { href: '/programmes/past', label: 'Past Programmes' },
  { href: '/scholarships', label: 'Scholarships' },
  { href: '/testimonies', label: 'Testimonies' },
  { href: '/prayer', label: 'Prayer request' },
  { href: '/give', label: 'Give' },
  { href: '/contact', label: 'Contact' },
];

export const FOOTER_NAV: { title: string; links: NavItem[] }[] = [
  {
    title: 'Explore',
    links: [
      { href: '/about', label: 'About JCCF' },
      { href: '/leadership', label: 'Leadership' },
      { href: '/fellowships', label: 'Fellowships' },
      { href: '/join-jccf', label: 'Join JCCF' },
      { href: '/programmes', label: 'Programmes' },
      { href: '/scholarships', label: 'Scholarships' },
    ],
  },
  {
    title: 'Watch & read',
    links: [
      { href: '/media', label: 'Sermons & live' },
      { href: '/blog', label: 'Blog' },
      { href: '/programmes/past', label: 'Past Programmes' },
      { href: '/testimonies', label: 'Testimonies' },
    ],
  },
  {
    title: 'Get involved',
    links: [
      { href: '/give', label: 'Give' },
      { href: '/prayer', label: 'Prayer request' },
      { href: '/contact?topic=collaborations', label: 'Partner with us' },
      { href: '/contact', label: 'Contact' },
    ],
  },
];

/** Footer "Programmes" column: each links to the newest programme of that kind (falls back to /programmes). */
export const FOOTER_PROGRAMMES: { label: string; kind: string }[] = [
  { label: 'Prayer and Prophetic Week', kind: 'Prayer and Prophetic Week' },
  { label: 'Teaching Week', kind: 'Teaching Week' },
  { label: 'FUTA Prays', kind: 'FUTA Prays' },
];
