import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { allocate, combineDaily, type DueMessage } from '@/lib/automations/compose';
import { runDaily } from '@/lib/automations/dispatch';
import { forgetBrevoLeft } from '@/lib/newsletter/allowance';
import type { Person } from '@/lib/automations/people';
import type { AutoProgramme } from '@/lib/automations/types';
import { freshDb } from './helpers/db';
import { fakeSupabase } from './helpers/fake-supabase';

// Step 7: the dispatcher. Combining, priority and the daily limit, idempotency, test mode, no {{ in any email.

let db: Awaited<ReturnType<typeof freshDb>>;
const realFetch = globalThis.fetch;
type Sent = { to: string[]; subject: string; html: string; text: string; scheduledAt?: string };
let brevo: Sent[] = [];
let resend: { to: string[]; subject: string }[] = [];
let brevoLeft = 300;

before(async () => {
  db = await freshDb();
  (globalThis as { __testSupabase?: unknown }).__testSupabase = fakeSupabase(db);
  Object.assign(process.env, { BREVO_API_KEY: 'brevo-test', RESEND_API_KEY: 're_test', RESEND_FROM: 'JCCF <alerts@example.com>', NEXT_PUBLIC_SITE_URL: 'https://www.jccffuta.org' });
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
    if (u.endsWith('/v3/account')) return json({ plan: [{ type: 'free', creditsType: 'sendLimit', credits: brevoLeft }] });
    if (u.endsWith('/v3/smtp/email')) {
      const body = JSON.parse(String(init?.body));
      for (const v of body.messageVersions) brevo.push({ to: v.to.map((t: { email: string }) => t.email), subject: v.subject, html: v.htmlContent, text: v.textContent, scheduledAt: body.scheduledAt });
      brevoLeft -= body.messageVersions.length;
      return json({ messageIds: body.messageVersions.map((_: unknown, i: number) => `<m${brevo.length}-${i}@brevo>`) }, 201);
    }
    if (u.includes('resend.com')) {
      const body = JSON.parse(String(init?.body));
      resend.push({ to: body.to, subject: body.subject });
      return json({ id: 'r' });
    }
    throw new Error(`unexpected fetch ${u}`);
  }) as typeof fetch;
});
after(() => { globalThis.fetch = realFetch; });

beforeEach(async () => {
  brevo = []; resend = []; brevoLeft = 300;
  forgetBrevoLeft();
  await db.exec(`
    delete from public.scheduled_deliveries; delete from public.scheduled_messages; delete from public.campaign_recipients;
    delete from public.campaigns; delete from public.send_budget; delete from public.notification_log; delete from public.resend_usage;
    delete from public.contact_list_members; delete from public.contacts; delete from public.newsletter_subscribers; delete from public.executives;
    delete from public.announcements;
    update public.automation_settings set test_mode = true, paused_all = false, run_started_at = null, new_month_message = '', gs_weekly_note = '';
  `);
  await db.exec(`insert into public.executives (email) values ('exec1@example.com'), ('exec2@example.com')`);
});

const live = () => db.exec(`update public.automation_settings set test_mode = false`);
async function subscriber(email: string, first: string | null = null, extra = '') {
  await db.query(`insert into public.newsletter_subscribers (email, first_name, source${extra ? ', reminder_pref' : ''}) values ($1, $2, 'website'${extra ? ', $3' : ''})`, extra ? [email, first, extra] : [email, first]);
}
async function member(email: string | null, list: string, opts: { title?: string; greeting?: string; fellowship?: string; birthday?: [number, number]; phone?: string; name?: string } = {}) {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.contacts (full_name, email, title, greeting_name, fellowship, birthday_day, birthday_month, phone) values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
    [opts.name ?? 'Emmanuel Laseinde', email, opts.title ?? null, opts.greeting ?? null, opts.fellowship ?? null, opts.birthday?.[0] ?? null, opts.birthday?.[1] ?? null, opts.phone ?? null]);
  await db.query(`insert into public.contact_list_members (contact_id, list_id, position, is_current) select $1, id, 'Member', true from public.contact_lists where slug = $2`, [rows[0].id, list]);
  return rows[0].id;
}

const prog = (over: Partial<AutoProgramme> = {}): AutoProgramme => ({
  id: 'prog-1', slug: 'love-feast', title: 'Love Feast', start: '2027-05-01T16:00:00.000Z', end: '2027-05-01T19:00:00.000Z',
  venue: 'Main Auditorium', meetingPoints: ['South Gate'], livestreamUrl: 'https://youtube.com/live/x', ...over,
});
const noPlaceholders = (s: Sent) => assert.ok(![s.subject, s.html, s.text].some((x) => x.includes('{{')), `a {{ reached the email “${s.subject}”`);

test('test mode (the default): one [TEST] copy per email to the executives, saying who it would have reached; nobody else', async () => {
  await subscriber('tolu@example.com', 'Tolu');
  await member('cop@example.com', 'committee-of-presidents', { title: 'Prof.' });
  const r = await runDaily({ date: '2027-05-01', programmes: [prog()] });
  assert.deepEqual(r.errors, []);
  assert.equal(r.test, true);
  const recipients = new Set(brevo.flatMap((s) => s.to));
  assert.deepEqual([...recipients].sort(), ['exec1@example.com', 'exec2@example.com']);
  const dday = brevo.find((s) => s.subject === '[TEST] Today: Love Feast')!;
  assert.ok(dday, 'the day-of email, marked [TEST]');
  assert.match(dday.text, /It would have gone to 1 person \(subscribers and Committee of Presidents, Committee of General Secretaries, Household Executives, JCCF Unit Assistants/);
  assert.equal(brevo.filter((s) => s.subject === '[TEST] Today: Love Feast').length, 4, 'two different emails today (the subscriber also gets the new-month greeting), a copy of each to both executives');
  brevo.forEach(noPlaceholders);
  const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from public.scheduled_deliveries`);
  assert.equal(rows[0].n, 0, 'nobody is marked as having had it');
  const msg = (await db.query<{ status: string; test: boolean; audience_size: number }>(`select status, test, audience_size from public.scheduled_messages where kind = 'reminder' and due_date = '2027-05-01'`)).rows[0];
  assert.deepEqual(msg, { status: 'sent', test: true, audience_size: 2 });
});

test('live: one combined email per person (day-of, then the new-month greeting); greetings by name; no {{; birthdays separate', async () => {
  await live();
  await subscriber('tolu@example.com', 'Tolu');
  await subscriber('fewer@example.com', 'Ada', 'fewer');
  await member('cop@example.com', 'committee-of-presidents', { title: 'Prof.', name: 'Emmanuel Olu Laseinde' });
  await member('bday@example.com', 'alumni', { greeting: 'Bisi', birthday: [1, 5] });
  const r = await runDaily({ date: '2027-05-01', programmes: [prog()] });
  assert.deepEqual(r.errors, []);

  const to = (e: string) => brevo.filter((s) => s.to.includes(e));
  assert.equal(to('tolu@example.com').length, 1, 'one email, not two');
  const t = to('tolu@example.com')[0];
  assert.equal(t.subject, 'Today: Love Feast');
  assert.match(t.text, /Dear Tolu,/);
  assert.ok(t.text.indexOf('Today\nLove Feast') > 0 && t.text.indexOf('Today\nLove Feast') < t.text.indexOf('Happy new month'), 'day-of first, then the greeting');
  assert.match(t.html, /google\.com\/maps\/search\/\?api=1&amp;query=South%20Gate%2C%20FUTA%2C%20Akure/);
  assert.match(t.html, /calendar\.google\.com\/calendar\/render\?action=TEMPLATE/);
  assert.match(t.html, /Watch the livestream/);
  assert.match(t.html, /unsubscribe\?t=[0-9a-f-]{36}/, 'their own Manage your emails link');
  assert.equal(t.scheduledAt, '2027-05-01T06:00:00.000Z', 'handed to Brevo for 7 AM Lagos');

  assert.match(to('cop@example.com')[0].text, /Dear Prof\. Laseinde,/);
  assert.equal(to('fewer@example.com').length, 1, '"fewer" still gets the day-of email');
  const b = to('bday@example.com');
  assert.equal(b.length, 1, 'the alumni member is not on the reminder lists; only the birthday email');
  assert.equal(b[0].subject, 'Happy birthday, Bisi');
  brevo.forEach(noPlaceholders);

  // Recorded as campaigns so Brevo's events count, and nobody can get it twice.
  const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from public.campaign_recipients r join public.campaigns c on c.id = r.campaign_id where c.template = 'automatic' and r.brevo_message_id is not null`);
  assert.equal(rows[0].n, 4);
  assert.ok(resend.some((x) => x.subject.startsWith('Birthdays today')), 'the executives’ birthday list');
});

test('running the same day twice sends nothing more', async () => {
  await live();
  await subscriber('tolu@example.com', 'Tolu');
  await runDaily({ date: '2027-05-01', programmes: [prog()] });
  const first = brevo.length;
  assert.ok(first > 0);
  await runDaily({ date: '2027-05-01', programmes: [prog()] });
  assert.equal(brevo.length, first);
  const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from public.scheduled_messages where due_date = '2027-05-01' and kind = 'reminder'`);
  assert.equal(rows[0].n, 1);
});

test('Brevo has fewer left than the cap: the day-of email goes first, the 14-day reminder is dropped (with an alert), the greeting waits', async () => {
  await live();
  // Subscribers chose "fewer": the day-of email (priority 1) and the new-month greeting, but not the 14-day reminder.
  for (let i = 0; i < 4; i++) await subscriber(`s${i}@example.com`, null, 'fewer');
  await member('alum@example.com', 'alumni');
  brevoLeft = 3;
  // Love Feast today (day-of) and Anniversary in 14 days, for alumni; it's the 1st, so there's a new-month greeting too.
  const r = await runDaily({ date: '2027-05-01', programmes: [prog(), prog({ id: 'prog-2', slug: 'anniversary', title: 'Anniversary', start: '2027-05-15T16:00:00Z', end: null, reminderLists: ['alumni'] })] });
  assert.deepEqual(r.errors, []);
  assert.equal(brevo.length, 3, 'never more than Brevo has left');
  assert.ok(brevo.every((s) => s.subject === 'Today: Love Feast'), 'priority 1 first');
  const status = async (kind: string, ref: string) => (await db.query<{ status: string; error: string | null }>(`select status, error from public.scheduled_messages where kind = $1 and ref = $2 and due_date = '2027-05-01'`, [kind, ref])).rows[0];
  const first = await status('reminder', 'prog-1');
  assert.equal(first.status, 'sent');
  assert.match(first.error!, /1 person didn’t get it/);
  assert.equal((await status('reminder', 'prog-2')).status, 'dropped');
  assert.equal((await status('new_month', '2027-05')).status, 'planned', 'greetings wait for tomorrow');
  assert.ok(resend.some((x) => /Automatic emails/.test(x.subject)), 'the executives are told');
});

test('the GS email goes every Saturday to current General Secretaries, named, with "JCCF is all of us", even with nothing coming up', async () => {
  await live();
  await member('gs@example.com', 'committee-of-general-secretaries', { fellowship: 'Deeper Life Campus Fellowship', greeting: 'Kemi' });
  await runDaily({ date: '2027-05-08', programmes: [] });
  const gs = brevo.filter((s) => s.to.includes('gs@example.com'));
  assert.equal(gs.length, 1);
  assert.equal(gs[0].subject, 'JCCF programmes for the next 3 weeks: please announce in Deeper Life Campus Fellowship');
  assert.match(gs[0].text, /JCCF is all of us/);
  assert.match(gs[0].text, /Deeper Life Campus Fellowship/);
  assert.match(gs[0].text, /No JCCF programmes in the next three weeks/);
  assert.match(gs[0].text, /Thank you for carrying the Household’s news to your members\./);
  noPlaceholders(gs[0]);
});

test('a dry run plans and counts but writes and sends nothing', async () => {
  await live();
  await subscriber('tolu@example.com', 'Tolu');
  const r = await runDaily({ date: '2027-05-01', dry: true, programmes: [prog()] });
  assert.ok(r.envelopes.some((e) => e.subject === 'Today: Love Feast' && e.granted === 1));
  assert.equal(brevo.length, 0);
  assert.equal(resend.length, 0);
  const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from public.scheduled_messages`);
  assert.equal(rows[0].n, 0);
});

// ───────── Pure parts ─────────

const msg = (id: number, kind: DueMessage['kind'], offset = 0, priority = 3): DueMessage => ({ id, kind, ref: `r${id}`, offset_days: offset, due_date: '2027-05-01', send_at: '2027-05-01T06:00:00Z', priority, title: `m${id}`, subject_override: null, body_override: null });
const person = (email: string) => ({ email } as Person);

test('combining: each person gets one envelope with their sections in order; same sections share one', () => {
  const a = person('a@x'), b = person('b@x'), c = person('c@x');
  const groups = combineDaily([
    { message: msg(1, 'new_month', 0, 5), people: [a, b, c] },
    { message: msg(2, 'reminder', 14, 3), people: [a, b] },
    { message: msg(3, 'reminder', 0, 1), people: [a] },
  ]);
  const shape = groups.map((g) => [g.messages.map((m) => m.id), g.people.map((p) => p.email)]);
  assert.deepEqual(shape, [[[3, 2, 1], ['a@x']], [[2, 1], ['b@x']], [[1], ['c@x']]]);
});

test('allocate at 300: priority order, with 10 kept back for backup alerts below priority 1', () => {
  assert.deepEqual(allocate([{ priority: 5, count: 200 }, { priority: 1, count: 150 }, { priority: 3, count: 100 }], 300), [40, 150, 100]);
  assert.deepEqual(allocate([{ priority: 1, count: 295 }, { priority: 3, count: 50 }], 300), [295, 0]);
  assert.deepEqual(allocate([{ priority: 3, count: 50 }], 40), [30], 'a lower Brevo number is respected');
});
