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
const signUp = async (email: string, first_name: string = 'Tolu') => {
  const res = await POST(new Request('http://localhost/api/newsletter', { method: 'POST', headers: { 'x-forwarded-for': `10.0.0.${++n}` }, body: JSON.stringify({ email, first_name }) }));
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

test('a first name is required, tidied, kept to 40 characters, and never overwritten by someone else', async () => {
  const res = await POST(new Request('http://localhost/api/newsletter', { method: 'POST', body: JSON.stringify({ email: 'noname@example.com', first_name: '  ' }) }));
  assert.equal(res.status, 400);
  assert.deepEqual((await res.json()).fields, { first_name: 'Enter your first name.' });
  await signUp('ada@example.com', '  ADAEZE ');
  await signUp('bola@example.com', 'bola');
  await signUp('dee@example.com', 'DeBorah');
  await signUp('long@example.com', 'x'.repeat(60));
  const name = async (e: string) => (await db.query<{ first_name: string | null }>(`select first_name from newsletter_subscribers where email = $1`, [e])).rows[0].first_name;
  assert.deepEqual([await name('ada@example.com'), await name('bola@example.com'), await name('dee@example.com'), (await name('long@example.com'))!.length], ['Adaeze', 'Bola', 'DeBorah', 40]);
  // Signing up again keeps the name already there; a missing one is filled in.
  await signUp('ada@example.com', 'Somebody');
  assert.equal(await name('ada@example.com'), 'Adaeze');
  assert.equal(await name('back@example.com'), 'Tolu');
});

test('no email address was put in a request URL', () => {
  const sb = (globalThis as { __testSupabase?: { requests: { url: string }[] } }).__testSupabase!;
  assert.ok(sb.requests.length > 0);
  for (const r of sb.requests) assert.doesNotMatch(r.url, /@|%40/, r.url);
});
