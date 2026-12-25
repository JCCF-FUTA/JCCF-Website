import { HOLIDAY_COPY, NEW_YEAR_COPY } from '@/lib/automations/copy';
import { lagosDayOf } from '@/lib/automations/dates';
import type { EmailTemplateKey } from './variables';

const currentLagosYear = Number(lagosDayOf().slice(0, 4));

export const EMAIL_TEMPLATES: { key: EmailTemplateKey; name: string; subject: string; text: string }[] = [
  { key: 'opportunities_digest', name: 'Opportunities digest', subject: 'Opportunity updates for JCCF FUTA', text: '{{count_changed}} opportunities changed.\n\n{{list_items}}\n\nReview them: {{review_link}}' },
  { key: 'exec_alert_prayer', name: 'Prayer request alert', subject: 'New prayer request', text: 'A new prayer request has come in. Read it signed in: {{review_link}}' },
  { key: 'exec_alert_counselling', name: 'Counselling alert', subject: 'New counselling request from {{sender_name}}', text: '{{sender_name}} has sent a counselling request. Open the admin to read it and reach out.\n\n{{review_link}}' },
  { key: 'exec_alert_report', name: 'Report alert', subject: 'New report from {{sender_name}}', text: '{{sender_name}} has sent a report. Open the admin to read it and follow up.\n\n{{review_link}}' },
  { key: 'subscriber_confirm', name: 'Newsletter subscription confirmation', subject: 'You’re subscribed to the JCCF FUTA newsletter', text: 'Thanks for subscribing, {{first_name}}.\n\nWe’ll email you about programmes and news from the JCCF FUTA Household. Every newsletter has an unsubscribe link: {{unsubscribe_link}}\n\nUpcoming programmes: {{programme_link}}' },
  { key: 'contact_reply', name: 'Contact form reply', subject: 'Thanks for writing to JCCF FUTA', text: 'Hello {{first_name}}, thanks for writing to JCCF FUTA. We’ve received your message and will get back to you soon.\n\nJCCF FUTA Household' },
  { key: 'testimony_received', name: 'Testimony received alert', subject: 'A new testimony is waiting for approval', text: 'A testimony from {{first_name}} is waiting for approval. Review it in the back office.' },
  { key: 'testimony_approved', name: 'Testimony approved', subject: 'Your testimony is on the JCCF FUTA website', text: 'Hello {{first_name}}, your testimony has been approved and is now on the site. Programme: {{programme}}' },
  { key: 'holiday_christmas', name: 'Christmas greeting', subject: HOLIDAY_COPY.christmas.subject, text: HOLIDAY_COPY.christmas.line },
  { key: 'holiday_boxingday', name: 'Boxing Day greeting', subject: HOLIDAY_COPY['boxing-day'].subject, text: HOLIDAY_COPY['boxing-day'].line },
  { key: 'holiday_newyear', name: 'New Year greeting', subject: NEW_YEAR_COPY(currentLagosYear).subject, text: NEW_YEAR_COPY(currentLagosYear).line },
  { key: 'birthday_greeting', name: 'Birthday greeting', subject: 'Happy birthday from JCCF FUTA', text: 'Happy birthday, {{first_name}}. We thank God for your life and pray for the year ahead.' },
  { key: 'home_birthday_banner', name: 'Home birthday banner', subject: 'Happy birthday', text: 'Happy birthday, {{first_name}}! Today, {{date_without_year}}, we thank God for your life and pray that He blesses the year ahead.' },
];

export const templateDefaults = (key: string) => EMAIL_TEMPLATES.find((t) => t.key === key);

export const EMAIL_TEMPLATE_DETAILS = {
  opportunities_digest: { when: 'Daily at 07:00 Lagos time when opportunities need review', audience: 'Executives of the current generation' },
  exec_alert_prayer: { when: 'When a prayer request is submitted', audience: 'Executives of the current generation' },
  exec_alert_counselling: { when: 'When a counselling request is submitted', audience: 'Executives of the current generation' },
  exec_alert_report: { when: 'When a report is submitted', audience: 'Executives of the current generation' },
  subscriber_confirm: { when: 'Immediately after newsletter sign-up', audience: 'The person who signed up' },
  contact_reply: { when: 'After a contact form is submitted', audience: 'The person who sent the contact form' },
  testimony_received: { when: 'When a testimony is submitted', audience: 'Executives of the current generation' },
  testimony_approved: { when: 'When an executive approves a testimony', audience: 'The person who submitted the testimony' },
  holiday_christmas: { when: 'Every 25 December at 08:00 Lagos time', audience: 'Subscribers, executives, holiday contact lists, advisers and patrons' },
  holiday_boxingday: { when: 'Every 26 December at 08:00 Lagos time', audience: 'Active newsletter subscribers' },
  holiday_newyear: { when: 'Every 1 January at 08:00 Lagos time', audience: 'Subscribers, executives, holiday contact lists, advisers and patrons' },
  birthday_greeting: { when: 'On the person’s birthday at 07:00 Lagos time', audience: 'The person whose birthday it is' },
  home_birthday_banner: { when: 'On the person’s birthday, shown on the home page', audience: 'Visitors to the public home page' },
} as const satisfies Record<EmailTemplateKey, { when: string; audience: string }>;
