import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { POST as unsubscribeRoute } from '@/app/api/unsubscribe/route';
import { GET as brevoHealth, POST as brevoWebhook } from '@/app/api/webhooks/brevo/route';
import { resolveAudience } from '@/lib/newsletter/audience';
import { normaliseDraft } from '@/lib/newsletter/content';
import { freshDb } from './helpers/db';
import { fakeSupabase } from './helpers/fake-supabase';

// Unsubscribing, subscribing again, Brevo's webhook and picking who a send goes to, end to end against
// the migrations (the server's secret-key client is the fake, run as the table owner).
const WEBHOOK_TOKEN = 'test-only-webhook-token';
process.env.BREVO_WEBHOOK_SECRET = WEBHOOK_TOKEN;
for (const k of ['BREVO_API_KEY', 'BREVO_LIST_ID', 'TURNSTILE_SECRET_KEY']) delete process.env[k];

let db: Awaited<ReturnType<typeof freshDb>>;
let sb: ReturnType<typeof fakeSupabase>;
let campaign: string;
before(async () => {
  db = await freshDb();
  sb = fakeSupabase(db);
  (globalThis as { __testSupabase?: unknown }).__testSupabase = sb;
  await db.exec(`
    insert into newsletter_subscribers (email, name, status) values
      ('reader@example.com', 'Ruth Reader', 'active'), ('bounce@example.com', null, 'bounced'), ('quit@example.com', null, 'unsubscribed');
    insert into contacts (full_name, email) values
      ('Paul President', 'pres@example.com'), ('Bola Bounce', 'bounce@example.com'), ('Quinn Quit', 'quit@example.com'), ('No Email', null);
    insert into contact_list_members (contact_id, list_id, is_current)
      select c.id, l.id, true from contacts c, contact_lists l where l.slug = 'committee-of-presidents';
    insert into campaigns (subject, status, sent_started_at) values ('Handover service', 'sending', now());
  `);
  campaign = (await db.query<{ id: string }>(`select id from campaigns`)).rows[0].id;
});

const audience = normaliseDraft({ audience: { subscribers: true, contactLists: [{ slug: 'committee-of-presidents' }] } }).audience;
const tokenOf = async (email: string) =>
  (await db.query<{ unsubscribe_token: string }>(`select unsubscribe_token from newsletter_subscribers where email = $1`, [email])).rows[0].unsubscribe_token;
const subscriber = async (email: string) =>
  (await db.query<{ status: string; on_newsletter: boolean }>(`select status, on_newsletter from newsletter_subscribers where email = $1`, [email])).rows[0];
const contactUnsubscribed = async (email: string) =>
  (await db.query<{ unsubscribed_at: string | null }>(`select unsubscribed_at from contacts where email = $1`, [email])).rows[0].unsubscribed_at !== null;
const post = (route: (r: Request) => Promise<Response>, url: string, body: BodyInit) => route(new Request(url, { method: 'POST', body }));

test('a send picks subscribers and contact-list people, skipping the unsubscribed and bounced; the queue claims them', async () => {
  const tally = { duplicates: 0, unsubscribed: 0, bounced: 0 };
  const people = await resolveAudience(sb, audience, { commit: true, createdBy: 'exec@example.com', tally });
  assert.deepEqual(people.map((p) => `${p.email} ${p.reason}`).sort(), ['pres@example.com president', 'reader@example.com subscribed']);
  assert.deepEqual(tally, { duplicates: 0, unsubscribed: 1, bounced: 1 });
  // The contact-list person now has a subscriber row (not on the newsletter) with their own unsubscribe link.
  assert.deepEqual(await subscriber('pres@example.com'), { status: 'active', on_newsletter: false });

  await sb.from('campaign_recipients').insert(people.map((p) => ({ campaign_id: campaign, email: p.email, name: p.name, subscriber_id: p.subscriber_id, reason: p.reason })));
  const { data, error } = await sb.rpc('newsletter_claim_batch', { p_cap: 100, p_max: 50 });
  assert.equal(error, null);
  const claimed = data as { email: string; unsubscribe_token: string | null }[];
  assert.deepEqual(claimed.map((r) => r.email).sort(), ['pres@example.com', 'reader@example.com']);
  assert.ok(claimed.every((r) => r.unsubscribe_token));
  await db.query(`update campaign_recipients set status = 'sent', brevo_message_id = '<m-' || id || '>'`);
});

test('one-click unsubscribe from a subscriber’s email', async () => {
  const res = await post(unsubscribeRoute, `http://localhost/api/unsubscribe?t=${await tokenOf('reader@example.com')}`, new URLSearchParams({ 'List-Unsubscribe': 'One-Click' }));
  assert.equal(res.status, 200);
  assert.equal((await subscriber('reader@example.com')).status, 'unsubscribed');
});

test('one-click unsubscribe from a contact-list email marks the contact too, so the lists skip them', async () => {
  const res = await post(unsubscribeRoute, `http://localhost/api/unsubscribe?t=${await tokenOf('pres@example.com')}`, new URLSearchParams({ 'List-Unsubscribe': 'One-Click' }));
  assert.equal(res.status, 200);
  assert.equal((await subscriber('pres@example.com')).status, 'unsubscribed');
  assert.equal(await contactUnsubscribed('pres@example.com'), true);
  assert.deepEqual(await resolveAudience(sb, audience), []);
});

test('"Subscribe again" undoes it, on the contact lists as well', async () => {
  const res = await post(unsubscribeRoute, `http://localhost/api/unsubscribe?t=${await tokenOf('pres@example.com')}`, new URLSearchParams({ from: 'page', action: 'resubscribe' }));
  assert.equal(res.status, 303);
  assert.match(res.headers.get('location') ?? '', /resubscribed=1/);
  assert.equal((await subscriber('pres@example.com')).status, 'active');
  assert.equal(await contactUnsubscribed('pres@example.com'), false);
  assert.deepEqual((await resolveAudience(sb, audience)).map((p) => p.email), ['pres@example.com']);
});

test('the Brevo webhook records events and an unsubscribe reaches the contact lists', async () => {
  const id = async (email: string) => (await db.query<{ id: number }>(`select id from campaign_recipients where email = $1`, [email])).rows[0].id;
  const events = [
    { event: 'delivered', email: 'reader@example.com', 'message-id': `m-${await id('reader@example.com')}`, ts_event: 1765000000, tags: [`campaign:${campaign}`] },
    { event: 'unsubscribed', email: 'PRES@example.com', tags: [`campaign:${campaign}`], ts_event: 1765000100 },
  ];
  const res = await post(brevoWebhook, `http://localhost/api/webhooks/brevo?token=${WEBHOOK_TOKEN}`, JSON.stringify(events));
  assert.equal(res.status, 200);
  const { rows } = await db.query<{ event: string; recipient_id: number | null }>(`select event, recipient_id from email_events order by id`);
  assert.deepEqual(rows.map((r) => r.event), ['delivered', 'unsubscribed']);
  assert.ok(rows.every((r) => r.recipient_id));
  assert.notEqual((await db.query<{ delivered_at: string | null }>(`select delivered_at from campaign_recipients where email = 'reader@example.com'`)).rows[0].delivered_at, null);
  assert.equal((await subscriber('pres@example.com')).status, 'unsubscribed');
  assert.equal(await contactUnsubscribed('pres@example.com'), true);

  const bad = await post(brevoWebhook, 'http://localhost/api/webhooks/brevo?token=wrong-token-value', '[]');
  assert.equal(bad.status, 401);
});

test('the webhook token also works as a Bearer header, and with "+" turned into a space by the URL', async () => {
  const bearer = await brevoWebhook(new Request('http://localhost/api/webhooks/brevo', { method: 'POST', body: '[]', headers: { authorization: `Bearer ${WEBHOOK_TOKEN}` } }));
  assert.equal(bearer.status, 200);
  process.env.BREVO_WEBHOOK_SECRET = 'ab+cd/ef==';
  try {
    // Pasted into Brevo unencoded: the "+" arrives as a space.
    assert.equal((await post(brevoWebhook, 'http://localhost/api/webhooks/brevo?token=ab+cd/ef==', '[]')).status, 200);
    assert.equal((await post(brevoWebhook, 'http://localhost/api/webhooks/brevo?token=ab%2Bcd%2Fef%3D%3D', '[]')).status, 200);
    assert.equal((await post(brevoWebhook, 'http://localhost/api/webhooks/brevo?token=ab-cd/ef==', '[]')).status, 401);
  } finally {
    process.env.BREVO_WEBHOOK_SECRET = WEBHOOK_TOKEN;
  }
});

test('the health check needs the token, reports the last event and shows no addresses', async () => {
  assert.equal((await brevoHealth(new Request('http://localhost/api/webhooks/brevo'))).status, 401);
  const res = await brevoHealth(new Request(`http://localhost/api/webhooks/brevo?token=${WEBHOOK_TOKEN}`));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.eventsStored, 2);
  assert.equal(body.lastEvent.event, 'unsubscribed');
  assert.doesNotMatch(JSON.stringify(body), /@/);
});

test('none of it put an email address in a request URL', () => {
  assert.ok(sb.requests.length > 10);
  for (const r of sb.requests) assert.doesNotMatch(r.url, /@|%40/, r.url);
});
