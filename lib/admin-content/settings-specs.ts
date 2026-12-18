/**
 * Settings → the one-of-a-kind documents (Sanity "singletons"): Website, Give page and Join guide. Each is
 * edited in the backoffice with Save draft, Preview and Publish (app/backoffice/settings/). Every field the
 * site reads is here, with plain labels. Only public information: the dataset is public, so nothing
 * private (members' emails or phones) ever goes in these documents.
 * Pure: the form (browser) and the save (server) share it.
 */
import { ILLUSTRATIONS, ILLUSTRATION_LABELS } from '../join/guide';
import { DAYS } from '../types';
import type { ContentSpec } from './specs';

export type SettingsSpec = ContentSpec & {
  /** The Sanity document's id (the draft is drafts.<id>) */
  docId: string;
  /** Where Preview opens */
  previewPath: string;
};

const opts = (list: readonly string[], label: (v: string) => string = (v) => v) => list.map((v) => ({ value: v, title: label(v) }));

export const SETTINGS: Record<string, SettingsSpec> = {
  site: {
    key: 'site', docId: 'siteSettings', type: 'siteSettings', label: 'Website settings', plural: 'Website settings',
    intro: 'The live banner, the Home page’s featured programme and numbers, and the contact details and social links in the footer and on the Contact page.',
    match: 'name', titleField: 'liveTitle', order: '_id asc', previewPath: '/',
    fields: [
      { name: 'isLive', label: 'We are live: show the live banner on every page', kind: 'boolean', section: 'Live' },
      { name: 'liveTitle', label: 'Live stream title', kind: 'text', half: true, hint: 'e.g. Sunday Service' },
      { name: 'liveVideoId', label: 'Live YouTube link', kind: 'youtube', half: true, hint: 'Optional. Without it, the button opens the channel’s live page.' },
      {
        name: 'liveWindows', label: 'Programme times (for the automatic live check)', kind: 'group', itemType: 'liveWindow', itemLabel: 'time',
        hint: 'The site checks YouTube every 15 minutes, only inside these times (Nigeria time).',
        fields: [
          { name: 'day', label: 'Day', kind: 'select', options: opts(DAYS), required: true },
          { name: 'start', label: 'From', kind: 'time', required: true },
          { name: 'end', label: 'To', kind: 'time', required: true },
        ],
      },
      { name: 'featuredProgramme', label: 'Featured programme (countdown on the Home page)', kind: 'ref', refType: 'programme', section: 'Home page', hint: 'Empty: the next programme is shown.' },
      { name: 'pinnedVideoId', label: 'Pinned sermon video (YouTube link)', kind: 'youtube', hint: 'Shown first among the latest sermons.' },
      {
        name: 'stats', label: 'Numbers', kind: 'group', itemType: 'stat', itemLabel: 'number',
        hint: 'The counted-up numbers on the Home page, e.g. 60 + Fellowships.',
        fields: [
          { name: 'value', label: 'Number', kind: 'number', required: true },
          { name: 'suffix', label: 'After the number', kind: 'text', hint: 'e.g. + or k' },
          { name: 'label', label: 'What it counts', kind: 'text', required: true },
          { name: 'note', label: 'Small print', kind: 'text' },
        ],
      },
      {
        name: 'instagramPosts', label: 'Instagram posts (shown when Instagram can’t be reached)', kind: 'group', itemType: 'instagramPost', itemLabel: 'post',
        fields: [
          { name: 'url', label: 'Post link', kind: 'url', required: true },
          { name: 'image', label: 'Picture', kind: 'image', required: true },
        ],
      },
      { name: 'whatsappChannel', label: 'WhatsApp channel link', kind: 'url', section: 'Contact and social links' },
      { name: 'email', label: 'Fellowship email address', kind: 'text', half: true, hint: 'The public address on the Contact page.' },
      { name: 'phone', label: 'Fellowship phone number', kind: 'text', half: true, hint: 'The public number on the Contact page.' },
      { name: 'address', label: 'Secretariat address', kind: 'textarea' },
      { name: 'mapUrl', label: 'Map link', kind: 'url' },
      { name: 'socials.instagram', label: 'Instagram', kind: 'url', half: true },
      { name: 'socials.facebook', label: 'Facebook', kind: 'url', half: true },
      { name: 'socials.telegram', label: 'Telegram', kind: 'url', half: true },
      { name: 'socials.youtube', label: 'YouTube', kind: 'url', half: true },
      { name: 'socials.whatsapp', label: 'WhatsApp', kind: 'url', half: true },
    ],
  },
  give: {
    key: 'give', docId: 'giveSettings', type: 'giveSettings', label: 'Give page', plural: 'Give page',
    intro: 'The bank account on the Give page and in the Home page’s give section. Giving is by bank transfer only.',
    match: 'name', titleField: 'accountName', order: '_id asc', previewPath: '/give',
    fields: [
      { name: 'accountNumber', label: 'Account number', kind: 'text', required: true, half: true, pattern: { re: '^\\d{10}$', message: 'a Nigerian account number has 10 digits.' } },
      { name: 'bankName', label: 'Bank', kind: 'text', required: true, half: true },
      { name: 'accountName', label: 'Account name', kind: 'text', required: true },
    ],
  },
  join: {
    key: 'join', docId: 'joinGuide', type: 'joinGuide', label: 'Join guide', plural: 'Join guide',
    intro: 'The “Join JCCF” page: how a fellowship registers with the Household.',
    match: 'name', titleField: 'intro', order: '_id asc', previewPath: '/join',
    fields: [
      { name: 'intro', label: 'Introduction', kind: 'textarea', required: true, section: 'The guide' },
      {
        name: 'requirements', label: 'Who can apply', kind: 'group', itemType: 'requirementGroup', itemLabel: 'group',
        fields: [
          { name: 'title', label: 'Heading', kind: 'text', required: true, hint: 'e.g. Your fellowship' },
          { name: 'items', label: 'Requirements', kind: 'list', hint: 'One per line.' },
        ],
      },
      { name: 'timing', label: 'When registration runs (one line)', kind: 'text' },
      {
        name: 'steps', label: 'Steps', kind: 'group', itemType: 'joinStep', itemLabel: 'step', hint: 'In order. Shown as a numbered list.',
        fields: [
          { name: 'title', label: 'Title', kind: 'text', required: true },
          { name: 'body', label: 'What happens', kind: 'body', simple: true },
          { name: 'illustration', label: 'Picture', kind: 'select', required: true, options: opts(ILLUSTRATIONS, (v) => ILLUSTRATION_LABELS[v as keyof typeof ILLUSTRATION_LABELS]) },
          { name: 'documents', label: 'Documents for this step', kind: 'list', hint: 'Optional, one per line. They also appear in the “What you’ll need” checklist.' },
        ],
      },
      {
        name: 'faq', label: 'Questions', kind: 'group', itemType: 'faqItem', itemLabel: 'question',
        fields: [
          { name: 'question', label: 'Question', kind: 'text', required: true },
          { name: 'answer', label: 'Answer', kind: 'textarea', required: true },
        ],
      },
      { name: 'applicationWindow', label: 'This semester’s registration dates', kind: 'textarea', section: 'Shown only once filled in', hint: 'e.g. when forms are collected this semester.' },
      { name: 'whereToApply', label: 'Where to hand in the application letter', kind: 'textarea' },
      { name: 'universityRegistration', label: 'Registering with the University each year', kind: 'body', simple: true, hint: 'How a fellowship registers or renews with FUTA management, and what it submits.' },
      { name: 'renewal', label: 'Renewing JCCF registration each tenure', kind: 'body', simple: true },
    ],
  },
};

export const settingsFor = (key: string): SettingsSpec | null => (Object.hasOwn(SETTINGS, key) ? SETTINGS[key] : null);
