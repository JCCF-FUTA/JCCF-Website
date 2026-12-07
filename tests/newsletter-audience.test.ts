import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { contactListOptions } from '@/lib/contacts/audience';
import { clearContactUnsubscribed, markContactUnsubscribed } from '@/lib/contacts/unsubscribe';
import { resolveAudience, type Tally } from '@/lib/newsletter/audience';
import { normaliseDraft } from '@/lib/newsletter/content';
import { freshDb } from './helpers/db';
import { fakeSupabase } from './helpers/fake-supabase';

// Contact lists as newsletter audiences: who a send goes to, the picker's counts, and unsubscribes.

let db: Awaited<ReturnType<typeof freshDb>>;
let sb: ReturnType<typeof fakeSupabase>;
before(async () => {
  db = await freshDb();
  sb = fakeSupabase(db);
  await db.exec(`
    insert into newsletter_subscribers (email, name, status) values ('sub@example.com', 'Sub Scriber', 'active'), ('gone@example.com', 'Gone', 'unsubscribed');
    insert into contacts (full_name, email, unsubscribed_at) values
      ('Pres Current', 'p1@example.com', null), ('Pres Past', 'p2@example.com', null), ('Pres No Email', null, null),
      ('Pres Unsubscribed', 'p4@example.com', now()), ('Alumna Also Pres', 'alumna@example.com', null),
      ('Alumnus Subscriber', 'sub@example.com', null), ('Alumnus Gone', 'gone@example.com', null), ('Alumnus Past', 'old@example.com', null);
  `);
  const add = (name: string, slug: string, current: boolean) => db.query(
    `insert into contact_list_members (contact_id, list_id, is_current)
     select c.id, l.id, $3 from contacts c, contact_lists l where c.full_name = $1 and l.slug = $2`, [name, slug, current]);
  await add('Pres Current', 'committee-of-presidents', true);
  await add('Pres Past', 'committee-of-presidents', false);
  await add('Pres No Email', 'committee-of-presidents', true);
  await add('Pres Unsubscribed', 'committee-of-presidents', true);
  await add('Pres Current', 'alumni', true); // the same person on two lists
  await add('Alumna Also Pres', 'alumni', true);
  await add('Alumnus Subscriber', 'alumni', true);
  await add('Alumnus Gone', 'alumni', true);
  await add('Alumnus Past', 'alumni', false);
});

const run = async (audience: object, tally?: Tally) =>
  (await resolveAudience(sb, normaliseDraft({ audience }).audience, { tally })).map((r) => `${r.email}:${r.reason}`).sort();
const PRESIDENTS = 'committee-of-presidents';

test('current members only: no past members, nobody without an email, nobody unsubscribed', async () => {
  assert.deepEqual(await run({ subscribers: false, contactLists: [{ slug: PRESIDENTS }] }), ['p1@example.com:president']);
});

test('include past members', async () => {
  assert.deepEqual(await run({ subscribers: false, contactLists: [{ slug: PRESIDENTS, includePast: true }] }), ['p1@example.com:president', 'p2@example.com:president']);
});

test('the old "Fellowship presidents" choice now means the Committee of Presidents list', async () => {
  assert.deepEqual(await run({ subscribers: false, presidents: true }), ['p1@example.com:president']);
  assert.deepEqual(normaliseDraft({ audience: { presidents: true } }).audience.contactLists, [{ slug: PRESIDENTS, includePast: false }]);
});

test('several lists: each address once, the president reason wins, opted-out subscribers left out, and counted', async () => {
  const tally: Tally = { duplicates: 0, unsubscribed: 0, bounced: 0 };
  assert.deepEqual(await run({ subscribers: false, contactLists: [{ slug: 'alumni' }, { slug: PRESIDENTS }] }, tally),
    ['alumna@example.com:imported', 'p1@example.com:president', 'sub@example.com:imported']);
  // Pres Current is on both lists; gone@example.com unsubscribed from the newsletter.
  assert.deepEqual(tally, { duplicates: 1, unsubscribed: 1, bounced: 0 });
});

test('subscribers plus a list: the subscriber reason wins for people in both', async () => {
  const tally: Tally = { duplicates: 0, unsubscribed: 0, bounced: 0 };
  assert.deepEqual(await run({ subscribers: true, contactLists: [{ slug: 'alumni', includePast: true }] }, tally),
    ['alumna@example.com:imported', 'old@example.com:imported', 'p1@example.com:imported', 'sub@example.com:subscribed']);
  assert.deepEqual(tally, { duplicates: 1, unsubscribed: 1, bounced: 0 });
});

test('an unknown list is ignored', async () => {
  assert.deepEqual(await run({ subscribers: false, contactLists: [{ slug: 'no-such-list' }] }), []);
});

test('the picker counts people with an email who haven’t unsubscribed', async () => {
  const opts = await contactListOptions(sb);
  assert.deepEqual(opts.filter((o) => [PRESIDENTS, 'alumni'].includes(o.slug)).map((o) => [o.slug, o.current, o.withPast]),
    [[PRESIDENTS, 1, 2], ['alumni', 4, 5]]);
});

test('an unsubscribed contact (any case) is left out; subscribing again brings them back', async () => {
  await markContactUnsubscribed(sb, 'ALUMNA@example.com');
  assert.deepEqual(await run({ subscribers: false, contactLists: [{ slug: 'alumni' }] }), ['p1@example.com:imported', 'sub@example.com:imported']);
  await clearContactUnsubscribed(sb, 'alumna@example.com');
  assert.deepEqual(await run({ subscribers: false, contactLists: [{ slug: 'alumni' }] }),
    ['alumna@example.com:imported', 'p1@example.com:imported', 'sub@example.com:imported']);
});
