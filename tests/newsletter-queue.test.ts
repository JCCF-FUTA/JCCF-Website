import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sendSplitting } from '@/lib/newsletter/queue';

test('a campaign whose status is no longer sending never reaches Brevo', async () => {
  let checks = 0;
  const result = await sendSplitting(
    { subject: 'Hello', html: '<p>Hello</p>', text: 'Hello', templateKey: 'newsletter:campaign-test' },
    [{
      id: 8, campaign_id: 'campaign-test', email: 'test@example.com', name: 'Test',
      reason: 'subscribed', unsubscribe_token: 'token',
    }],
    (row) => ({ email: row.email, params: {} }),
    async () => {
      checks += 1;
      return { allowed: false, stopStatus: 'cancelled', error: 'Campaign status is cancelled; the sender stopped.' };
    },
  );
  assert.equal(checks, 1);
  assert.equal(result.stopped, true);
  assert.equal(result.stopStatus, 'cancelled');
  assert.equal(result.failed[0].id, 8);
  assert.match(result.error ?? '', /cancelled/);
});
