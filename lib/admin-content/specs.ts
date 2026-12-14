/**
 * What the backoffice can add, edit, delete, import and export, one spec per content type. The generic
 * screens (app/backoffice/[type]) build the form, the checks, the spreadsheet columns and the Sanity
 * document from these. Pure data: safe in the browser and on the server.
 */
import { CATEGORIES } from '../blog';
import { DEFAULT_REMINDER_LISTS, REMINDER_LIST_OPTIONS } from '../programmes/reminders';
import { SERIES_OPTIONS } from '../programmes/series';

export type FieldKind =
  | 'text' | 'textarea' | 'slug' | 'date' | 'datetime' | 'number' | 'boolean' | 'select' | 'url'
  | 'youtube'   // a YouTube link → its video ID
  | 'duration'  // 52:10 → seconds
  | 'list'      // several lines → array of strings (one per line; a sheet cell separates them with |)
  | 'people'    // "Name | Role" lines → [{ name, role }] (photos kept by name)
  | 'body'      // plain-text body → Portable Text (lib/admin-content/body-text.ts)
  | 'image'     // one picture with a description (uploaded in the browser, one at a time)
  | 'images'    // a photo gallery (same, many)
  | 'checks';   // tick boxes from `options` → array of their values (sheet: values separated by |)

export type FieldSpec = {
  name: string;
  label: string;
  kind: FieldKind;
  required?: boolean;
  hint?: string;
  max?: number;
  options?: { value: string; title: string }[];
  /** slug: made from this field when left empty */
  from?: string;
  /** body: allow scripture, pull quote and YouTube lines (blog posts) */
  postBlocks?: boolean;
  /** Default for a new document */
  initial?: string | number | boolean;
  /** Half-width on wide screens */
  half?: boolean;
  /** Form section heading this field starts */
  section?: string;
  /** Left out of spreadsheet import and export (pictures can't go in a cell) */
  noSheet?: boolean;
  /** list: each line is a YouTube link or ID, stored as the ID */
  youtubeIds?: boolean;
  /** people: the array member's type name */
  itemType?: string;
  /** list: each line must be a link */
  urls?: boolean;
  /** datetime: this field may be a date only when the "time not announced" box is ticked */
  allDayFlag?: string;
};

export type ContentSpec = {
  /** URL segment: /backoffice/programmes */
  key: string;
  type: string;
  label: string;
  plural: string;
  intro: string;
  /** Match spreadsheet rows to what's already there by this field (slug, or name for types without one) */
  match: 'slug' | 'name';
  /** The list's main line */
  titleField: string;
  /** GROQ order for the list */
  order: string;
  /** Public page of one document, from its values */
  site?: (d: Record<string, unknown>) => string | null;
  /** The list's second line */
  subtitle?: (d: Record<string, unknown>) => string;
  /** The site path for /slug pages, shown under the web address field */
  path?: string;
  fields: FieldSpec[];
};

const POST_CATEGORY_OPTIONS = Object.entries(CATEGORIES).map(([value, c]) => ({ value, title: c.label }));
const day = (v: unknown) => (typeof v === 'string' && v ? new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium', timeZone: 'Africa/Lagos' }).format(new Date(v)) : '');
const slugOf = (d: Record<string, unknown>) => (d.slug as { current?: string } | undefined)?.current ?? (typeof d.slug === 'string' ? d.slug : '');

export const SPECS: Record<string, ContentSpec> = {
  programmes: {
    key: 'programmes',
    type: 'programme',
    label: 'Programme',
    plural: 'Programmes',
    intro: 'Every Household programme. Once one ends it moves to Past Programmes, with the recap, recording and photos you add here.',
    match: 'slug',
    titleField: 'title',
    order: 'start desc',
    path: '/programmes/',
    site: (d) => (slugOf(d) ? `/programmes/${slugOf(d)}` : null),
    subtitle: (d) => [day(d.start), d.kind, d.venue].filter(Boolean).join(' · '),
    fields: [
      { name: 'title', label: 'Title', kind: 'text', required: true, section: 'The programme' },
      { name: 'kind', label: 'Type of programme', kind: 'text', required: true, half: true, hint: 'e.g. Teaching Week, Combined Sunday Service' },
      { name: 'series', label: 'Series', kind: 'select', options: SERIES_OPTIONS, half: true, hint: 'Groups it with past editions on Past Programmes.' },
      { name: 'theme', label: 'Theme', kind: 'text' },
      { name: 'start', label: 'Starts', kind: 'datetime', required: true, half: true, allDayFlag: 'allDay' },
      { name: 'end', label: 'Ends', kind: 'datetime', half: true, allDayFlag: 'allDay', hint: 'Leave empty for a one-evening programme.' },
      { name: 'allDay', label: 'Time not announced yet (show dates only)', kind: 'boolean' },
      { name: 'venue', label: 'Venue', kind: 'text', half: true },
      { name: 'mapUrl', label: 'Map link', kind: 'url', half: true },
      { name: 'meetingPoints', label: 'Meeting points', kind: 'list', hint: 'Only for programmes in several places, like the prayer walk: one place per line. Each gets its own “Get directions” button in the reminder on the day.' },
      { name: 'livestreamUrl', label: 'Livestream link', kind: 'url', hint: 'Optional. Shown in the reminder on the day only when set.' },
      { name: 'summary', label: 'Summary', kind: 'textarea', max: 240, hint: 'One or two sentences for cards and link previews.' },
      { name: 'slug', label: 'Web address', kind: 'slug', from: 'title', hint: 'Leave empty to make it from the title.' },
      { name: 'featured', label: 'Show the countdown to this programme on the Home page', kind: 'boolean' },
      { name: 'flyer', label: 'Flyer (4:5)', kind: 'image', section: 'Flyer and details', noSheet: true },
      { name: 'body', label: 'About this programme', kind: 'body' },
      { name: 'ministers', label: 'Ministering', kind: 'people', itemType: 'minister', hint: 'One per line: Name | Role, e.g. Pastor A. B. Name | Guest minister' },
      { name: 'recap', label: 'Recap: what happened', kind: 'body', section: 'After the programme', hint: 'Shown on the programme’s page once it has ended.' },
      { name: 'recordingUrl', label: 'Recording (YouTube link)', kind: 'url' },
      { name: 'photos', label: 'Photos', kind: 'images', noSheet: true, hint: 'Shown in a gallery with a full-screen viewer. Each needs a short description.' },
      { name: 'telegramAlbumLinks', label: 'Telegram photo albums', kind: 'list', urls: true, hint: 'One link per line, e.g. https://t.me/jccffuta/123' },
      { name: 'relatedVideoIds', label: 'Other YouTube videos', kind: 'list', youtubeIds: true, hint: 'One link or video ID per line. Sermons uploaded with this programme picked show by themselves.' },
      { name: 'remindersEnabled', label: 'Send reminders for this programme', kind: 'boolean', initial: true, section: 'Reminder emails' },
      { name: 'reminderLists', label: 'Also send reminders to these lists', kind: 'checks', options: REMINDER_LIST_OPTIONS, initial: DEFAULT_REMINDER_LISTS.join(','), hint: 'Newsletter subscribers always get them. Only people currently on these lists are included.' },
      { name: 'reminderNote', label: 'Extra line for the reminders', kind: 'textarea', max: 280, hint: 'Optional. Shown in every reminder for this programme, e.g. “Come with your Bible and a friend.”' },
    ],
  },
  blog: {
    key: 'blog',
    type: 'post',
    label: 'Post',
    plural: 'Blog',
    intro: 'News, devotionals, articles and testimonies. Turn any post into a newsletter draft from this list.',
    match: 'slug',
    titleField: 'title',
    order: 'date desc',
    path: '/blog/',
    site: (d) => (slugOf(d) ? `/blog/${slugOf(d)}` : null),
    subtitle: (d) => [day(d.date), d.author].filter(Boolean).join(' · '),
    fields: [
      { name: 'title', label: 'Title', kind: 'text', required: true, section: 'The post' },
      { name: 'category', label: 'Category', kind: 'select', options: POST_CATEGORY_OPTIONS, required: true, initial: 'news', half: true },
      { name: 'date', label: 'Published', kind: 'datetime', required: true, half: true, hint: 'Posts dated in the future still show; set today’s date to publish now.' },
      { name: 'excerpt', label: 'Excerpt', kind: 'textarea', required: true, max: 220, hint: 'One or two sentences for cards, link previews, the RSS feed and newsletters.' },
      { name: 'author', label: 'Author’s name', kind: 'text', half: true },
      { name: 'authorRole', label: 'Author’s role', kind: 'text', half: true, hint: 'e.g. PRO, JCCF FUTA' },
      { name: 'slug', label: 'Web address', kind: 'slug', from: 'title', hint: 'Leave empty to make it from the title.' },
      { name: 'featured', label: 'Featured: show it large at the top of the blog', kind: 'boolean' },
      { name: 'image', label: 'Cover picture', kind: 'image', section: 'Cover and body', noSheet: true },
      { name: 'body', label: 'Body', kind: 'body', postBlocks: true },
    ],
  },
  leaders: {
    key: 'leaders',
    type: 'leader',
    label: 'Leader',
    plural: 'Leaders',
    intro: 'The Household Executive, unit coordinators and staff advisers on the Leadership and Home pages.',
    match: 'name',
    titleField: 'name',
    order: 'coalesce(order, 99) asc, name asc',
    site: () => '/leadership',
    subtitle: (d) => [d.office, d.department, d.level].filter(Boolean).join(' · '),
    fields: [
      { name: 'name', label: 'Name', kind: 'text', required: true },
      { name: 'office', label: 'Office', kind: 'text', required: true, half: true, hint: 'e.g. Household President, Choir Coordinator' },
      {
        name: 'group', label: 'Group', kind: 'select', required: true, initial: 'executive', half: true,
        options: [{ value: 'executive', title: 'Household Executive' }, { value: 'unit', title: 'Unit coordinator' }, { value: 'adviser', title: 'Staff adviser / patron' }],
      },
      { name: 'order', label: 'Order', kind: 'number', initial: 10, half: true, hint: '1 = President. Lower numbers come first.' },
      { name: 'department', label: 'Department', kind: 'text', half: true },
      { name: 'level', label: 'Level', kind: 'text', half: true, hint: 'e.g. 500L' },
      { name: 'photo', label: 'Portrait (4:5)', kind: 'image', noSheet: true },
      { name: 'quote', label: 'Short charge or quote (President)', kind: 'textarea', max: 320 },
    ],
  },
  units: {
    key: 'units',
    type: 'unit',
    label: 'Unit',
    plural: 'Units',
    intro: 'The units students can join, on the About page.',
    match: 'name',
    titleField: 'name',
    order: 'name asc',
    site: () => '/about',
    subtitle: (d) => String(d.summary ?? ''),
    fields: [
      { name: 'name', label: 'Name', kind: 'text', required: true },
      { name: 'summary', label: 'What the unit does', kind: 'textarea', max: 240 },
      {
        name: 'icon', label: 'Icon', kind: 'select', initial: 'groups',
        options: ['groups', 'mic', 'theater_comedy', 'campaign', 'handshake', 'event_available', 'volunteer_activism', 'menu_book', 'school', 'church', 'favorite', 'photo_library', 'live_tv', 'local_library']
          .map((v) => ({ value: v, title: v.replace(/_/g, ' ') })),
      },
    ],
  },
  sermons: {
    // Sermons have their own form (audio upload); this spec is for spreadsheet import and export only.
    key: 'sermons',
    type: 'sermon',
    label: 'Sermon',
    plural: 'Sermons',
    intro: '',
    match: 'slug',
    titleField: 'title',
    order: 'date desc',
    path: '/media/',
    fields: [
      { name: 'title', label: 'Title', kind: 'text', required: true },
      { name: 'date', label: 'Date preached', kind: 'date', required: true },
      { name: 'preacher', label: 'Preacher', kind: 'text' },
      { name: 'series', label: 'Series', kind: 'text' },
      { name: 'scripture', label: 'Scripture', kind: 'text' },
      { name: 'summary', label: 'Summary', kind: 'textarea', max: 300 },
      { name: 'youtubeId', label: 'YouTube link', kind: 'youtube' },
      { name: 'audioUrl', label: 'Audio link', kind: 'url' },
      { name: 'durationSec', label: 'Length', kind: 'duration', hint: 'e.g. 52:10' },
      { name: 'audioSizeMb', label: 'File size (MB)', kind: 'number' },
      { name: 'telegramPost', label: 'Telegram post', kind: 'text', hint: 'e.g. jccffuta/123' },
      { name: 'slug', label: 'Web address', kind: 'slug', from: 'title' },
      { name: 'notes', label: 'Sermon notes', kind: 'textarea' },
    ],
  },
};

/** The types with the generic add/edit/delete screens (sermons and fellowships have their own). */
export const EDITABLE = ['programmes', 'blog', 'leaders', 'units'] as const;

/** The field a spreadsheet column means: its name or its label, in any case, with spaces, _ or - */
export function fieldForHeader(spec: ContentSpec, header: string): FieldSpec | null {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const h = norm(header);
  if (!h) return null;
  return spec.fields.find((f) => !f.noSheet && (norm(f.name) === h || norm(f.label) === h)) ?? null;
}

/** Columns for the template and the export: every field that fits in a cell. */
export const sheetFields = (spec: ContentSpec) => spec.fields.filter((f) => !f.noSheet);
