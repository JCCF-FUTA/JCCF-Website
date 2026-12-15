import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { POST as unsubscribeRoute } from '@/app/api/unsubscribe/route';
import { loadPreferences } from '@/lib/newsletter/preferences';
import { freshDb } from './helpers/db';
import { fakeSupabase } from './helpers/fake-supabase';

// Step 9: "Manage your emails", by the same private token as the unsubscribe link.
for (const k of ['BREVO_API_KEY', 'BREVO_LIST_ID', 'TURNSTILE_SECRET_KEY']) delete process.env[k];

let db: Awaited<ReturnType<typeof freshDb>>;
let sb: ReturnType<typeof fakeSupabase>;
before(async () => {
  db = await freshDb();
  sb = fakeSupabase(db);
  (globalThis as { __testSupabase?: unknown }).__testSupabase = sb;
  await db.exec(`
    insert into newsletter_subscribers (email, first_name, status) values ('tolu@example.com', null, 'active'), ('quit@example.com', null, 'unsubscribed');
    insert into newsletter_subscribers (email, status, on_newsletter, source) values ('pres@example.com', 'active', false, 'letter');
    insert into contacts (full_name, email, greeting_name, birthday_day, birthday_month) values ('Paul President', 'pres@example.com', 'Paul', 3, 4);
  `);
});

const token = async (email: string) => (await db.query<{ unsubscribe_token: string }>(`select unsubscribe_token from newsletter_subscribers where email = $1`, [email])).rows[0].unsubscribe_token;
const save = async (email: string, fields: Record<string, string>) => {
  const res = await unsubscribeRoute(new Request(`http://localhost/api/unsubscribe?t=${await token(email)}`, { method: 'POST', body: new URLSearchParams({ from: 'page', action: 'preferences', ...fields }) }));
  return res.headers.get('location') ?? '';
};

test('a subscriber chooses fewer reminders and no greetings; the page asks no name (one sent anyway is ignored)', async () => {
  assert.deepEqual(await loadPreferences(await token('tolu@example.com')), { reminders: 'all', greetings: true, birthday: null, newsletter: true, scholarships: false });
  assert.match(await save('tolu@example.com', { first_name: '  tolu ', reminders: 'fewer', newsletter: 'on' }), /saved=1/);
  const row = (await db.query(`select first_name, reminder_pref, greetings_opt_in, on_newsletter from newsletter_subscribers where email = 'tolu@example.com'`)).rows[0];
  assert.deepEqual(row, { first_name: null, reminder_pref: 'fewer', greetings_opt_in: false, on_newsletter: true });
});

test('someone on a contact list: birthday email, greetings and newsletters; saved on the contact too', async () => {
  const before = await loadPreferences(await token('pres@example.com'));
  assert.deepEqual(before, { reminders: 'all', greetings: false, birthday: true, newsletter: false, scholarships: false });
  await save('pres@example.com', { first_name: 'Paulo', reminders: 'none', greetings: 'on', birthday_shown: '1', newsletter: 'on' });
  const c = (await db.query(`select greeting_name, reminder_pref, greetings_opt_in, birthday_email from contacts where email = 'pres@example.com'`)).rows[0];
  assert.deepEqual(c, { greeting_name: 'Paul', reminder_pref: 'none', greetings_opt_in: true, birthday_email: false }, 'the name the executives gave is kept');
  const s = (await db.query<{ on_newsletter: boolean; consent_note: string }>(`select on_newsletter, consent_note from newsletter_subscribers where email = 'pres@example.com'`)).rows[0];
  assert.equal(s.on_newsletter, true);
  assert.match(s.consent_note, /Manage your emails/);
});

test('the Monday scholarships email can be turned on and off, on the subscriber and the contact', async () => {
  await save('pres@example.com', { reminders: 'all', scholarships_shown: '1', scholarships: 'on' });
  assert.equal((await loadPreferences(await token('pres@example.com')))?.scholarships, true);
  const both = async () => (await db.query<{ s: boolean; c: boolean }>(`select (select scholarships_opt_in from newsletter_subscribers where email = 'pres@example.com') as s, (select scholarships_opt_in from contacts where email = 'pres@example.com') as c`)).rows[0];
  assert.deepEqual(await both(), { s: true, c: true });
  await save('pres@example.com', { reminders: 'all', scholarships_shown: '1' });
  assert.deepEqual(await both(), { s: false, c: false });
});

test('an unsubscribed address can’t change anything; a bad link is refused', async () => {
  assert.match(await save('quit@example.com', { reminders: 'all', greetings: 'on' }), /error=notfound/);
  const bad = await unsubscribeRoute(new Request('http://localhost/api/unsubscribe?t=nope', { method: 'POST', body: new URLSearchParams({ from: 'page', action: 'preferences' }) }));
  assert.match(bad.headers.get('location') ?? '', /error=link/);
});

test('"Unsubscribe from everything" still works from the same page', async () => {
  const res = await unsubscribeRoute(new Request(`http://localhost/api/unsubscribe?t=${await token('tolu@example.com')}`, { method: 'POST', body: new URLSearchParams({ from: 'page' }) }));
  assert.match(res.headers.get('location') ?? '', /done=1/);
  assert.equal((await db.query<{ status: string }>(`select status from newsletter_subscribers where email = 'tolu@example.com'`)).rows[0].status, 'unsubscribed');
});

test('no email address went into a request URL', () => {
  assert.equal(sb.requests.map((r) => r.url).find((u) => /@|%40/.test(u)), undefined);
});
