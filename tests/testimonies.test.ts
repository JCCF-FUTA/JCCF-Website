import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { POST } from '@/app/api/testimonies/route';
import { checkTestimony, readTestimony } from '@/lib/testimonies';
import { afterTasks, as, deniedAs, freshDb, makeExecutive } from './helpers/db';
import { fakeSupabase } from './helpers/fake-supabase';

// Part 2: testimonies. The form's rules, the server route, and who may read what.

for (const k of ['TURNSTILE_SECRET_KEY', 'BREVO_API_KEY', 'NEXT_PUBLIC_SANITY_PROJECT_ID']) delete process.env[k];
let db: Awaited<ReturnType<typeof freshDb>>;
const realFetch = globalThis.fetch;
let mails: { subject: string; text: string; to: string[] }[] = [];
before(async () => {
  db = await freshDb();
  await makeExecutive(db, 'exec@example.com');
  (globalThis as { __testSupabase?: unknown }).__testSupabase = fakeSupabase(db);
  Object.assign(process.env, { RESEND_API_KEY: 're_test', RESEND_FROM: 'JCCF <alerts@example.com>' });
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    if (String(url).includes('resend.com')) { const b = JSON.parse(String(init?.body)); mails.push({ subject: b.subject, text: b.text, to: b.to }); return Response.json({ id: 'r' }); }
    throw new Error(`unexpected fetch ${url}`);
  }) as typeof fetch;
});
after(() => { globalThis.fetch = realFetch; });

const ok = { name: 'Tolu Ade', anonymous: false, programme: '', programmeOther: '', body: 'God healed me during Teaching Week and I passed my exams.', contact: 'tolu@example.com', consent: true };
const programmes = new Map([['teaching-week-2026', 'Teaching Week ’26']]);

test('rules: a name unless anonymous, 30–2,000 characters, an email or phone, consent, and “Other” needs a name', () => {
  assert.deepEqual(checkTestimony(ok, programmes).fields, {});
  const bad = checkTestimony({ ...ok, name: '', body: 'Too short', contact: 'nope', consent: false, programme: 'other' }, programmes).fields;
  assert.deepEqual(Object.keys(bad).sort(), ['body', 'consent', 'contact', 'name', 'programmeOther']);
  assert.match(bad.body, /at least 30 characters \(you have 9\)/);
  assert.equal(checkTestimony({ ...ok, body: 'x'.repeat(2001) }, programmes).row, null);
  assert.deepEqual(checkTestimony({ ...ok, contact: '0801 234 5678' }, programmes).fields, {}, 'a phone number is fine');
  const anon = checkTestimony({ ...ok, name: 'Typed anyway', anonymous: true }, programmes).row!;
  assert.deepEqual([anon.name, anon.is_anonymous], [null, true], 'anonymous: no name is kept at all');
  const known = checkTestimony({ ...ok, programme: 'teaching-week-2026' }, programmes).row!;
  assert.deepEqual([known.programme_id, known.programme_title, known.programme_other], ['teaching-week-2026', 'Teaching Week ’26', null]);
  const other = checkTestimony({ ...ok, programme: 'other', programmeOther: 'Hall fellowship night' }, programmes).row!;
  assert.deepEqual([other.programme_id, other.programme_other], [null, 'Hall fellowship night']);
  assert.equal(readTestimony({ anonymous: 'true', consent: 'yes' }).anonymous, false, 'only real booleans count');
});

let ip = 0;
const send = (body: Record<string, unknown>) => POST(new Request('http://localhost/api/testimonies', { method: 'POST', headers: { 'x-forwarded-for': `10.9.0.${++ip}` }, body: JSON.stringify(body) }));

test('the route saves it as pending, and tells the executives who and which programme only', async () => {
  mails = [];
  const res = await send(ok);
  assert.equal(res.status, 200, JSON.stringify(await res.clone().json()));
  await afterTasks();
  const row = (await db.query<{ status: string; contact: string; consent: boolean }>(`select status, contact, consent from public.testimonies where name = 'Tolu Ade'`)).rows[0];
  assert.deepEqual(row, { status: 'pending', contact: 'tolu@example.com', consent: true });
  assert.equal(mails.length, 1);
  assert.deepEqual(mails[0].to, ['exec@example.com']);
  assert.match(mails[0].text, /From: Tolu Ade/);
  assert.ok(!mails[0].text.includes('healed') && !mails[0].text.includes('tolu@example.com'), 'no testimony text, no contact details');

  mails = [];
  await send({ ...ok, name: 'Secret Name', anonymous: true, body: 'An anonymous testimony that is long enough to count.' });
  await afterTasks();
  assert.match(mails[0].subject, /someone anonymous/);
  assert.ok(!mails[0].text.includes('Secret Name'));
  const bad = await send({ ...ok, consent: false });
  assert.equal(bad.status, 400);
  assert.deepEqual(Object.keys((await bad.json()).fields), ['consent']);
});

test('the public reads approved testimonies only, without the contact; it can’t write', async () => {
  await db.exec(`update public.testimonies set status = 'approved', approved_at = now() where name = 'Tolu Ade' or is_anonymous`);
  await db.exec(`insert into public.testimonies (name, body, contact, consent) values ('Still Waiting', 'A pending testimony that should stay hidden for now.', '0801 234 5678', true)`);
  await db.exec(`insert into public.testimonies (name, body, contact, consent, status, deleted_at) values ('Gone', 'An approved one that was moved to Recently deleted.', 'x@example.com', true, 'approved', now())`);
  const pub = await as(db, 'anon', (tx) => tx.query<{ display_name: string }>(`select display_name from public.public_testimonies order by display_name`));
  assert.deepEqual(pub.rows.map((r) => r.display_name), ['A JCCF member', 'Tolu Ade']);
  const cols = Object.keys((await as(db, 'anon', (tx) => tx.query(`select * from public.public_testimonies limit 1`))).rows[0] as object);
  assert.ok(!cols.includes('contact'));
  assert.match(await deniedAs(db, 'anon', `select contact from public.testimonies`) ?? 'allowed', /permission denied/);
  assert.match(await deniedAs(db, 'anon', `insert into public.testimonies (name, body, contact, consent) values ('x', '${'y'.repeat(40)}', 'a@b.co', true)`) ?? 'allowed', /permission denied/);
  assert.match(await deniedAs(db, 'anon', `update public.testimonies set status = 'approved'`) ?? 'allowed', /permission denied/);
  await assert.rejects(db.exec(`insert into public.testimonies (name, body, contact, consent) values ('x', '${'y'.repeat(40)}', 'a@b.co', false)`), /check/);
  await assert.rejects(db.exec(`insert into public.testimonies (body, contact, consent) values ('${'y'.repeat(40)}', 'a@b.co', true)`), /testimonies_name_or_anonymous/, 'a name unless anonymous');
});

test('executives can read and change them; a signed-in stranger can’t', async () => {
  const exec = await makeExecutive(db, 'another@example.com');
  const mine = await as(db, 'authenticated', (tx) => tx.query(`select contact from public.testimonies`), exec);
  assert.ok(mine.rows.length >= 3);
  const stranger = await as(db, 'authenticated', (tx) => tx.query(`select 1 from public.testimonies`), crypto.randomUUID());
  assert.equal(stranger.rows.length, 0);
  assert.match(await deniedAs(db, 'authenticated', `delete from public.testimonies`) ?? 'allowed', /permission denied/, 'nothing is deleted from the backoffice');
});
