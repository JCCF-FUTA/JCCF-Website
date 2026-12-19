import { defineArrayMember, defineField, defineType, type Rule } from 'sanity';
import { SERIES_OPTIONS } from '../../lib/programmes/series';
import { DEFAULT_OFFICE_ORDER } from '../../lib/leadership/offices';
import { ILLUSTRATIONS, ILLUSTRATION_LABELS } from '../../lib/join/guide';
import { DEFAULT_REMINDER_LISTS, REMINDER_LIST_OPTIONS } from '../../lib/programmes/reminders';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Image with required alt text (PRD: alt text required on every CMS image). */
const imageWithAlt = (name: string, title: string, required = false) =>
  defineField({
    name,
    title,
    type: 'image',
    options: { hotspot: true },
    fields: [
      defineField({
        name: 'alt',
        title: 'Alt text',
        type: 'string',
        description: 'Describe the picture for people who can’t see it, e.g. “Choir ministering at the 2026 Week of Prayers”.',
        validation: (r) => r.required().error('Alt text is required for accessibility.'),
      }),
    ],
    validation: required ? (r) => r.required() : undefined,
  });

const slugField = (source = 'title') =>
  defineField({ name: 'slug', title: 'Web address (slug)', type: 'slug', options: { source, maxLength: 80 }, validation: (r) => r.required() });

/** Text (normal, headings, quote, bold, italic, links) and pictures with alt text and a caption. */
const blockMembers = [
    defineArrayMember({
      type: 'block',
      styles: [
        { title: 'Normal', value: 'normal' },
        { title: 'Heading', value: 'h2' },
        { title: 'Sub-heading', value: 'h3' },
        { title: 'Quote', value: 'blockquote' },
      ],
      marks: {
        decorators: [{ title: 'Bold', value: 'strong' }, { title: 'Italic', value: 'em' }],
        annotations: [{ name: 'link', type: 'object', title: 'Link', fields: [{ name: 'href', type: 'url', title: 'URL', validation: (r: Rule) => r.uri({ scheme: ['http', 'https', 'mailto', 'tel'] }) }] }],
      },
    }),
    defineArrayMember({ type: 'image', options: { hotspot: true }, fields: [{ name: 'alt', type: 'string', title: 'Alt text', validation: (r: Rule) => r.required() }, { name: 'caption', type: 'string', title: 'Caption' }] }),
];

const blockContent = defineField({ name: 'body', title: 'Body', type: 'array', of: blockMembers });

/** Optional Telegram post, written "channel/123" (the part after t.me/). The site shows it with Telegram's widget. */
const TELEGRAM_POST = /^[\w]+\/\d+$/;
const telegramPostField = defineField({
  name: 'telegramPost',
  title: 'Telegram post (optional)',
  type: 'string',
  description: 'The part after t.me/ in the post’s link, e.g. jccffuta/123. Never paste a file download link: those expire.',
  validation: (r) => r.custom((v?: string) => !v || TELEGRAM_POST.test(v) || 'Write it like jccffuta/123 (channel name, a slash, the post number).'),
});

/* ───────── Programme ───────── */
const programme = defineType({
  name: 'programme',
  title: 'Programme',
  type: 'document',
  icon: () => '📅',
  fields: [
    defineField({ name: 'title', type: 'string', validation: (r) => r.required() }),
    slugField(),
    defineField({ name: 'kind', title: 'Type of programme', type: 'string', description: 'e.g. Combined Sunday Service, Week of Prayers, Change of Pulpit, Teaching Week', validation: (r) => r.required() }),
    defineField({ name: 'series', type: 'string', options: { list: SERIES_OPTIONS, layout: 'radio' }, description: 'Which yearly programme this is an edition of. Groups it with past editions on Past Programmes.' }),
    defineField({ name: 'programmeType', title: 'Programme type', type: 'reference', to: [{ type: 'programmeType' }], description: 'Sets the sermon slots (Settings → Programme types in the backoffice).' }),
    defineField({ name: 'session', title: 'Session', type: 'string', description: 'e.g. 2026/2027', validation: (r) => r.regex(/^\d{4}\/\d{4}$/).error('Write it like 2026/2027.') }),
    defineField({ name: 'hidden', title: 'Hidden from the website', type: 'boolean', initialValue: false, description: 'Kept here, but shown nowhere on the site and never in emails.' }),
    defineField({ name: 'theme', type: 'string' }),
    defineField({ name: 'start', title: 'Starts', type: 'datetime', options: { timeStep: 15 }, validation: (r) => r.required() }),
    defineField({ name: 'end', title: 'Ends', type: 'datetime', options: { timeStep: 15 }, validation: (r) => r.min(r.valueOfField('start')).error('The end must be after the start.') }),
    defineField({ name: 'allDay', title: 'Time not announced yet', type: 'boolean', initialValue: false, description: 'Tick when only the date is known. The site then shows dates without a time.' }),
    defineField({ name: 'venue', type: 'string' }),
    defineField({ name: 'mapUrl', title: 'Map link', type: 'url' }),
    defineField({ name: 'meetingPoints', title: 'Meeting points', type: 'array', of: [{ type: 'string' }], description: 'For programmes in several places, like the prayer walk: one place per line. Each gets its own “Get directions” button in the reminder on the day.' }),
    defineField({ name: 'livestreamUrl', title: 'Livestream link', type: 'url', description: 'Optional. Shown in the reminder on the day only when set.' }),
    defineField({ name: 'summary', type: 'text', rows: 3, description: 'One or two sentences for cards and link previews.', validation: (r) => r.max(240) }),
    imageWithAlt('flyer', 'Flyer (4:5)'),
    blockContent,
    defineField({
      name: 'ministers', type: 'array',
      of: [defineArrayMember({ type: 'object', name: 'minister', fields: [{ name: 'name', type: 'string', validation: (r: Rule) => r.required() }, { name: 'role', type: 'string' }, imageWithAlt('photo', 'Photo')], preview: { select: { title: 'name', subtitle: 'role', media: 'photo' } } })],
    }),
    defineField({
      name: 'slots', title: 'Sermon slots', type: 'array', description: 'Made from the programme type in the backoffice: one per minister, or one per sermon day.',
      of: [defineArrayMember({
        type: 'object', name: 'slot',
        fields: [
          { name: 'day', title: 'Day', type: 'number' },
          { name: 'date', title: 'Date', type: 'date' },
          { name: 'ministerName', title: 'Minister', type: 'string' },
          { name: 'ministerTitle', title: 'Minister’s title', type: 'string', description: 'e.g. Pastor, Rev., Dr' },
        ],
        preview: { select: { title: 'ministerName', subtitle: 'date' } },
      })],
    }),
    defineField({
      name: 'galleryPhotos', title: 'Photos (uploaded in the backoffice)', type: 'array', fieldset: 'after', description: 'Stored on Cloudinary, in this order. One can be the cover.',
      of: [defineArrayMember({
        type: 'object', name: 'galleryPhoto',
        fields: [
          { name: 'url', type: 'url', validation: (r: Rule) => r.required() },
          { name: 'publicId', type: 'string' },
          { name: 'caption', type: 'string' },
          { name: 'width', type: 'number' },
          { name: 'height', type: 'number' },
          { name: 'cover', type: 'boolean' },
        ],
        preview: { select: { title: 'caption', subtitle: 'url' } },
      })],
    }),
    defineField({ name: 'featured', type: 'boolean', description: 'Show the countdown to this programme on the Home page (the Site settings choice wins).', initialValue: false }),
    defineField({ name: 'relatedVideoIds', title: 'Related YouTube video IDs', type: 'array', of: [{ type: 'string' }], fieldset: 'after', description: 'Other videos from the programme. The ID is the part after v= in a YouTube link.' }),
    defineField({ name: 'recap', title: 'Recap', type: 'array', of: blockMembers, fieldset: 'after', description: 'What happened: shown on the programme’s page once it has ended.' }),
    defineField({ name: 'recordingUrl', title: 'Recording (YouTube link)', type: 'url', fieldset: 'after', description: 'The full livestream or recording.' }),
    defineField({
      name: 'photos', type: 'array', fieldset: 'after', options: { layout: 'grid' },
      description: 'Shown in a gallery on the programme’s page. Phone photos are fine: the site sends each visitor a right-sized copy.',
      of: [defineArrayMember({ type: 'image', options: { hotspot: true }, fields: [{ name: 'alt', type: 'string', title: 'Describe the photo', description: 'For people who can’t see it, e.g. “The choir ministering on day two”.', validation: (r: Rule) => r.required() }] })],
    }),
    defineField({ name: 'telegramAlbumLinks', title: 'Telegram photo albums', type: 'array', of: [{ type: 'url' }], fieldset: 'after', description: 'Links to Telegram posts with more photos, e.g. https://t.me/jccffuta/123' }),
    defineField({
      name: 'relatedSermons', title: 'Sermons', type: 'array', fieldset: 'after',
      of: [defineArrayMember({ type: 'reference', to: [{ type: 'sermon' }] })],
      description: 'Sermons uploaded with this programme picked appear by themselves. Add others here.',
    }),
    defineField({ name: 'remindersEnabled', title: 'Send reminders for this programme', type: 'boolean', initialValue: true, fieldset: 'reminders' }),
    defineField({
      name: 'reminderLists', title: 'Also send reminders to these lists', type: 'array', of: [{ type: 'string' }], fieldset: 'reminders',
      options: { list: REMINDER_LIST_OPTIONS, layout: 'grid' }, initialValue: DEFAULT_REMINDER_LISTS,
      description: 'Newsletter subscribers always get them. Only people currently on these lists are included.',
    }),
    defineField({ name: 'reminderNote', title: 'Extra line for the reminders', type: 'text', rows: 2, fieldset: 'reminders', validation: (r) => r.max(280), description: 'Optional, e.g. “Come with your Bible and a friend.”' }),
  ],
  fieldsets: [
    { name: 'after', title: 'After the programme', description: 'Recap, recording, photos and sermons, for Past Programmes.', options: { collapsible: true, collapsed: true } },
    { name: 'reminders', title: 'Reminder emails', description: 'Automatic reminders before the programme (see /backoffice/automations).', options: { collapsible: true, collapsed: true } },
  ],
  orderings: [{ title: 'Date, newest', name: 'startDesc', by: [{ field: 'start', direction: 'desc' }] }],
  preview: { select: { title: 'title', subtitle: 'start', media: 'flyer' }, prepare: ({ title, subtitle, media }) => ({ title, subtitle: subtitle ? new Date(subtitle).toDateString() : 'No date', media }) },
});

/* ───────── Blog post ─────────
   The blog (Dec 2026) replaced "News & devotionals". Same document type ("post"), so every old post, its slug,
   date and images stay. `category` replaced `type`: scripts/migrate-posts-to-blog.mjs fills it in from the old
   value (announcement → News, devotional → Devotional, blog → Article); after that the old field is hidden. */
export const POST_CATEGORIES = [
  { title: 'News', value: 'news' },
  { title: 'Devotional', value: 'devotional' },
  { title: 'Article', value: 'article' },
  { title: 'Testimony', value: 'testimony' },
];

/** Body of a blog post: text plus pictures with captions, a scripture, a pull quote and a YouTube video. */
const postBody = defineField({
  name: 'body',
  title: 'Body',
  type: 'array',
  of: [
    ...blockMembers,
    defineArrayMember({
      name: 'scripture', title: 'Scripture', type: 'object',
      fields: [
        defineField({ name: 'verse', type: 'text', rows: 3, validation: (r) => r.required() }),
        defineField({ name: 'reference', type: 'string', description: 'e.g. Ephesians 4:13 (KJV)', validation: (r) => r.required() }),
      ],
      preview: { select: { title: 'reference', subtitle: 'verse' } },
    }),
    defineArrayMember({
      name: 'pullQuote', title: 'Pull quote', type: 'object',
      fields: [
        defineField({ name: 'text', type: 'text', rows: 2, validation: (r) => r.required().max(240) }),
        defineField({ name: 'attribution', type: 'string', description: 'Optional: who said it' }),
      ],
      preview: { select: { title: 'text', subtitle: 'attribution' } },
    }),
    defineArrayMember({
      name: 'youtube', title: 'YouTube video', type: 'object',
      fields: [
        defineField({ name: 'url', title: 'YouTube link', type: 'url', validation: (r) => r.required().uri({ scheme: ['https'] }) }),
        defineField({ name: 'title', type: 'string', description: 'What the video is, for people using screen readers', validation: (r) => r.required() }),
      ],
      preview: { select: { title: 'title', subtitle: 'url' } },
    }),
  ],
});

/** Programme types (edited in the backoffice: Settings → Programme types). lib/programmes/programme-types.ts */
const programmeType = defineType({
  name: 'programmeType',
  title: 'Programme type',
  type: 'document',
  icon: () => '🏷️',
  fields: [
    defineField({ name: 'name', type: 'string', validation: (r) => r.required() }),
    slugField('name'),
    defineField({ name: 'hasSermons', title: 'Has sermons', type: 'boolean', initialValue: true }),
    defineField({ name: 'sermonModel', title: 'Sermon slots', type: 'string', options: { list: [{ title: 'One per minister', value: 'ministers' }, { title: 'One per sermon day', value: 'days' }, { title: 'No sermons', value: 'none' }], layout: 'radio' }, initialValue: 'ministers' }),
    defineField({ name: 'days', title: 'Number of days', type: 'number', initialValue: 1, validation: (r) => r.min(1).max(14) }),
    defineField({ name: 'sermonDays', title: 'Days with a sermon', type: 'array', of: [{ type: 'number' }] }),
    defineField({
      name: 'offDays', title: 'Days without a sermon', type: 'array',
      of: [defineArrayMember({ type: 'object', name: 'offDay', fields: [{ name: 'day', type: 'number' }, { name: 'label', type: 'string', description: 'e.g. Evangelism, Choir concert' }], preview: { select: { title: 'label', subtitle: 'day' } } })],
    }),
    defineField({ name: 'livestreamAllowed', title: 'Can have a livestream', type: 'boolean', initialValue: true }),
    defineField({ name: 'defaultMinisters', title: 'Ministers to start with', type: 'number', initialValue: 1 }),
    defineField({ name: 'defaultDescription', title: 'Default description', type: 'text', rows: 3 }),
    defineField({ name: 'series', type: 'string', options: { list: SERIES_OPTIONS } }),
    defineField({ name: 'aliases', title: 'Also called', type: 'array', of: [{ type: 'string' }] }),
    defineField({ name: 'retired', title: 'Not offered for new programmes', type: 'boolean', initialValue: false, description: 'The type and its programmes stay; it just isn’t in the New programme list.' }),
  ],
  preview: { select: { title: 'name', subtitle: 'sermonModel' } },
});

const post = defineType({
  name: 'post',
  title: 'Blog post',
  type: 'document',
  icon: () => '📰',
  fields: [
    defineField({ name: 'title', type: 'string', validation: (r) => r.required() }),
    slugField(),
    defineField({ name: 'category', type: 'string', options: { list: POST_CATEGORIES, layout: 'radio' }, initialValue: 'news', validation: (r) => r.required() }),
    // Old posts only, until the migration has run. Hidden once a category is set.
    defineField({
      name: 'type', title: 'Old type (replaced by Category)', type: 'string', readOnly: true,
      options: { list: [{ title: 'Announcement', value: 'announcement' }, { title: 'Devotional', value: 'devotional' }, { title: 'Blog post', value: 'blog' }] },
      hidden: ({ document }) => Boolean(document?.category) || !document?.type,
    }),
    defineField({ name: 'date', title: 'Published', type: 'datetime', initialValue: () => new Date().toISOString(), validation: (r) => r.required() }),
    defineField({ name: 'excerpt', type: 'text', rows: 2, description: 'One or two sentences for cards, link previews and the RSS feed.', validation: (r) => r.required().max(220) }),
    defineField({ name: 'author', title: 'Author’s name', type: 'string' }),
    defineField({ name: 'authorRole', title: 'Author’s role', type: 'string', description: 'e.g. PRO, JCCF FUTA' }),
    imageWithAlt('image', 'Cover image'),
    postBody,
    defineField({ name: 'featured', type: 'boolean', initialValue: false, description: 'Shown large at the top of the blog. The newest featured post wins.' }),
  ],
  orderings: [{ title: 'Newest', name: 'dateDesc', by: [{ field: 'date', direction: 'desc' }] }],
  preview: { select: { title: 'title', subtitle: 'category', media: 'image' } },
});

/* ───────── Fellowship ───────── */
const fellowship = defineType({
  name: 'fellowship',
  title: 'Fellowship',
  type: 'document',
  icon: () => '⛪',
  fields: [
    defineField({ name: 'name', type: 'string', validation: (r) => r.required() }),
    defineField({ name: 'shortName', title: 'Short name', type: 'string', description: 'e.g. SUCF' }),
    slugField('shortName'),
    defineField({ name: 'type', type: 'string', options: { list: [{ title: 'Fellowship', value: 'fellowship' }, { title: 'Christian group', value: 'group' }], layout: 'radio' }, initialValue: 'fellowship' }),
    defineField({ name: 'status', type: 'string', options: { list: ['active', 'inactive'], layout: 'radio' }, initialValue: 'active', description: 'Inactive fellowships are hidden from the site.' }),
    defineField({ name: 'description', title: 'About', type: 'text', rows: 5, description: 'Leave a blank line between paragraphs.' }),
    defineField({ name: 'history', title: 'Brief history', type: 'text', rows: 5, description: 'Optional. Leave a blank line between paragraphs.' }),
    defineField({
      name: 'meetings', title: 'Meetings', type: 'array', description: 'Every regular meeting. Add one per day and time.',
      of: [{
        type: 'object', name: 'meeting',
        fields: [
          defineField({ name: 'day', type: 'string', options: { list: DAYS.map((d) => ({ title: d, value: d })) }, validation: (r) => r.required() }),
          defineField({ name: 'time', type: 'string', description: 'e.g. 6:00 PM, or 6:30–8:00 PM' }),
          defineField({ name: 'label', title: 'What it is', type: 'string', description: 'e.g. Sunday Service, Bible Study' }),
        ],
        preview: { select: { day: 'day', time: 'time', label: 'label' }, prepare: ({ day, time, label }) => ({ title: [day, time].filter(Boolean).join(' · '), subtitle: label }) },
      }],
    }),
    defineField({ name: 'venue', type: 'string' }),
    defineField({ name: 'mapUrl', title: 'Map link', type: 'url' }),
    defineField({ name: 'presidentName', title: 'President’s name', type: 'string' }),
    // Replaced: presidents' emails now live in the backoffice's Committee of Presidents contact list
    // (scripts/copy-presidents-to-contacts.mjs copied them). Hidden, not deleted, so any old data is kept.
    defineField({
      name: 'presidentEmail', title: 'President’s email (replaced)', type: 'string', hidden: true, readOnly: true,
      description: 'Replaced by the Committee of Presidents list in the backoffice (Contact lists). Edit presidents’ emails there.',
    }),
    defineField({ name: 'phone', type: 'string', description: 'More than one? Separate with “ / ”.' }),
    defineField({ name: 'email', type: 'string', validation: (r) => r.email() }),
    defineField({ name: 'whatsapp', title: 'WhatsApp link', type: 'url' }),
    defineField({ name: 'instagram', type: 'url' }),
    defineField({ name: 'facebook', type: 'url' }),
    defineField({ name: 'youtube', title: 'YouTube', type: 'url' }),
    defineField({ name: 'tiktok', title: 'TikTok', type: 'url' }),
    defineField({ name: 'x', title: 'X (Twitter)', type: 'url' }),
    defineField({ name: 'telegram', type: 'url' }),
    defineField({ name: 'website', type: 'url' }),
    imageWithAlt('logo', 'Logo'),
    imageWithAlt('image', 'Main photo', false),
    defineField({
      name: 'photos', title: 'More photos', type: 'array', options: { layout: 'grid' },
      description: 'Shown under "Photos" on the fellowship page.',
      of: [defineArrayMember({ type: 'image', options: { hotspot: true }, fields: [{ name: 'alt', type: 'string', title: 'Alt text / caption' }] })],
    }),
  ],
  preview: { select: { title: 'name', subtitle: 'shortName', media: 'logo' } },
});

/* ───────── Leader ───────── */
const leader = defineType({
  name: 'leader',
  title: 'Leader',
  type: 'document',
  icon: () => '🧑‍💼',
  fields: [
    defineField({ name: 'name', type: 'string', validation: (r) => r.required() }),
    defineField({ name: 'office', type: 'string', validation: (r) => r.required(), description: 'e.g. Household President, General Secretary, Choir Coordinator' }),
    defineField({ name: 'group', type: 'string', options: { list: [{ title: 'Household Executive', value: 'executive' }, { title: 'Unit coordinator', value: 'unit' }, { title: 'Staff adviser / patron', value: 'adviser' }], layout: 'radio' }, initialValue: 'executive' }),
    defineField({ name: 'order', type: 'number', description: 'Sort order (1 = President).', initialValue: 10 }),
    defineField({ name: 'department', type: 'string' }),
    defineField({ name: 'level', type: 'string', description: 'e.g. 500L' }),
    imageWithAlt('photo', 'Portrait (4:5)'),
    defineField({ name: 'quote', title: 'Short charge or quote (President)', type: 'text', rows: 3, validation: (r) => r.max(320) }),
  ],
  orderings: [{ title: 'Order', name: 'order', by: [{ field: 'order', direction: 'asc' }] }],
  preview: { select: { title: 'name', subtitle: 'office', media: 'photo' } },
});

/* ───────── Executive generations ─────────
   Every Household Executive since 1996/97 is a "generation" (the 29th serves 2026/2027). One document per
   generation, its officers inside it. Only names, offices, fellowships, photos and a short bio: never
   phone numbers or emails (the site is public). */
type GenCtx = { document?: { _id?: string; number?: number; isCurrent?: boolean }; getClient: (o: { apiVersion: string }) => { fetch: (q: string, p: Record<string, unknown>) => Promise<unknown> } };
const otherIds = (id = '') => { const base = id.replace(/^drafts\./, ''); return [base, `drafts.${base}`]; };

const executiveMember = defineArrayMember({
  name: 'executiveMember',
  title: 'Officer',
  type: 'object',
  fields: [
    defineField({ name: 'office', type: 'string', validation: (r) => r.required(), description: 'As in the Office order list, e.g. President, General Secretary, Choir Coordinator.' }),
    defineField({ name: 'fullName', title: 'Full name', type: 'string', validation: (r) => r.required() }),
    defineField({ name: 'fellowship', type: 'string', description: 'Optional. The constituent fellowship they came from, e.g. SUCF.' }),
    imageWithAlt('photo', 'Photo (optional, portrait 4:5)'),
    defineField({ name: 'shortBio', title: 'Short bio (optional)', type: 'text', rows: 3, validation: (r) => r.max(300) }),
  ],
  preview: { select: { title: 'fullName', subtitle: 'office', media: 'photo' } },
});


/* ───────── Join JCCF guide (singleton) ─────────
   /join-jccf: how a fellowship registers with the Household. Seeded from the constitution (npm run seed:join).
   Fields in the "To fill in" group aren't in the constitution: the site hides each until it has text. */
const simpleText = (name: string, title: string, description?: string, group?: string) => defineField({
  name, title, type: 'array', group, description,
  of: [defineArrayMember({
    type: 'block',
    styles: [{ title: 'Normal', value: 'normal' }],
    lists: [{ title: 'Bullet', value: 'bullet' }, { title: 'Numbered', value: 'number' }],
    marks: {
      decorators: [{ title: 'Bold', value: 'strong' }, { title: 'Italic', value: 'em' }],
      annotations: [{ name: 'link', type: 'object', title: 'Link', fields: [{ name: 'href', type: 'url', title: 'URL', validation: (r: Rule) => r.uri({ scheme: ['http', 'https', 'mailto', 'tel'], allowRelative: true }) }] }],
    },
  })],
});

const joinGuide = defineType({
  name: 'joinGuide',
  title: 'Join JCCF guide',
  type: 'document',
  icon: () => '🤝',
  groups: [{ name: 'guide', title: 'Guide', default: true }, { name: 'fill', title: 'To fill in (hidden until filled)' }],
  fields: [
    defineField({ name: 'intro', type: 'text', rows: 3, group: 'guide', validation: (r) => r.required() }),
    defineField({
      name: 'requirements', title: 'Who can apply', type: 'array', group: 'guide',
      of: [defineArrayMember({
        type: 'object', name: 'requirementGroup',
        fields: [
          defineField({ name: 'title', type: 'string', description: 'e.g. Your fellowship, Your pioneer leader', validation: (r) => r.required() }),
          defineField({ name: 'items', title: 'Requirements', type: 'array', of: [{ type: 'string' }] }),
        ],
        preview: { select: { title: 'title', items: 'items' }, prepare: ({ title, items }: { title?: string; items?: string[] }) => ({ title, subtitle: `${items?.length ?? 0} requirements` }) },
      })],
    }),
    defineField({ name: 'timing', title: 'When registration runs (one line)', type: 'string', group: 'guide' }),
    defineField({
      name: 'steps', type: 'array', group: 'guide', description: 'In order. Shown as a numbered list.',
      of: [defineArrayMember({
        type: 'object', name: 'joinStep',
        fields: [
          defineField({ name: 'title', type: 'string', validation: (r) => r.required() }),
          simpleText('body', 'Body'),
          defineField({ name: 'illustration', type: 'string', options: { list: ILLUSTRATIONS.map((v) => ({ value: v, title: ILLUSTRATION_LABELS[v] })) }, initialValue: 'checklist', validation: (r) => r.required() }),
          defineField({ name: 'documents', title: 'Documents for this step (optional)', type: 'array', of: [{ type: 'string' }], description: 'They also appear in the “What you’ll need” checklist.' }),
        ],
        preview: { select: { title: 'title', subtitle: 'illustration' } },
      })],
    }),
    defineField({
      name: 'faq', title: 'Questions', type: 'array', group: 'guide',
      of: [defineArrayMember({
        type: 'object', name: 'faqItem',
        fields: [
          defineField({ name: 'question', type: 'string', validation: (r) => r.required() }),
          defineField({ name: 'answer', type: 'text', rows: 4, validation: (r) => r.required() }),
        ],
        preview: { select: { title: 'question', subtitle: 'answer' } },
      })],
    }),
    defineField({ name: 'applicationWindow', title: 'This semester’s registration dates', type: 'text', rows: 2, group: 'fill', description: 'Not in the constitution. e.g. when forms are collected this semester. Hidden on the site while empty.' }),
    defineField({ name: 'whereToApply', title: 'Where to hand in the application letter', type: 'text', rows: 2, group: 'fill', description: 'Not in the constitution. Hidden on the site while empty.' }),
    simpleText('universityRegistration', 'Registering with the University each year', 'Not in the constitution: how a fellowship registers or renews with FUTA management, and what it submits. Hidden on the site while empty.', 'fill'),
    simpleText('renewal', 'Renewing JCCF registration each tenure', 'The constitution says members renew every tenure but not how. Hidden on the site while empty.', 'fill'),
  ],
  preview: { prepare: () => ({ title: 'Join JCCF guide' }) },
});

/* ───────── Unit ───────── */
const unit = defineType({
  name: 'unit',
  title: 'Unit',
  type: 'document',
  icon: () => '🎶',
  fields: [
    defineField({ name: 'name', type: 'string', validation: (r) => r.required() }),
    defineField({ name: 'summary', type: 'text', rows: 2 }),
    defineField({ name: 'icon', type: 'string', description: 'Material Symbols name, e.g. mic, campaign, handshake', initialValue: 'groups' }),
  ],
});

/* ───────── Sermon ─────────
   Video stays on YouTube (embedded). Audio is an MP3 on Cloudinary today (folder sermons/audio, 64 kbps mono),
   and older files may move to the Internet Archive later, so audioUrl takes any https link. */
const sermon = defineType({
  name: 'sermon',
  title: 'Sermon',
  type: 'document',
  icon: () => '🎙️',
  fields: [
    defineField({ name: 'title', type: 'string', validation: (r) => r.required() }),
    slugField(),
    defineField({ name: 'date', title: 'Date added', type: 'date', description: 'When it was uploaded. Shown only when there is no date preached and no programme.', validation: (r) => r.required() }),
    defineField({ name: 'datePreached', title: 'Date preached', type: 'date', description: 'Optional. When it was preached, e.g. at Teaching Week 2023. Shown on the site and used to sort sermons.' }),
    defineField({ name: 'preacher', title: 'Minister', type: 'string', description: 'e.g. A. B. Name' }),
    defineField({ name: 'ministerTitle', title: 'Minister’s title', type: 'string', description: 'e.g. Pastor, Rev., Dr' }),
    defineField({ name: 'dayNumber', title: 'Day of the programme', type: 'number', description: 'For Prayer & Prophetic Week and Teaching Week: which day it was preached.' }),
    defineField({ name: 'slotKey', title: 'Slot', type: 'string', hidden: true, description: 'Which of the programme’s sermon slots this fills.' }),
    defineField({ name: 'telegramUrl', title: 'Telegram link', type: 'url', description: 'e.g. https://t.me/jccffuta/123. Shown as “Listen on Telegram”.', validation: (r) => r.uri({ scheme: ['https'] }) }),
    defineField({ name: 'series', type: 'string', description: 'Optional, e.g. Prayer and Prophetic Week 2026' }),
    defineField({ name: 'programme', title: 'Programme', type: 'reference', to: [{ type: 'programme' }], description: 'Optional: the programme this was preached at.' }),
    defineField({ name: 'scripture', type: 'string', description: 'Optional, e.g. Ephesians 4:11–13' }),
    defineField({ name: 'summary', title: 'Short summary', type: 'text', rows: 3, description: 'Optional. One or two sentences for the sermon page and link previews.', validation: (r) => r.max(300) }),
    defineField({
      name: 'youtubeId',
      title: 'YouTube video ID',
      type: 'string',
      description: 'Needed for a video sermon. The 11 characters after v= in the YouTube link (or after youtu.be/).',
      validation: (r) => r.custom((v?: string) => !v || /^[\w-]{11}$/.test(v) || 'A YouTube ID is 11 letters, numbers, - or _. Copy only the part after v=.'),
    }),
    defineField({
      name: 'audioUrl',
      title: 'Audio (MP3) link',
      type: 'url',
      description: 'Easiest: upload the MP3 in the backoffice (Sermons), which fills this in. Or paste any https link.',
      validation: (r) => r.uri({ scheme: ['https'] }).error('Use an https:// link.'),
    }),
    defineField({ name: 'audioSizeMb', title: 'Audio file size (MB)', type: 'number', description: 'Optional. Shown next to “Download MP3” so people know before using their data.', validation: (r) => r.positive().max(500) }),
    defineField({ name: 'durationSec', title: 'Length (seconds)', type: 'number', description: 'Filled in by the backoffice upload. Shown as 52:10.', validation: (r) => r.positive().integer() }),
    imageWithAlt('thumbnail', 'Thumbnail (16:9)'),
    telegramPostField,
    defineField({ name: 'notes', title: 'Sermon notes', type: 'text', rows: 10, description: 'Optional. Leave a blank line between paragraphs.' }),
  ],
  validation: (r) => r.custom((doc) =>
    !doc || doc.youtubeId || doc.audioUrl || doc.telegramUrl ? true : 'Add a YouTube video ID, an audio link or a Telegram link.'),
  orderings: [{ title: 'Newest first', name: 'dateDesc', by: [{ field: 'datePreached', direction: 'desc' }, { field: 'date', direction: 'desc' }] }],
  preview: { select: { title: 'title', subtitle: 'date' } },
});

/* ───────── Gallery ───────── */
const galleryAlbum = defineType({
  name: 'galleryAlbum',
  title: 'Gallery album',
  type: 'document',
  icon: () => '🖼️',
  fields: [
    defineField({ name: 'title', type: 'string', validation: (r) => r.required() }),
    slugField(),
    defineField({ name: 'date', type: 'date', validation: (r) => r.required() }),
    imageWithAlt('cover', 'Cover'),
    defineField({
      name: 'images', type: 'array', options: { layout: 'grid' },
      of: [defineArrayMember({ type: 'image', options: { hotspot: true }, fields: [{ name: 'alt', type: 'string', title: 'Alt text / caption', validation: (r: Rule) => r.required() }] })],
    }),
    telegramPostField,
  ],
  preview: { select: { title: 'title', subtitle: 'date', media: 'cover' } },
});

/* ───────── Give settings (singleton; owners only — see README) ─────────
   The bank account shown on /give and in the Home give section. Giving is by bank transfer only. */
const giveSettings = defineType({
  name: 'giveSettings',
  title: 'Give settings',
  type: 'document',
  icon: () => '💳',
  fields: [
    defineField({ name: 'accountNumber', title: 'Account number', type: 'string', validation: (r) => r.required().regex(/^\d{10}$/, { name: 'NUBAN' }).error('A Nigerian account number has 10 digits.') }),
    defineField({ name: 'accountName', title: 'Account name', type: 'string', validation: (r) => r.required() }),
    defineField({ name: 'bankName', title: 'Bank', type: 'string', validation: (r) => r.required() }),
  ],
  preview: { prepare: () => ({ title: 'Give settings' }) },
});

/* ───────── Site settings (singleton) ───────── */
const siteSettings = defineType({
  name: 'siteSettings',
  title: 'Site settings',
  type: 'document',
  icon: () => '⚙️',
  groups: [{ name: 'live', title: 'Live', default: true }, { name: 'home', title: 'Home' }, { name: 'contact', title: 'Contact & social' }],
  fields: [
    defineField({ name: 'isLive', title: 'We are live', type: 'boolean', group: 'live', initialValue: false, description: 'Turn on when a service is streaming. Shows the live banner on every page. Turn off when it ends.' }),
    defineField({ name: 'liveVideoId', title: 'Live YouTube video ID', type: 'string', group: 'live', description: 'Optional. Without it, the button opens the channel’s live page.' }),
    defineField({ name: 'liveTitle', title: 'Live stream title', type: 'string', group: 'live' }),
    defineField({
      name: 'liveWindows', title: 'Programme times (for automatic live checks)', type: 'array', group: 'live',
      description: 'The site checks YouTube every 15 minutes only inside these windows (Nigeria time).',
      of: [defineArrayMember({ type: 'object', name: 'liveWindow', fields: [
        { name: 'day', type: 'string', options: { list: DAYS } },
        { name: 'start', type: 'string', description: '24-hour, e.g. 16:00', validation: (r: Rule) => r.regex(/^\d{2}:\d{2}$/) },
        { name: 'end', type: 'string', description: '24-hour, e.g. 20:00', validation: (r: Rule) => r.regex(/^\d{2}:\d{2}$/) },
      ], preview: { select: { title: 'day', s: 'start', e: 'end' }, prepare: ({ title, s, e }: { title?: string; s?: string; e?: string }) => ({ title: `${title} ${s}–${e}` }) } })],
    }),
    defineField({ name: 'featuredProgramme', title: 'Featured programme (countdown)', type: 'reference', to: [{ type: 'programme' }], group: 'home' }),
    defineField({ name: 'pinnedVideoId', title: 'Pinned YouTube video ID', type: 'string', group: 'home', description: 'Shown first among the latest sermons.' }),
    defineField({
      name: 'stats', type: 'array', group: 'home',
      of: [defineArrayMember({ type: 'object', name: 'stat', fields: [{ name: 'value', type: 'number' }, { name: 'suffix', type: 'string' }, { name: 'label', type: 'string' }, { name: 'note', type: 'string' }], preview: { select: { title: 'label', subtitle: 'value' } } })],
    }),
    defineField({
      name: 'instagramPosts', title: 'Instagram posts (fallback strip)', type: 'array', group: 'home',
      of: [defineArrayMember({ type: 'object', name: 'instagramPost', fields: [{ name: 'url', type: 'url', title: 'Post link' }, imageWithAlt('image', 'Image')], preview: { select: { title: 'url', media: 'image' } } })],
    }),
    defineField({ name: 'whatsappChannel', title: 'WhatsApp channel link', type: 'url', group: 'contact' }),
    defineField({ name: 'email', type: 'string', group: 'contact' }),
    defineField({ name: 'phone', type: 'string', group: 'contact' }),
    defineField({ name: 'address', title: 'Secretariat address', type: 'text', rows: 2, group: 'contact' }),
    defineField({ name: 'mapUrl', title: 'Map link', type: 'url', group: 'contact' }),
    defineField({
      name: 'socials',
      type: 'object',
      group: 'contact',
      fields: [{ name: 'instagram', type: 'url' }, { name: 'facebook', type: 'url' }, { name: 'telegram', type: 'url' }, { name: 'youtube', type: 'url' }, { name: 'whatsapp', type: 'url' }],
    }),
  ],
  preview: { prepare: () => ({ title: 'Site settings' }) },
});

export const schemaTypes = [siteSettings, giveSettings, programme, programmeType, sermon, post, fellowship, joinGuide, leader, unit, galleryAlbum];
export const SINGLETONS = ['siteSettings', 'giveSettings', 'joinGuide'];
