import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { forecast } from '@/lib/automations/forecast';
import { forgetBrevoLeft } from '@/lib/newsletter/allowance';
import { freshDb } from './helpers/db';
import { fakeSupabase } from './helpers/fake-supabase';

// A2: "Sending room" looks ahead: the next 14 days of planned emails against the daily limit, and what moves
// or is dropped on a day that goes over it.

let db: Awaited<ReturnType<typeof freshDb>>;
const realFetch = globalThis.fetch;
let brevoLeft = 300;
const NOW = new Date('2026-12-15T10:00:00Z');

before(async () => {
  db = await freshDb();
  (globalThis as { __testSupabase?: unknown }).__testSupabase = fakeSupabase(db);
  process.env.BREVO_API_KEY = 'brevo-test';
  globalThis.fetch = (async (url: string | URL) => {
    if (String(url).endsWith('/v3/account')) return Response.json({ plan: [{ type: 'free', creditsType: 'sendLimit', credits: brevoLeft }] });
    throw new Error(`unexpected fetch ${url}`);
  }) as typeof fetch;
});
after(() => { globalThis.fetch = realFetch; });

beforeEach(async () => {
  brevoLeft = 300;
  forgetBrevoLeft();
  await db.exec(`
    delete from public.scheduled_messages; delete from public.send_budget; delete from public.contact_list_members; delete from public.contacts;
    delete from public.newsletter_subscribers;
    update public.automation_settings set test_mode = true, paused_all = false, holidays_on = true, gs_weekly_on = true;
    insert into public.newsletter_subscribers (email, source) values ('a@example.com', 'website'), ('b@example.com', 'website'), ('c@example.com', 'website');
  `);
  for (const e of ['gs1@example.com', 'gs2@example.com', 'gs3@example.com']) {
    const { rows } = await db.query<{ id: string }>(`insert into public.contacts (full_name, email) values ('GS', $1) returning id`, [e]);
    await db.query(`insert into public.contact_list_members (contact_id, list_id, position, is_current) select $1, id, 'General Secretary', true from public.contact_lists where slug = 'committee-of-general-secretaries'`, [rows[0].id]);
  }
  await db.exec(`
    insert into public.scheduled_messages (kind, ref, offset_days, due_date, send_at, priority, title) values
      ('holiday', 'christmas-2026', 0, '2026-12-17', '2026-12-17T06:00:00Z', 5, 'Christmas'),
      ('gs_weekly', '2026-12-19', 0, '2026-12-19', '2026-12-19T14:00:00Z', 4, 'Programmes for the next 3 weeks'),
      ('birthday_admin_digest', '2026-12-19', 0, '2026-12-19', '2026-12-19T06:00:00Z', 2, 'Birthdays today and tomorrow');
  `);
});

test('the next 14 days, counted as if test mode were off; the executives’ birthday list (Resend) isn’t counted', async () => {
  const f = await forecast(fakeSupabase(db) as never, { now: NOW });
  assert.equal(f.days.length, 14);
  assert.equal(f.days[0].day, '2026-12-15');
  assert.equal(f.days[13].day, '2026-12-28');
  assert.equal(f.limit, 300);
  assert.equal(f.test, true);
  const by = (d: string) => f.days.find((x) => x.day === d)!;
  assert.equal(by('2026-12-17').emails, 3, 'greeting to the 3 subscribers');
  assert.equal(by('2026-12-19').emails, 3, 'Saturday email to the 3 General Secretaries; no birthday list');
  assert.ok(f.days.every((d) => !d.moves.length && !d.drops.length));
});

test('a day over the limit says what moves to the next day (greetings) and what is dropped', async () => {
  brevoLeft = 12; // limit 12, of which 10 are kept for backup alerts: room for 2 ordinary emails a day
  forgetBrevoLeft();
  const f = await forecast(fakeSupabase(db) as never, { now: NOW });
  assert.equal(f.limit, 12);
  const by = (d: string) => f.days.find((x) => x.day === d)!;
  assert.deepEqual(by('2026-12-17').moves, ['1 person gets “Holiday greeting” the next day instead.']);
  assert.deepEqual(by('2026-12-17').drops, []);
  assert.equal(by('2026-12-18').emails, 1, 'the one left over goes the next day');
  assert.deepEqual(by('2026-12-18').moves, []);
  assert.deepEqual(by('2026-12-19').drops, ['1 person won’t get “Saturday email to General Secretaries”.']);
});

test('paused, or a kind switched off: nothing counted', async () => {
  await db.exec(`update public.automation_settings set gs_weekly_on = false`);
  let f = await forecast(fakeSupabase(db) as never, { now: NOW });
  assert.equal(f.days.find((x) => x.day === '2026-12-19')!.emails, 0);
  await db.exec(`update public.automation_settings set paused_all = true`);
  f = await forecast(fakeSupabase(db) as never, { now: NOW });
  assert.ok(f.days.every((d) => d.emails === 0));
});
