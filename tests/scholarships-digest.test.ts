import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { planOnly, runDaily } from '@/lib/automations/dispatch';
import { mergePeople, scholarshipAudience } from '@/lib/automations/people';
import { forgetBrevoLeft } from '@/lib/newsletter/allowance';
import { freshDb } from './helpers/db';
import { fakeSupabase } from './helpers/fake-supabase';

// Part B, Step 5: the Monday scholarships email.

let db: Awaited<ReturnType<typeof freshDb>>;
const realFetch = globalThis.fetch;
let brevo: { to: string[]; subject: string; text: string; html: string }[] = [];

before(async () => {
  db = await freshDb();
  (globalThis as { __testSupabase?: unknown }).__testSupabase = fakeSupabase(db);
  Object.assign(process.env, { BREVO_API_KEY: 'brevo-test', NEXT_PUBLIC_SITE_URL: 'https://www.jccffuta.org' });
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    if (u.endsWith('/v3/account')) return Response.json({ plan: [{ type: 'free', creditsType: 'sendLimit', credits: 300 }] });
    if (u.endsWith('/v3/smtp/email')) {
      const body = JSON.parse(String(init?.body));
      for (const v of body.messageVersions) brevo.push({ to: v.to.map((t: { email: string }) => t.email), subject: v.subject, text: v.textContent, html: v.htmlContent });
      return Response.json({ messageIds: body.messageVersions.map((_: unknown, i: number) => `<m${i}@brevo>`) }, { status: 201 });
    }
    if (u.includes('resend.com')) return Response.json({ id: 'r' });
    throw new Error(`unexpected fetch ${u}`);
  }) as typeof fetch;
});
after(() => { globalThis.fetch = realFetch; });

beforeEach(async () => {
  brevo = [];
  forgetBrevoLeft();
  await db.exec(`
    delete from public.scheduled_deliveries; delete from public.scheduled_messages; delete from public.campaign_recipients; delete from public.campaigns;
    delete from public.send_budget; delete from public.opportunities; delete from public.scholarship_watchlist;
    delete from public.contact_list_members; delete from public.contacts; delete from public.newsletter_subscribers; delete from public.executives;
    update public.automation_settings set test_mode = false, paused_all = false, run_started_at = null, scholarships_on = true;
    insert into public.executives (email) values ('exec@example.com');
    insert into public.newsletter_subscribers (email, scholarships_opt_in, on_newsletter, source) values
      ('wants@example.com', true, false, 'scholarships'), ('newsletter-only@example.com', false, true, 'website'), ('both@example.com', true, true, 'website');
    insert into public.newsletter_subscribers (email, scholarships_opt_in, status) values ('gone@example.com', true, 'unsubscribed');
    insert into public.contacts (full_name, email, scholarships_opt_in) values ('Ada Contact', 'contact@example.com', true);
  `);
});

const MONDAY = '2026-12-21';

test('the Monday email is planned every Monday (once migration 0014 is in), at 7 AM Lagos', async () => {
  const r = await planOnly({ now: new Date('2026-12-15T10:00:00Z'), programmes: [] });
  assert.deepEqual(r.errors, []);
  const rows = (await db.query<{ due: string; send_at: Date; priority: number }>(`select due_date::text as due, send_at, priority from public.scheduled_messages where kind = 'scholarship_digest' order by due_date`)).rows;
  assert.deepEqual(rows.map((x) => x.due), ['2026-12-21', '2026-12-28', '2027-01-04', '2027-01-11']);
  assert.equal(new Date(rows[0].send_at).toISOString(), '2026-12-21T06:00:00.000Z');
  assert.equal(rows[0].priority, 6, 'after greetings (5), before “Send later” and newsletters (7)');
});

test('skipped entirely when there’s nothing new and nothing closing', async () => {
  await db.exec(`insert into public.opportunities (title, status, official_url, summary, deadline, rolling, approved_at, dedupe_key) values
    ('Old and far off', 'approved', 'https://x.org', 'Words. More words.', '2027-06-01', false, '2026-11-01', 'o1')`);
  const r = await runDaily({ date: MONDAY, programmes: [] });
  assert.deepEqual(r.errors, []);
  const o = r.outcomes.find((x) => x.kind === 'scholarship_digest')!;
  assert.equal(o.status, 'skipped');
  assert.match(o.note ?? '', /Nothing new and nothing closing/);
  assert.equal(brevo.length, 0);
});

test('only people who asked get it (subscribers and contacts), greeted, with the safety line and official links', async () => {
  await db.exec(`insert into public.opportunities (title, sponsor, status, official_url, summary, deadline, rolling, approved_at, levels, dedupe_key) values
    ('NLNG Undergraduate Scholarship 2026', 'Nigeria LNG', 'approved', 'https://nlng.com/apply', 'For first-year students. It pays every year.', '2027-01-31', false, '2026-12-18', '{100L}', 'n1'),
    ('Closing soon one', null, 'approved', 'https://sponsor.org/x', 'Words. More words.', '2026-12-30', false, '2026-11-20', '{Any}', 'n2'),
    ('A suggestion', null, 'suggested', null, null, null, false, null, '{}', 'n3')`);
  await db.exec(`insert into public.scholarship_watchlist (name, usual_opening, opening_months) values ('Jim Ovia Scholarship', 'December', '{12}')`);
  const r = await runDaily({ date: MONDAY, programmes: [] });
  assert.deepEqual(r.errors, []);
  const to = brevo.flatMap((b) => b.to).sort();
  assert.deepEqual(to, ['both@example.com', 'contact@example.com', 'wants@example.com']);
  const e = brevo[0];
  assert.equal(e.subject, '1 new opportunity for FUTA students this week');
  assert.match(e.text, /Dear friend,/);
  for (const s of ['New this week', 'NLNG Undergraduate Scholarship 2026', 'Closing soon', 'Closing soon one', 'Usually opens this month', 'Jim Ovia Scholarship', 'Genuine scholarships never ask you to pay to apply']) assert.ok(e.text.includes(s) || e.html.includes(s), s);
  assert.ok(e.html.includes('https://nlng.com/apply'));
  assert.ok(!e.text.includes('A suggestion'), 'suggestions never go out');
  assert.ok(!e.text.includes('{{'));
});

test('test mode: one [TEST] copy to the executives, nobody else', async () => {
  await db.exec(`update public.automation_settings set test_mode = true`);
  await db.exec(`insert into public.opportunities (title, status, official_url, summary, deadline, rolling, approved_at, dedupe_key) values ('New one', 'approved', 'https://x.org', 'Words. More words.', '2027-02-01', false, '2026-12-20', 't1')`);
  await runDaily({ date: MONDAY, programmes: [] });
  assert.deepEqual(brevo.map((b) => b.to.join()), ['exec@example.com']);
  assert.match(brevo[0].subject, /^\[TEST\]/);
});

test('opt-in filtering: unsubscribed people never get it, whatever they chose', () => {
  const people = mergePeople(
    [{ id: 1, email: 'a@x.org', status: 'active', on_newsletter: false, first_name: null, name: null, unsubscribe_token: 't', scholarships_opt_in: true },
     { id: 2, email: 'b@x.org', status: 'unsubscribed', on_newsletter: true, first_name: null, name: null, unsubscribe_token: 't', scholarships_opt_in: true },
     { id: 3, email: 'c@x.org', status: 'active', on_newsletter: true, first_name: null, name: null, unsubscribe_token: 't', scholarships_opt_in: false }],
    [{ id: 'c1', full_name: 'C', title: null, greeting_name: null, email: 'c@x.org', phone: null, fellowship: null, birthday_day: null, birthday_month: null, unsubscribed_at: null, scholarships_opt_in: true },
     { id: 'c2', full_name: 'D', title: null, greeting_name: null, email: 'd@x.org', phone: null, fellowship: null, birthday_day: null, birthday_month: null, unsubscribed_at: '2026-01-01', scholarships_opt_in: true }],
    [],
  );
  assert.deepEqual(scholarshipAudience(people.values()).map((p) => p.email).sort(), ['a@x.org', 'c@x.org']);
});
