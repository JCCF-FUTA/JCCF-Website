/**
 * npm run test:brevo-webhook → sends ONE fake "delivered" event to the live webhook, then reads the
 * health check back, so you can see the whole path (Brevo → site → database) works.
 *   npm run test:brevo-webhook -- --url=https://preview-xyz.vercel.app   (another deployment)
 *
 * What it can't touch: the event is tagged "test", has a made-up message id and goes to
 * webhook-test@example.com, so the database can't match it to any campaign or person. It is stored as
 * one "unmatched" row in email_events and changes no counts, statuses or lists.
 *
 * Needs BREVO_WEBHOOK_SECRET, from .env.local or the shell. It must be the same value as in Vercel.
 * The secret is sent in a header and is never printed.
 */
const secret = process.env.BREVO_WEBHOOK_SECRET;
if (!secret) {
  console.error('BREVO_WEBHOOK_SECRET is not set. Add it to .env.local (the same value as in Vercel) and run again.');
  process.exit(1);
}
const base = (process.argv.find((a) => a.startsWith('--url='))?.slice(6) ?? 'https://www.jccffuta.org').replace(/\/+$/, '');
const endpoint = `${base}/api/webhooks/brevo`;
const auth = { authorization: `Bearer ${secret}` };
const now = Math.floor(Date.now() / 1000);

const event = {
  event: 'delivered',
  email: 'webhook-test@example.com',
  'message-id': `webhook-test-${now}@jccffuta.org`,
  ts_event: now,
  subject: 'Webhook test',
  tags: ['test'],
};

const post = await fetch(endpoint, { method: 'POST', redirect: 'manual', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify(event) });
console.log(`POST ${endpoint} → ${post.status} ${(await post.text()).slice(0, 200)}`);
if (post.status >= 300 && post.status < 400) console.log(`Redirected to ${post.headers.get('location')}. Use the www address: Brevo doesn't follow redirects.`);
if (post.status === 401) console.log('The secret here is not the one in Vercel (or Vercel was not redeployed after it changed).');

const health = await fetch(endpoint, { headers: auth, redirect: 'manual' });
console.log(`GET  ${endpoint} → ${health.status} ${(await health.text()).slice(0, 400)}`);
process.exit(post.ok && health.ok ? 0 : 1);
