import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { POST } from '@/app/api/newsletter/route';
import { afterTasks, freshDb } from './helpers/db';
import { fakeSupabase } from './helpers/fake-supabase';

// The public sign-up form (POST /api/newsletter). No Turnstile, Brevo or Resend keys: those steps are skipped.
for (const k of ['TURNSTILE_SECRET_KEY', 'BREVO_API_KEY', 'BREVO_LIST_ID', 'RESEND_API_KEY', 'RESEND_FROM']) delete process.env[k];

let db: Awaited<ReturnType<typeof freshDb>>;
before(async () => {
  db = await freshDb();
  (globalThis as { __testSupabase?: unknown }).__testSupabase = fakeSupabase(db);
  await db.exec(`
    insert into contacts (full_name, email, unsubscribed_at) values
      ('New Signup', 'new@example.com', now()),
      ('Coming Back', 'back@example.com', now()),
      ('Bounced Once', 'bounced@example.com', now()),
      ('Someone Else', 'other@example.com', now());
    insert into newsletter_subscribers (email, status, unsubscribed_at) values ('back@example.com', 'unsubscribed', now());
    insert into newsletter_subscribers (email, status) values ('bounced@example.com', 'bounced');
  `);
});

// Each sign-up from its own connection, so the per-connection limit (5 in 10 minutes) doesn't apply.
let n = 0;
const signUp = async (email: string, extra: Record<string, string> = {}) => {
  const res = await POST(new Request('http://localhost/api/newsletter', { method: 'POST', headers: { 'x-forwarded-for': `10.0.0.${++n}` }, body: JSON.stringify({ email, ...extra }) }));
  await afterTasks();
  return res.json();
};
const contactUnsubscribed = async (email: string) =>
  (await db.query<{ unsubscribed_at: string | null }>(`select unsubscribed_at from contacts where email = $1`, [email])).rows[0].unsubscribed_at !== null;
const subscriber = async (email: string) =>
  (await db.query<{ status: string; on_newsletter: boolean }>(`select status, on_newsletter from newsletter_subscribers where email = $1`, [email])).rows[0];

test('a new sign-up clears unsubscribed_at on the contact with the same email (any case)', async () => {
  assert.deepEqual(await signUp('New@Example.com'), { ok: true });
  assert.equal((await subscriber('new@example.com')).status, 'active');
  assert.equal(await contactUnsubscribed('new@example.com'), false);
});

test('signing up again after unsubscribing clears it too', async () => {
  assert.deepEqual(await signUp('back@example.com'), { ok: true, duplicate: true });
  assert.deepEqual(await subscriber('back@example.com'), { status: 'active', on_newsletter: true });
  assert.equal(await contactUnsubscribed('back@example.com'), false);
});

test('a bounced address stays bounced (it still gets nothing)', async () => {
  await signUp('bounced@example.com');
  assert.equal((await subscriber('bounced@example.com')).status, 'bounced');
});

test('other contacts are left alone', async () => {
  assert.equal(await contactUnsubscribed('other@example.com'), true);
});

test('signing up needs the email address only; no name is asked for or stored', async () => {
  assert.deepEqual(await signUp('only@example.com'), { ok: true });
  const name = async (e: string) => (await db.query<{ first_name: string | null }>(`select first_name from newsletter_subscribers where email = $1`, [e])).rows[0].first_name;
  assert.equal(await name('only@example.com'), null, 'greeted “Dear friend”');
  // An old copy of the page that still sends a first name: ignored, never an error.
  assert.deepEqual(await signUp('old-page@example.com', { first_name: 'Tolu' }), { ok: true });
  assert.equal(await name('old-page@example.com'), null);
  // A name an executive typed is kept when the person signs up again.
  await db.exec(`update newsletter_subscribers set first_name = 'Adaeze' where email = 'only@example.com'`);
  assert.deepEqual(await signUp('only@example.com'), { ok: true, duplicate: true });
  assert.equal(await name('only@example.com'), 'Adaeze');
  const bad = await POST(new Request('http://localhost/api/newsletter', { method: 'POST', headers: { 'x-forwarded-for': '10.0.1.1' }, body: JSON.stringify({ email: 'not-an-email' }) }));
  assert.equal(bad.status, 400);
  assert.deepEqual((await bad.json()).fields, { email: 'Enter a valid email address.' });
});

test('no email address was put in a request URL', () => {
  const sb = (globalThis as { __testSupabase?: { requests: { url: string }[] } }).__testSupabase!;
  assert.ok(sb.requests.length > 0);
  for (const r of sb.requests) assert.doesNotMatch(r.url, /@|%40/, r.url);
});
