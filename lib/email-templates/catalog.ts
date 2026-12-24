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
