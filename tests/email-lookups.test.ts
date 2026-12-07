import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { emailHistory, subscribersByEmail } from '@/lib/newsletter/by-email';
import { countOptedOut } from '@/lib/newsletter/lists';
import { as, deniedAs, freshDb, makeExecutive } from './helpers/db';
import { fakeSupabase } from './helpers/fake-supabase';

// Migration 0007: look-ups by email through functions (rpc), so addresses travel in the request body.

const SERVER_ONLY = [
  'newsletter_rejoin(text)', 'newsletter_mark_brevo_synced(text)', 'contacts_mark_unsubscribed(text)', 'contacts_clear_unsubscribed(text)',
];
const FOR_EXECUTIVES = [
  'newsletter_subscribers_by_email(text[])', 'newsletter_subscribers_search(text)', 'audience_members_by_email(text[], uuid)',
  'audience_members_search(uuid, text)', 'audience_members_remove(uuid, text[])', 'newsletter_history(text)',
  'campaign_recipients_search(uuid, text)', 'email_events_by_email(text)', 'contacts_mark_unsubscribed_for_subscriber(bigint)',
];

let db: Awaited<ReturnType<typeof freshDb>>;
let exec: string;
let list: string;
let campaign: string;
before(async () => {
  db = await freshDb();
  exec = await makeExecutive(db);
  await db.exec(`
    insert into newsletter_subscribers (email, name, status, on_newsletter) values
      ('Active@Example.com', 'Ada Active', 'active', true),
      ('gone@example.com', 'Gary Gone', 'unsubscribed', true),
      ('letter@example.com', 'Lola Letter', 'active', false),
      ('bounced@example.com', null, 'bounced', true);
    insert into contacts (full_name, email) values ('Ada Active', 'active@example.com'), ('Gary Gone', 'gone@example.com');
    insert into audiences (name) values ('Unit coordinators');
    insert into campaigns (subject, template, status) values ('Handover service', 'letter', 'sent');
  `);
  list = (await db.query<{ id: string }>(`select id from audiences`)).rows[0].id;
  campaign = (await db.query<{ id: string }>(`select id from campaigns`)).rows[0].id;
  await db.query(`insert into audience_members (audience_id, email, name) values ($1, 'active@example.com', 'Ada'), ($1, 'other@example.com', 'Olu')`, [list]);
  await db.query(`insert into campaign_recipients (campaign_id, email, name, status) values ($1, 'active@example.com', 'Ada', 'delivered'), ($1, 'gone@example.com', 'Gary', 'sent')`, [campaign]);
  await db.query(`insert into email_events (email, event, link, occurred_at) values ('active@example.com', 'click', 'https://jccffuta.org', now())`);
});

test('anon can execute none of the functions', async () => {
  for (const f of [...SERVER_ONLY, ...FOR_EXECUTIVES]) {
    const { rows: [r] } = await db.query<{ ok: boolean }>(`select has_function_privilege('anon', $1, 'execute') as ok`, [`public.${f}`]);
    assert.equal(r.ok, false, f);
  }
  assert.match(await deniedAs(db, 'anon', `select public.contacts_mark_unsubscribed('gone@example.com')`) ?? '', /permission denied/);
  assert.match(await deniedAs(db, 'anon', `select public.newsletter_rejoin('gone@example.com')`) ?? '', /permission denied/);
  assert.match(await deniedAs(db, 'anon', `select * from public.newsletter_subscribers_by_email(array['active@example.com'])`) ?? '', /permission denied/);
});

test('the server-only functions: service_role only, not even signed-in users', async () => {
  for (const f of SERVER_ONLY) {
    const { rows: [r] } = await db.query<{ auth: boolean; service: boolean }>(
      `select has_function_privilege('authenticated', $1, 'execute') as auth, has_function_privilege('service_role', $1, 'execute') as service`, [`public.${f}`]);
    assert.deepEqual(r, { auth: false, service: true }, f);
  }
  assert.match(await deniedAs(db, 'authenticated', `select public.contacts_clear_unsubscribed('gone@example.com')`) ?? '', /permission denied/);
});

test('every function sets search_path = public and runs as the caller (SECURITY INVOKER)', async () => {
  const { rows } = await db.query<{ name: string; definer: boolean; config: string[] | null }>(`
    select p.proname as name, p.prosecdef as definer, p.proconfig as config from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and replace(p.oid::regprocedure::text, ' ', '') = any($1)`, [[...SERVER_ONLY, ...FOR_EXECUTIVES].map((f) => f.replace(/ /g, ''))]);
  assert.equal(rows.length, SERVER_ONLY.length + FOR_EXECUTIVES.length);
  for (const r of rows) assert.deepEqual([r.name, r.definer, r.config], [r.name, false, ['search_path=public']]);
});

test('row-level security still applies: a signed-in non-executive gets nothing, an executive gets the rows', async () => {
  const outsider = crypto.randomUUID();
  const q = `select count(*)::int as n from public.newsletter_subscribers_by_email(array['active@example.com', 'gone@example.com'])`;
  assert.equal((await as(db, 'authenticated', (tx) => tx.query<{ n: number }>(q), outsider)).rows[0].n, 0);
  assert.equal((await as(db, 'authenticated', (tx) => tx.query<{ n: number }>(q), exec)).rows[0].n, 2);
});

test('look-ups through the app helpers, as an executive: any case, only the addresses asked for', async () => {
  const sb = fakeSupabase(db, { role: 'authenticated', user: exec });
  const found = await subscribersByEmail(sb, ['ACTIVE@example.com', 'letter@example.com', 'nobody@example.com']);
  assert.deepEqual(found.map((s) => s.status).sort(), ['active', 'active']);
  assert.equal(await countOptedOut(sb, ['active@example.com', 'gone@example.com', 'bounced@example.com']), 2);

  const history = await emailHistory(sb, 'Active@example.com');
  assert.equal(history.length, 1);
  assert.deepEqual(history[0].campaigns, { id: campaign, subject: 'Handover service', template: 'letter' });
  assert.equal(history[0].status, 'delivered');
});

test('searches match part of an address or a name; other filters still apply', async () => {
  const sb = fakeSupabase(db, { role: 'authenticated', user: exec });
  const subs = await sb.rpc('newsletter_subscribers_search', { p_q: 'example.com' }, { count: 'exact' }).select('email').eq('status', 'active');
  assert.deepEqual((subs.data as { email: string }[]).map((s) => s.email.toLowerCase()).sort(), ['active@example.com', 'letter@example.com']);
  const byName = await sb.rpc('newsletter_subscribers_search', { p_q: 'lola' }).select('email');
  assert.deepEqual(byName.data, [{ email: 'letter@example.com' }]);
  const members = await sb.rpc('audience_members_search', { p_audience_id: list, p_q: 'other@' }).select('email');
  assert.deepEqual(members.data, [{ email: 'other@example.com' }]);
  const recipients = await sb.rpc('campaign_recipients_search', { p_campaign_id: campaign, p_q: 'gary' }).select('email');
  assert.deepEqual(recipients.data, [{ email: 'gone@example.com' }]);
  const clicks = await sb.rpc('email_events_by_email', { p_email: 'ACTIVE@example.com' }).select('link').eq('event', 'click');
  assert.deepEqual(clicks.data, [{ link: 'https://jccffuta.org' }]);
});

test('email lists: entries by address, and removing one', async () => {
  const sb = fakeSupabase(db, { role: 'authenticated', user: exec });
  const on = await sb.rpc('audience_members_by_email', { p_emails: ['Other@example.com', 'x@example.com'], p_audience_id: list }).select('email');
  assert.deepEqual(on.data, [{ email: 'other@example.com' }]);
  const anyList = await sb.rpc('audience_members_by_email', { p_emails: ['active@example.com'] }).select('audience_id');
  assert.deepEqual(anyList.data, [{ audience_id: list }]);
  assert.equal((await sb.rpc('audience_members_remove', { p_audience_id: list, p_emails: ['OTHER@example.com'] })).data, 1);
  assert.equal((await db.query(`select 1 from audience_members where email = 'other@example.com'`)).rows.length, 0);
});

test('newsletter_rejoin: unsubscribed or letter-only addresses join; bounced ones stay as they are', async () => {
  const sb = fakeSupabase(db, { role: 'service_role' });
  assert.equal((await sb.rpc('newsletter_rejoin', { p_email: 'GONE@example.com' })).data, true);
  assert.equal((await sb.rpc('newsletter_rejoin', { p_email: 'letter@example.com' })).data, true);
  assert.equal((await sb.rpc('newsletter_rejoin', { p_email: 'bounced@example.com' })).data, false);
  assert.equal((await sb.rpc('newsletter_rejoin', { p_email: 'active@example.com' })).data, false);
  const { rows } = await db.query<{ email: string; status: string; on_newsletter: boolean }>(`select email::text, status, on_newsletter from newsletter_subscribers order by email`);
  assert.deepEqual(rows.map((r) => `${r.email.toLowerCase()} ${r.status} ${r.on_newsletter}`), [
    'active@example.com active true', 'bounced@example.com bounced true', 'gone@example.com active true', 'letter@example.com active true',
  ]);
});

test('contacts: marked and cleared by address (server) or by subscriber id (executive)', async () => {
  const server = fakeSupabase(db, { role: 'service_role' });
  const unsubscribed = async () => (await db.query<{ n: number }>(`select count(*)::int as n from contacts where unsubscribed_at is not null`)).rows[0].n;
  await server.rpc('contacts_mark_unsubscribed', { p_email: 'Gone@Example.com' });
  assert.equal(await unsubscribed(), 1);
  await server.rpc('contacts_clear_unsubscribed', { p_email: 'gone@example.com' });
  assert.equal(await unsubscribed(), 0);

  const id = (await db.query<{ id: number }>(`select id from newsletter_subscribers where email = 'active@example.com'`)).rows[0].id;
  await fakeSupabase(db, { role: 'authenticated', user: crypto.randomUUID() }).rpc('contacts_mark_unsubscribed_for_subscriber', { p_subscriber_id: id });
  assert.equal(await unsubscribed(), 0, 'a non-executive changes nothing');
  await fakeSupabase(db, { role: 'authenticated', user: exec }).rpc('contacts_mark_unsubscribed_for_subscriber', { p_subscriber_id: id });
  assert.equal(await unsubscribed(), 1);
});

test('no email address appears in a request URL', async () => {
  const sb = fakeSupabase(db, { role: 'authenticated', user: exec });
  await subscribersByEmail(sb, ['active@example.com']);
  await emailHistory(sb, 'active@example.com');
  await countOptedOut(sb, ['gone@example.com']);
  assert.ok(sb.requests.length >= 3);
  for (const r of sb.requests) assert.doesNotMatch(r.url, /@|%40/, r.url);
  assert.ok(sb.requests.every((r) => r.url.startsWith('/rpc/')));
});
