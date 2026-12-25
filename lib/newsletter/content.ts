/**
 * The newsletter tool's data shapes, shared by the editor (browser) and the email renderer (server).
 * Pure types and helpers only.
 */

export const TEMPLATES = {
  newsletter: { label: 'Newsletter', hint: 'The monthly update: a lead story, then programmes, a verse and the Give button.' },
  letter: { label: 'Letter', hint: 'A personal message from an office. Plain, warm and signed, with no photos or cards.' },
  announcement: { label: 'Announcement', hint: 'One programme: a big date, the time and venue, and one button.' },
} as const;
export type Template = keyof typeof TEMPLATES;

export const OFFICES = ['Household President', 'General Secretary', 'PRO', 'Household Executive'] as const;
export type Office = (typeof OFFICES)[number];

/** TipTap / ProseMirror JSON */
export type Mark = { type: string; attrs?: Record<string, unknown> };
export type DocNode = { type: string; attrs?: Record<string, unknown>; content?: DocNode[]; marks?: Mark[]; text?: string };

export type Hero = { headline: string; highlight: string; subline: string; imageUrl: string; imageAlt: string };
export type Announcement = { weekday: string; date: string; title: string; highlight?: string; subline?: string; imageUrl?: string; imageAlt?: string; time: string; venue: string; live: string; buttonLabel: string; buttonUrl: string };

/** Programme block: copied from Sanity when inserted (date block, title, "date · time · venue", link). */
export type ProgrammeCard = { slug: string; title: string; day: string; month: string; line: string; url: string };
/** Sermon block: thumbnail from YouTube, title, preacher, length, "Listen to audio" when there is audio. */
export type SermonCard = { title: string; preacher: string; duration: string; youtubeId: string; url: string; audioUrl: string };
/** What "Fill from a programme" puts into an announcement. */
export type AnnouncementFill = Omit<Announcement, 'live' | 'highlight' | 'subline' | 'imageUrl' | 'imageAlt'> & { url: string };

/** YouTube's own thumbnail (the editor preview). Emails use a cropped JPG through Cloudinary when it's set up. */
export const youtubeThumb = (id: string) => `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`;

/**
 * A file sent with the message. It's uploaded to Supabase Storage and shown at the end of the email as a
 * download link (not a real attachment: those make bulk email heavy and more likely to land in spam).
 */
export type Attachment = { name: string; url: string; size: number };

/** Files people can attach, by extension, with the label shown in the email. */
export const FILE_TYPES: Record<string, string> = {
  pdf: 'PDF', doc: 'Word', docx: 'Word', odt: 'Document', rtf: 'Document', txt: 'Text',
  xls: 'Excel', xlsx: 'Excel', ods: 'Spreadsheet', csv: 'CSV', ppt: 'PowerPoint', pptx: 'PowerPoint', odp: 'Slides',
  jpg: 'Image', jpeg: 'Image', png: 'Image', zip: 'ZIP',
};
export const FILE_ACCEPT = Object.keys(FILE_TYPES).map((e) => `.${e}`).join(',');
export const MAX_FILES = 5;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const fileExt = (name: string) => (/\.([a-z0-9]+)$/i.exec(name)?.[1] ?? '').toLowerCase();
export const fileLabel = (name: string) => FILE_TYPES[fileExt(name)] ?? 'File';
export const fileSize = (n: number) =>
  n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(n >= 10 * 1024 * 1024 ? 0 : 1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

export type CampaignContent = {
  doc: DocNode;
  /** Files shown at the end of the email as download links */
  files?: Attachment[];
  /** Newsletter: optional dark hero */
  hero?: Hero;
  /** Letter: who signs it (the office is campaigns.signature_office) */
  signerName?: string;
  announcement?: Announcement;
};

/** A private contact list (migration 0006) chosen as an audience, by its slug. */
export type ContactListChoice = { slug: string; includePast: boolean };
/** The list that replaced the old "Fellowship presidents" audience. */
export const PRESIDENTS_LIST = 'committee-of-presidents';

/** Who a campaign goes to. Everyone is de-duplicated, and anyone not 'active' is always left out. */
export type Audience = {
  /** All active newsletter subscribers */
  subscribers: boolean;
  /**
   * Old drafts only: "Fellowship presidents" (from Sanity). It's now the Committee of Presidents contact
   * list, and normaliseDraft() turns this flag into that list, so it's always false after loading.
   */
  presidents: boolean;
  /** Contact lists (Committee of Presidents, Alumni…): current members only, or past members too */
  contactLists: ContactListChoice[];
  /** Saved (imported) lists, by id */
  lists: string[];
  /** One-off addresses (up to 50) */
  emails: string[];
};

export type Draft = {
  template: Template;
  subject: string;
  preheader: string;
  content: CampaignContent;
  signatureOffice: Office | null;
  audience: Audience;
};

/** Why someone received an email: decides the footer wording. */
export type Reason = 'subscribed' | 'president' | 'imported' | 'direct';
export const REASON_TEXT: Record<Reason, string> = {
  subscribed: 'You’re getting this because you subscribed at jccffuta.org.',
  president: 'You’re getting this because you’re a fellowship president in the JCCF FUTA Household.',
  imported: 'You’re getting this because you agreed to receive emails from JCCF FUTA.',
  direct: 'You’re getting this because the JCCF FUTA Household Executive wrote to you.',
};

export const SUBJECT_WARN = 60;
export const PREHEADER_WARN = 90;
export const MAX_ONE_OFF = 50;

export const EMPTY_DOC: DocNode = { type: 'doc', content: [{ type: 'paragraph' }] };
export const EMPTY_HERO: Hero = { headline: '', highlight: '', subline: '', imageUrl: '', imageAlt: '' };
export const EMPTY_ANNOUNCEMENT: Announcement = {
  weekday: '', date: '', title: '', highlight: '', subline: '', imageUrl: '', imageAlt: '', time: '', venue: '', live: 'youtube.com/@jccf_futa', buttonLabel: 'Add to my calendar', buttonUrl: 'https://jccffuta.org/programmes',
};
export const DEFAULT_AUDIENCE: Audience = { subscribers: true, presidents: false, contactLists: [], lists: [], emails: [] };

/** Chosen contact lists from stored JSON: valid slugs, each once; the old presidents flag becomes that list. */
function contactListsFrom(a: Partial<Audience>): ContactListChoice[] {
  const out = new Map<string, ContactListChoice>();
  for (const c of Array.isArray(a.contactLists) ? a.contactLists : []) {
    if (c && typeof c.slug === 'string' && /^[a-z0-9-]{1,80}$/.test(c.slug)) out.set(c.slug, { slug: c.slug, includePast: c.includePast === true });
  }
  if (a.presidents && !out.has(PRESIDENTS_LIST)) out.set(PRESIDENTS_LIST, { slug: PRESIDENTS_LIST, includePast: false });
  return [...out.values()].slice(0, 20);
}

/** Fill any missing parts of stored JSON, so older drafts keep working as fields are added. */
export function normaliseDraft(row: { template?: string; subject?: string; preheader?: string; content?: unknown; signature_office?: string | null; audience?: unknown }): Draft {
  const c = (row.content && typeof row.content === 'object' ? row.content : {}) as Partial<CampaignContent>;
  const a = (row.audience && typeof row.audience === 'object' ? row.audience : {}) as Partial<Audience>;
  return {
    template: row.template && row.template in TEMPLATES ? (row.template as Template) : 'newsletter',
    subject: row.subject ?? '',
    preheader: row.preheader ?? '',
    content: {
      doc: c.doc?.type === 'doc' ? c.doc : EMPTY_DOC,
      hero: { ...EMPTY_HERO, ...c.hero },
      signerName: c.signerName ?? '',
      announcement: { ...EMPTY_ANNOUNCEMENT, ...c.announcement },
      files: (Array.isArray(c.files) ? c.files : [])
        .filter((f): f is Attachment => !!f && typeof f.name === 'string' && typeof f.url === 'string' && /^https:\/\/\S+$/.test(f.url))
        .map((f) => ({ name: f.name.slice(0, 150), url: f.url, size: Number(f.size) || 0 }))
        .slice(0, MAX_FILES),
    },
    signatureOffice: (OFFICES as readonly string[]).includes(row.signature_office ?? '') ? (row.signature_office as Office) : null,
    audience: {
      subscribers: a.subscribers ?? true,
      presidents: false,
      contactLists: contactListsFrom(a),
      lists: Array.isArray(a.lists) ? a.lists.filter((x) => typeof x === 'string') : [],
      emails: Array.isArray(a.emails) ? a.emails.filter((x) => typeof x === 'string').slice(0, MAX_ONE_OFF) : [],
    },
  };
}

/** Only these URL schemes may appear in an email (links, buttons, images). */
export function safeUrl(raw: unknown, { image = false } = {}): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s) return null;
  if (image) return /^https:\/\/\S+$/i.test(s) ? s : null;
  if (/^mailto:[^\s@]+@[^\s@]+$/i.test(s) || /^tel:\+?[\d\s()-]{5,}$/i.test(s)) return s;
  if (/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(s)) return s;
  if (/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(s)) return `https://${s.replace(/^\/\//, '')}`;
  return null;
}

/** Plain text of a doc, for word counts and empty checks. */
export function docText(n: DocNode): string {
  if (n.text) return n.text;
  if (n.type === 'scripture') return `${n.attrs?.text ?? ''} ${n.attrs?.reference ?? ''}`;
  if (n.type === 'emailButton') return String(n.attrs?.label ?? '');
  if (n.type === 'programmeCard' || n.type === 'sermonCard') return String(n.attrs?.title ?? '');
  return (n.content ?? []).map(docText).join(n.type === 'doc' ? '\n' : ' ');
}
