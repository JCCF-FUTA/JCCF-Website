import type { PortableTextBlock } from 'next-sanity';

/** An image ready for next/image. `url` is already sized/format-negotiated by its CDN. */
export type Img = {
  url: string;
  alt: string;
  width?: number;
  height?: number;
  /** Base64 low-quality placeholder (Sanity LQIP) */
  lqip?: string;
};

export type Day = 'Sunday' | 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday';
export const DAYS: Day[] = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** One regular meeting, e.g. { day: 'Tuesday', time: '6:00 PM', label: 'Bible Study' } */
export type Meeting = { day: Day; time?: string; label?: string };

export type Fellowship = {
  /** Sanity document id (the contact lists store it); absent for the built-in sheet. */
  id?: string;
  slug: string;
  name: string;
  shortName?: string;
  type: 'fellowship' | 'group';
  description?: string;
  /** Optional longer story, shown under "Brief history". Blank lines separate paragraphs. */
  history?: string;
  /** Every regular meeting, in week order. Source of truth for the schedule. */
  meetings: Meeting[];
  /** Derived from `meetings` (unique days, week order) for the day finder */
  meetingDays: Day[];
  venue?: string;
  mapUrl?: string;
  presidentName?: string;
  /** One or more numbers, separated by " / " */
  phone?: string;
  email?: string;
  website?: string;
  whatsapp?: string;
  instagram?: string;
  facebook?: string;
  youtube?: string;
  tiktok?: string;
  x?: string;
  telegram?: string;
  logo?: Img;
  /** Main photo: cards and the profile hero */
  image?: Img;
  /** Every photo, main one first (Studio, or `npm run photos` from "Fellowship info/Fellowship images") */
  photos?: Img[];
  status: 'active' | 'inactive';
  /** Seed data whose schedule has not been confirmed by the fellowship yet */
  placeholder?: boolean;
};

export type Minister = { name: string; role?: string; photo?: Img };

export type Programme = {
  slug: string;
  title: string;
  /** e.g. "Combined Sunday Service", "Week of Prayers" */
  kind: string;
  theme?: string;
  start: string; // ISO with offset, Africa/Lagos
  end?: string;
  /** Date known, time not announced: show dates only (start 00:00, end 23:59 of the last day) */
  allDay?: boolean;
  venue?: string;
  mapUrl?: string;
  summary?: string;
  body?: PortableTextBlock[];
  flyer?: Img;
  ministers?: Minister[];
  featured?: boolean;
  /** YouTube video ids shown as "related sermons" after the event */
  relatedVideoIds?: string[];
  placeholder?: boolean;
  /** Which recurring programme this is an edition of (Past Programmes filter, "Other editions") */
  series?: ProgrammeSeries;
  /** After it ends: what happened */
  recap?: PortableTextBlock[];
  /** After it ends: photos (lightbox). Only the programme page loads them; lists get firstPhoto and photoCount. */
  photos?: Img[];
  firstPhoto?: Img;
  photoCount?: number;
  /** Telegram posts with more photos */
  telegramAlbumLinks?: string[];
  /** YouTube link to the full recording */
  recordingUrl?: string;
  /** Sermons preached at it (their own pages, with audio) */
  relatedSermons?: Sermon[];
  /** Several places (e.g. the prayer walk): one "Get directions" button each in the reminder on the day */
  meetingPoints?: string[];
  /** Shown in the reminder on the day, only when set */
  livestreamUrl?: string;
  /** The programme's type (Settings → Programme types) and session, e.g. "2026/2027" */
  type?: import('./programmes/programme-types').ProgrammeTypeDef | null;
  session?: string | null;
  /** Sermon slots, from the type: one per minister or per sermon day */
  slots?: import('./programmes/programme-types').Slot[];
  /** Reminder emails (lib/programmes/reminders.ts): on unless switched off; lists default to the four committees */
  remindersEnabled?: boolean;
  reminderLists?: string[];
  reminderNote?: string;
};

export type ProgrammeSeries = 'teaching-week' | 'ppw' | 'workers-retreat' | 'freshers-summit' | 'handover-service' | 'other';

export type LeaderGroup = 'executive' | 'unit' | 'adviser';

export type Leader = {
  _id?: string;
  name: string;
  office: string;
  group: LeaderGroup;
  department?: string;
  level?: string;
  photo?: Img;
  quote?: string;
  order: number;
  placeholder?: boolean;
};

/** One officer of a Household Executive generation. Public: names, offices, fellowships, photos only. */
export type ExecutiveMember = {
  office: string;
  fullName: string;
  fellowship?: string;
  photo?: Img;
  shortBio?: string;
  placeholder?: boolean;
};

export type PostCategory ='news' | 'devotional' | 'article' | 'testimony';

export type Post = {
  slug: string;
  title: string;
  category: PostCategory;
  date: string;
  excerpt: string;
  author?: string;
  /** e.g. "PRO, JCCF FUTA" */
  authorRole?: string;
  image?: Img;
  body?: PortableTextBlock[];
  featured?: boolean;
  placeholder?: boolean;
};

export type Video = {
  id: string;
  title: string;
  published: string;
  thumbnail: string;
  description?: string;
  series?: string;
  /** e.g. "1:24:05" — only available with the Data API */
  duration?: string;
  /** Length in seconds (Data API only). */
  seconds?: number;
  /** A YouTube Short: never listed as a sermon. */
  short?: boolean;
  /** Set when a Sanity sermon has this video: its page adds audio and notes */
  sermonSlug?: string;
};

export type Playlist = { id: string; title: string; count?: number };

export type GalleryAlbum = {
  slug: string;
  title: string;
  date: string;
  cover?: Img;
  images: Img[];
  /** Telegram post as "channel/123" */
  telegramPost?: string;
};

/** A sermon with notes and/or audio (Sanity). The video itself stays on YouTube. */
export type Sermon = {
  slug: string;
  title: string;
  /** The date shown and sorted by: date preached, else the programme's date, else the date added. */
  date: string;
  /** When it was added (uploaded). */
  uploaded?: string;
  datePreached?: string;
  preacher?: string;
  series?: string;
  programme?: { slug: string; title: string; session?: string | null; start?: string; typeName?: string | null; typeSlug?: string | null; kind?: string | null };
  ministerTitle?: string;
  /** Prayer & Prophetic Week, Teaching Week: which day */
  dayNumber?: number | null;
  slotKey?: string | null;
  /** "Listen on Telegram": opens this link (t.me/…) */
  telegramUrl?: string;
  scripture?: string;
  summary?: string;
  youtubeId?: string;
  /** Any https MP3 link: Cloudinary today, maybe the Internet Archive for older sermons */
  audioUrl?: string;
  audioSizeMb?: number;
  /** Length of the audio in seconds */
  durationSec?: number;
  thumbnail?: Img | null;
  /** Telegram post as "channel/123" */
  telegramPost?: string;
  notes?: string;
};

export type Unit = { name: string; summary: string; icon: string };

export type LiveWindow = { day: Day; start: string; end: string }; // "16:00"

export type SiteSettings = {
  isLive: boolean;
  liveVideoId?: string;
  liveTitle?: string;
  featuredProgrammeSlug?: string;
  whatsappChannel?: string;
  email?: string;
  phone?: string;
  address?: string;
  mapUrl?: string;
  socials: { instagram?: string; facebook?: string; telegram?: string; youtube?: string; whatsapp?: string };
  stats: { value: number; suffix?: string; label: string; note?: string }[];
  liveWindows: LiveWindow[];
  pinnedVideoId?: string;
  instagramPosts?: { url: string; image?: Img }[];
};

export type GiveSettings = {
  bankName?: string;
  accountName?: string;
  accountNumber?: string;
};

export type LiveStatus = { live: boolean; videoId?: string; title?: string };

/** A fellowship as the admin dashboard edits it (Sanity field names, plus asset URLs). */
export type EditableFellowship = {
  _id: string;
  name: string;
  shortName?: string;
  slug?: string;
  type?: 'fellowship' | 'group';
  status?: 'active' | 'inactive';
  description?: string;
  history?: string;
  meetings?: { day: string; time?: string; label?: string }[];
  venue?: string;
  presidentName?: string;
  phone?: string;
  email?: string;
  whatsapp?: string;
  instagram?: string;
  facebook?: string;
  youtube?: string;
  tiktok?: string;
  x?: string;
  telegram?: string;
  website?: string;
  logoUrl?: string;
  /** The "Main photo" field set in Studio (photos added here go to `photos`) */
  mainPhotoUrl?: string;
  photos?: { _key: string; url: string }[];
};
