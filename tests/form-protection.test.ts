import assert from 'node:assert/strict';
import { afterEach, before, beforeEach, test } from 'node:test';
import { POST as contact } from '@/app/api/contact/route';
import { POST as newsletter } from '@/app/api/newsletter/route';
import { POST as prayer } from '@/app/api/prayer/route';
import { FORM_LIMIT, memoryHit } from '@/lib/rate-limit';
import { afterTasks, freshDb } from './helpers/db';
import { fakeSupabase } from './helpers/fake-supabase';

// Public forms: Turnstile is checked on the server before anything is saved or sent, it fails closed,
// and each connection may send at most 5 per form in 10 minutes.

for (const k of ['BREVO_API_KEY', 'BREVO_LIST_ID', 'RESEND_API_KEY', 'RESEND_FROM']) delete process.env[k];

let db: Awaited<ReturnType<typeof freshDb>>;
const realFetch = globalThis.fetch;
const env = process.env as Record<string, string | undefined>;
const NODE_ENV = env.NODE_ENV;
let siteverify: { calls: number; answer: () => Promise<Response> };
let ipSeq = 0;
/** The action of the form being sent: what Cloudflare reports back for a token solved on it. */
let currentAction = '';
const solved = (extra: Record<string, unknown> = {}) => Response.json({ success: true, action: currentAction, hostname: 'www.jccffuta.org', ...extra });
const freshIp = () => `203.0.113.${++ipSeq}`;

before(async () => {
  db = await freshDb();
  (globalThis as { __testSupabase?: unknown }).__testSupabase = fakeSupabase(db);
});
beforeEach(() => {
  env.TURNSTILE_SECRET_KEY = 'test-secret';
  delete env.TURNSTILE_HOSTNAMES;
  siteverify = { calls: 0, answer: async () => solved() };
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).includes('challenges.cloudflare.com/turnstile/v0/siteverify')) {
      siteverify.calls++;
      const body = init?.body as URLSearchParams;
      assert.equal(body.get('secret'), 'test-secret');
      return siteverify.answer();
    }
    return realFetch(url, init);
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  env.NODE_ENV = NODE_ENV;
});

const FORMS = {
  contact: { post: contact, table: 'contact_messages', action: 'contact', body: { name: 'Ada', email: 'ada@example.com', message: 'Hello there' } },
  prayer: { post: prayer, table: 'prayer_requests', action: 'prayer', body: { request: 'Please pray for my exams' } },
  newsletter: { post: newsletter, table: 'newsletter_subscribers', action: 'newsletter', body: { first_name: 'Sub', email: 'sub@example.com' } },
} as const;

async function send(form: keyof typeof FORMS, extra: Record<string, unknown> = {}, ip = freshIp()) {
  const f = FORMS[form];
  currentAction = f.action;
  const res = await f.post(new Request(`http://localhost/api/${form}`, {
    method: 'POST', headers: { 'x-forwarded-for': ip }, body: JSON.stringify({ ...f.body, ...extra }),
  }));
  await afterTasks();
  return { status: res.status, body: (await res.json()) as { ok: boolean; error?: string } };
}
const rows = async (table: string) => Number((await db.query<{ n: number }>(`select count(*)::int as n from ${table}`)).rows[0].n);
const counts = async () => Object.fromEntries(await Promise.all(Object.values(FORMS).map(async (f) => [f.table, await rows(f.table)])));

test('no token: 400 with a friendly message, nothing saved, nothing sent, for all three forms', async () => {
  const before = await counts();
  for (const form of Object.keys(FORMS) as (keyof typeof FORMS)[]) {
    const r = await send(form);
    assert.equal(r.status, 400, form);
    assert.equal(r.body.error, 'Please complete the spam check and try again.');
  }
  assert.deepEqual(await counts(), before);
  assert.equal(siteverify.calls, 0, 'no point asking Cloudflare about a missing token');
  assert.equal(((globalThis as { __afterTasks?: unknown[] }).__afterTasks ?? []).length, 0, 'no email queued');
});

test('a token Cloudflare refuses: 400, nothing saved', async () => {
  siteverify.answer = async () => Response.json({ success: false, 'error-codes': ['invalid-input-response'] });
  const before = await counts();
  for (const form of Object.keys(FORMS) as (keyof typeof FORMS)[]) {
    const r = await send(form, { token: 'forged' });
    assert.equal(r.status, 400, form);
    assert.equal(r.body.error, 'The spam check didn’t go through. Please try again.');
  }
  assert.equal(siteverify.calls, 3);
  assert.deepEqual(await counts(), before);
});

test('a good token: saved', async () => {
  for (const form of Object.keys(FORMS) as (keyof typeof FORMS)[]) {
    const r = await send(form, { token: 'good' });
    assert.equal(r.status, 200, `${form}: ${r.body.error}`);
  }
  assert.equal(await rows('contact_messages'), 1);
  assert.equal(await rows('prayer_requests'), 1);
  assert.equal(await rows('newsletter_subscribers'), 1);
});

test('a token solved on another form, or on another site, is refused', async () => {
  const before = await counts();
  siteverify.answer = async () => solved({ action: 'newsletter' });
  const wrongForm = await send('contact', { token: 'from-the-newsletter-box' });
  assert.equal(wrongForm.status, 400);
  assert.equal(wrongForm.body.error, 'The spam check didn’t go through. Please try again.');

  siteverify.answer = async () => solved({ hostname: 'evil.example' });
  assert.equal((await send('prayer', { token: 'elsewhere' })).status, 400);
  assert.deepEqual(await counts(), before);

  // A preview deployment lists its own hostname; then the live one no longer counts.
  env.TURNSTILE_HOSTNAMES = 'preview.example.vercel.app';
  siteverify.answer = async () => solved({ hostname: 'preview.example.vercel.app' });
  assert.equal((await send('prayer', { token: 'preview' })).status, 200);
  siteverify.answer = async () => solved();
  assert.equal((await send('prayer', { token: 'live' })).status, 400);
});

test('fails closed: no secret in production, or Cloudflare unreachable, refuses and saves nothing', async () => {
  const before = await counts();
  delete env.TURNSTILE_SECRET_KEY;
  env.NODE_ENV = 'production';
  const logged: string[] = [];
  const realError = console.error;
  console.error = (...a: unknown[]) => { logged.push(a.join(' ')); };
  try {
    for (const form of Object.keys(FORMS) as (keyof typeof FORMS)[]) {
      const r = await send(form, { token: 'anything' });
      assert.equal(r.status, 503, form);
    }
    assert.ok(logged.some((l) => l.includes('TURNSTILE_SECRET_KEY is not set')), 'a clear error in the logs');
    assert.ok(!logged.some((l) => l.includes('anything')), 'the token is never logged');

    env.TURNSTILE_SECRET_KEY = 'test-secret';
    siteverify.answer = async () => { throw new TypeError('fetch failed'); };
    const r = await send('prayer', { token: 'good' });
    assert.equal(r.status, 503);
  } finally {
    console.error = realError;
  }
  assert.deepEqual(await counts(), before);
});

test('at most 5 per connection in 10 minutes, per form; other connections are not affected', async () => {
  const ip = freshIp();
  for (let i = 0; i < FORM_LIMIT.max; i++) {
    const r = await send('newsletter', { token: 'good', email: `n${i}@example.com` }, ip);
    assert.equal(r.status, 200, `submission ${i + 1}`);
  }
  const sixth = await send('newsletter', { token: 'good', first_name: 'Ngozi', email: 'n6@example.com' }, ip);
  assert.equal(sixth.status, 429);
  assert.equal(sixth.body.error, 'You’ve sent a few already. Please wait 10 minutes and try again.');
  assert.equal((await db.query(`select 1 from newsletter_subscribers where email = 'n6@example.com'`)).rows.length, 0);
  assert.equal((await send('newsletter', { token: 'good', first_name: 'Ola', email: 'other@example.com' })).status, 200, 'another connection');
  assert.equal((await send('prayer', { token: 'good' }, ip)).status, 200, 'another form');
  // Only a hash of the connection is kept.
  assert.equal((await db.query(`select 1 from form_rate_hits where key_hash like '%203.0.113%'`)).rows.length, 0);
});

test('without the database count, the limit is kept in memory', () => {
  const t = 1_000_000;
  for (let i = 0; i < 5; i++) assert.equal(memoryHit('x', 5, 600_000, t + i), true);
  assert.equal(memoryHit('x', 5, 600_000, t + 10), false);
  assert.equal(memoryHit('x', 5, 600_000, t + 600_001), true, 'allowed again after 10 minutes');
});
