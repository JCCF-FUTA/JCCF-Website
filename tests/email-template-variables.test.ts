import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fillEmailTemplate, validateEmailTemplate } from '@/lib/email-templates/variables';

test('email template variables are limited to the key and declared list', () => {
  assert.deepEqual(validateEmailTemplate('exec_alert_prayer', 'Request from {{sender_name}}. Review: {{review_link}}', ['sender_name', 'review_link']), {
    ok: true, variables: ['sender_name', 'review_link'],
  });
  assert.equal(validateEmailTemplate('exec_alert_prayer', '{{prayer_text}}', ['prayer_text']).ok, false);
  assert.equal(validateEmailTemplate('unknown', '{{first_name}}', ['first_name']).ok, false);
  assert.equal(fillEmailTemplate('Hello {{first_name}}', { first_name: 'Ada' }), 'Hello Ada');
});
