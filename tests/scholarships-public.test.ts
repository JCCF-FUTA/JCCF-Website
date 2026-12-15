import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { POST } from '@/app/api/scholarships/subscribe/route';
import { applyFilters, daysLeft, opensSoon, readFilters, toQuery } from '@/lib/scholarships/browse';
import { afterTasks, freshDb } from './helpers/db';
import { fakeSupabase } from './helpers/fake-supabase';

// Part B, Step 4: the public page's filters (kept in the URL) and its email-only sign-up.
for (const k of ['TURNSTILE_SECRET_KEY', 'BREVO_API_KEY', 'BREVO_LIST_ID', 'RESEND_API_KEY', 'RESEND_FROM']) delete process.env[k];

const TODAY = '2026-12-15';
type O = { id: string; type: 'scholarship' | 'internship' | 'fellowship' | 'grant'; levels: string[]; fields: 'stem' | 'all' | null; deadline: string | null; rolling: boolean };
const list: O[] = [
  { id: 'nlng', type: 'scholarship', levels: ['100L'], fields: 'all', deadline: '2026-12-31', rolling: false },
  { id: 'mtn', type: 'scholarship', levels: ['300L'], fields: 'stem', deadline: '2027-03-01', rolling: false },
  { id: 'intern', type: 'internship', levels: ['Any'], fields: null, deadline: null, rolling: true },
  { id: 'soon', type: 'grant', levels: ['200L', '300L'], fields: 'all', deadline: '2026-12-20', rolling: false },
];
const ids = (f: Record<string, string>) => applyFilters(list, readFilters(f), TODAY).map((o) => o.id);

test('filters come from the URL, and nonsense in the URL is ignored', () => {
  assert.deepEqual(readFilters({ type: 'internship', level: '300L', field: 'stem', closing: '30' }), { type: 'internship', level: '300L', field: 'stem', closing: true });
  assert.deepEqual(readFilters({ type: '<script>', level: '900L', field: 'x', closing: 'yes' }), { type: '', level: '', field: '', closing: false });
  assert.equal(toQuery({ type: 'grant', closing: true }), '?type=grant&closing=30');
});

test('type, level (any-level ones included), field (STEM sees all-programme ones too) and closing in 30 days', () => {
  assert.deepEqual(ids({}), ['nlng', 'mtn', 'intern', 'soon']);
  assert.deepEqual(ids({ type: 'scholarship' }), ['nlng', 'mtn']);
  assert.deepEqual(ids({ level: '300L' }), ['mtn', 'intern', 'soon']);
  assert.deepEqual(ids({ field: 'stem' }), ['nlng', 'mtn', 'intern', 'soon']);
  assert.deepEqual(ids({ field: 'all' }), ['nlng', 'intern', 'soon']);
  assert.deepEqual(ids({ closing: '30' }), ['nlng', 'soon'], 'rolling ones have no deadline to close');
  assert.equal(daysLeft('2026-12-22', TODAY), 7);
});

test('“Usually opens soon”: watchlist entries for the next two months', () => {
  const w = [{ name: 'NLNG', opening_months: [11, 12] }, { name: 'MTN', opening_months: [2, 3, 4, 5] }, { name: 'Jan', opening_months: [1] }, { name: 'Flexible', opening_months: [] }];
  assert.deepEqual(opensSoon(w, TODAY).map((x) => x.name), ['MTN', 'Jan'], 'in December: January and February');
  assert.deepEqual(opensSoon(w, '2026-10-01').map((x) => x.name), ['NLNG']);
});

let db: Awaited<ReturnType<typeof freshDb>>;
before(async () => {
  db = await freshDb();
  (globalThis as { __testSupabase?: unknown }).__testSupabase = fakeSupabase(db);
  await db.exec(`
    insert into newsletter_subscribers (email, status, unsubscribed_at, on_newsletter) values ('back@example.com', 'unsubscribed', now(), true);
    insert into newsletter_subscribers (email, status) values ('reader@example.com', 'active'), ('bounced@example.com', 'bounced');
  `);
});
let n = 0;
const signUp = async (body: Record<string, string>) => {
  const res = await POST(new Request('http://localhost/api/scholarships/subscribe', { method: 'POST', headers: { 'x-forwarded-for': `10.1.0.${++n}` }, body: JSON.stringify(body) }));
  await afterTasks();
  return { status: res.status, json: await res.json() };
};
const row = async (email: string) => (await db.query(`select status, on_newsletter, scholarships_opt_in, first_name, source from newsletter_subscribers where email = $1`, [email])).rows[0];

test('signing up needs the email only: a new address gets the Monday email, not the newsletter', async () => {
  assert.deepEqual((await signUp({ email: 'New@Example.com' })).json, { ok: true });
  assert.deepEqual(await row('new@example.com'), { status: 'active', on_newsletter: false, scholarships_opt_in: true, first_name: null, source: 'scholarships' });
  const bad = await signUp({ email: 'nope' });
  assert.equal(bad.status, 400);
  assert.deepEqual(bad.json.fields, { email: 'Enter a valid email address.' });
});

test('a known address: a newsletter reader keeps the newsletter; someone who unsubscribed gets only this; bounced stays bounced', async () => {
  await signUp({ email: 'reader@example.com' });
  assert.deepEqual(await row('reader@example.com'), { status: 'active', on_newsletter: true, scholarships_opt_in: true, first_name: null, source: null });
  await signUp({ email: 'back@example.com' });
  assert.deepEqual(await row('back@example.com'), { status: 'active', on_newsletter: false, scholarships_opt_in: true, first_name: null, source: null });
  await signUp({ email: 'bounced@example.com' });
  assert.deepEqual(await row('bounced@example.com'), { status: 'bounced', on_newsletter: true, scholarships_opt_in: false, first_name: null, source: null });
});
