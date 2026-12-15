import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { as, deniedAs, freshDb, makeExecutive } from './helpers/db';

// Part B, Steps 1 and 6: the scholarship tables are executives-only; the public reads approved, open
// opportunities and the watchlist's display fields through the public views, and never a suggestion, an
// excerpt or a source.

let db: Awaited<ReturnType<typeof freshDb>>;
before(async () => {
  db = await freshDb();
  await db.exec(`
    insert into public.scholarship_sources (id, name, url, kind) values ('00000000-0000-0000-0000-000000000001', 'Scholarship blog', 'https://example.org/feed', 'rss');
    insert into public.scholarship_watchlist (name, aliases, levels, usual_opening, opening_months, amount) values ('NLNG Undergraduate Scholarship', '{NLNG,"Nigeria LNG"}', '{100L}', 'November-December', '{11,12}', '₦300,000 per year');
    insert into public.opportunities (title, status, excerpt, dates_found, found_at_url, dedupe_key, source_id) values
      ('A suggestion', 'suggested', 'copied words', '31 Dec 2026', 'https://example.org/a', 'k1', '00000000-0000-0000-0000-000000000001'),
      ('Rejected one', 'rejected', 'x', null, 'https://example.org/b', 'k2', null);
    insert into public.opportunities (title, status, official_url, summary, deadline, rolling, excerpt, dedupe_key, approved_by) values
      ('Open one', 'approved', 'https://sponsor.example/apply', 'Our words.', (now() at time zone 'Africa/Lagos')::date + 10, false, 'secret excerpt', 'k3', 'exec@example.com'),
      ('Closes today', 'approved', 'https://sponsor.example/t', 'Our words.', (now() at time zone 'Africa/Lagos')::date, false, null, 'k4', null),
      ('Closed yesterday', 'approved', 'https://sponsor.example/y', 'Our words.', (now() at time zone 'Africa/Lagos')::date - 1, false, null, 'k5', null),
      ('Rolling one', 'approved', 'https://sponsor.example/r', 'Our words.', null, true, null, 'k6', null),
      ('Expired one', 'expired', 'https://sponsor.example/e', 'Our words.', (now() at time zone 'Africa/Lagos')::date - 30, false, null, 'k7', null);
  `);
});

test('the public view shows approved opportunities that haven’t closed, and nothing else', async () => {
  const r = await as(db, 'anon', (tx) => tx.query<{ title: string }>(`select title from public.public_opportunities order by title`));
  assert.deepEqual(r.rows.map((x) => x.title), ['Closes today', 'Open one', 'Rolling one']);
  const cols = await as(db, 'anon', (tx) => tx.query(`select * from public.public_opportunities limit 1`));
  const keys = Object.keys(cols.rows[0] as object);
  for (const hidden of ['excerpt', 'dates_found', 'found_at_url', 'source_id', 'approved_by', 'dedupe_key', 'reject_reason', 'watchlist_id']) assert.ok(!keys.includes(hidden), hidden);
});

test('the public can’t read excerpts, suggestions, sources or settings directly', async () => {
  assert.match(await deniedAs(db, 'anon', `select excerpt from public.opportunities`) ?? 'allowed', /permission denied/);
  assert.match(await deniedAs(db, 'anon', `select * from public.opportunities`) ?? 'allowed', /permission denied/);
  assert.match(await deniedAs(db, 'anon', `select found_at_url from public.opportunities`) ?? 'allowed', /permission denied/);
  const direct = await as(db, 'anon', (tx) => tx.query<{ title: string }>(`select title from public.opportunities order by title`));
  assert.deepEqual(direct.rows.map((x) => x.title), ['Closes today', 'Open one', 'Rolling one'], 'RLS: suggestions and rejected rows are invisible');
  assert.match(await deniedAs(db, 'anon', `select * from public.scholarship_sources`) ?? 'allowed', /permission denied/);
  assert.match(await deniedAs(db, 'anon', `select aliases from public.scholarship_watchlist`) ?? 'allowed', /permission denied/);
  assert.match(await deniedAs(db, 'anon', `select last_nudge_on from public.scholarship_settings`) ?? 'allowed', /permission denied/);
  for (const sql of [`insert into public.opportunities (title, dedupe_key) values ('x', 'x')`, `update public.opportunities set status = 'approved'`, `delete from public.scholarship_watchlist`, `insert into public.scholarship_sources (name, url) values ('x', 'https://x.org')`]) {
    assert.match(await deniedAs(db, 'anon', sql) ?? 'allowed', /permission denied/, sql);
  }
  assert.match(await deniedAs(db, 'anon', `select public.newsletter_set_scholarships('a@example.com', true)`) ?? 'allowed', /permission denied/);
});

test('the watchlist’s display fields are public', async () => {
  const w = await as(db, 'anon', (tx) => tx.query<{ name: string; opening_months: number[] }>(`select name, opening_months from public.public_scholarship_watchlist`));
  assert.deepEqual(w.rows, [{ name: 'NLNG Undergraduate Scholarship', opening_months: [11, 12] }]);
});

test('signed in but not an executive: nothing; an executive: everything', async () => {
  const stranger = crypto.randomUUID();
  const none = await as(db, 'authenticated', (tx) => tx.query(`select * from public.opportunities`), stranger);
  assert.equal(none.rows.length, 0);
  const exec = await makeExecutive(db);
  const all = await as(db, 'authenticated', (tx) => tx.query(`select excerpt from public.opportunities`), exec);
  assert.equal(all.rows.length, 7);
});

test('nothing goes live without the sponsor’s link, our summary, and a deadline or “rolling”; one opportunity, once', async () => {
  await assert.rejects(db.exec(`insert into public.opportunities (title, status, summary, rolling, dedupe_key) values ('No link', 'approved', 'Words.', true, 'n1')`), /opportunities_approved_check/);
  await assert.rejects(db.exec(`insert into public.opportunities (title, status, official_url, summary, dedupe_key) values ('No date', 'approved', 'https://x.org', 'Words.', 'n2')`), /opportunities_approved_check/);
  await assert.rejects(db.exec(`insert into public.opportunities (title, dedupe_key) values ('Again', 'k1')`), /duplicate key/);
  await assert.rejects(db.exec(`insert into public.scholarship_watchlist (name) values ('  nlng undergraduate scholarship ')`), /duplicate key/);
});
