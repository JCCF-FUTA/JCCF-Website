import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emailTemplateText, fillEmailTemplate, validateEmailTemplate } from '@/lib/email-templates/variables';

test('email template variables are limited to the key and declared list', () => {
  assert.deepEqual(validateEmailTemplate('exec_alert_prayer', 'Request from {{sender_name}}. Review: {{review_link}}', ['sender_name', 'review_link']), {
    ok: true, variables: ['sender_name', 'review_link'],
  });
  assert.equal(validateEmailTemplate('exec_alert_prayer', '{{prayer_text}}', ['prayer_text']).ok, false);
  assert.equal(validateEmailTemplate('unknown', '{{first_name}}', ['first_name']).ok, false);
  assert.equal(fillEmailTemplate('Hello {{first_name}}', { first_name: 'Ada' }), 'Hello Ada');
  assert.equal(fillEmailTemplate('Dear {{first_name}},', {}), 'Dear Friend,');
  assert.equal(fillEmailTemplate('For {{fellowship_name}}', {}), 'For {{fellowship_name}}');
  assert.equal(validateEmailTemplate('birthday_greeting', 'Hello {{first_name}}', ['first_name']).ok, true);
  const blockBody = { doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello {{sender_name}}' }] }, { type: 'paragraph', content: [{ type: 'text', text: '{{prayer_text}}' }] }] } };
  assert.equal(emailTemplateText(blockBody), 'Hello {{sender_name}}\n{{prayer_text}}');
  assert.equal(validateEmailTemplate('exec_alert_prayer', emailTemplateText(blockBody), ['sender_name', 'review_link']).ok, false);
});
