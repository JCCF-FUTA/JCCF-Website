import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { planOnly } from '@/lib/automations/dispatch';
import { dailyJob } from '@/lib/automations/job';
import { isStale } from '@/lib/automations/runs';
import { forgetBrevoLeft } from '@/lib/newsletter/allowance';
import type { AutoProgramme } from '@/lib/automations/types';
import { freshDb } from './helpers/db';
import { fakeSupabase } from './helpers/fake-supabase';

// A1: "Plan now" plans and never sends; every run of the daily job is logged in dispatcher_runs.

let db: Awaited<ReturnType<typeof freshDb>>;
const realFetch = globalThis.fetch;
let calls: string[] = [];

before(async () => {
  db = await freshDb();
  (globalThis as { __testSupabase?: unknown }).__testSupabase = fakeSupabase(db);
  Object.assign(process.env, { BREVO_API_KEY: 'brevo-test', NEXT_PUBLIC_SITE_URL: 'https://www.jccffuta.org' });
  globalThis.fetch = (async (url: string | URL) => {
    const u = String(url);
    calls.push(u);
    if (u.endsWith('/v3/account')) return Response.json({ plan: [{ type: 'free', creditsType: 'sendLimit', credits: 300 }] });
    return Response.json({ messageIds: [] }, { status: 201 });
  }) as typeof fetch;
});
after(() => { globalThis.fetch = realFetch; });

beforeEach(async () => {
  calls = [];
  forgetBrevoLeft();
  await db.exec(`
    delete from public.dispatcher_runs; delete from public.scheduled_deliveries; delete from public.scheduled_messages;
    delete from public.campaign_recipients; delete from public.campaigns; delete from public.send_budget; delete from public.notification_log;
    delete from public.contact_list_members; delete from public.contacts; delete from public.newsletter_subscribers; delete from public.executives;
    update public.automation_settings set test_mode = true, paused_all = false, run_started_at = null;
  `);
  await db.exec(`insert into public.executives (email) values ('exec1@example.com')`);
  await db.exec(`insert into public.newsletter_subscribers (email, source) values ('tolu@example.com', 'website')`);
});

// FUTA Prays on 1 Feb 2027: its 40-day reminder falls on 23 Dec 2026.
const futaPrays: AutoProgramme = { id: 'futa-prays', slug: 'futa-prays', title: 'FUTA Prays', start: '2027-02-01T16:00:00.000Z', venue: 'Main Auditorium' };
// Ended weeks ago with no recording: its recap is given up on, so the plan mixes a 'dropped' row with
// 'planned' ones (on 15 Dec 2026 this made saving the whole plan fail).
const oldRetreat: AutoProgramme = { id: 'retreat', slug: 'retreat', title: 'Workers’ Retreat', start: '2026-11-20T08:00:00.000Z', end: '2026-11-22T12:00:00.000Z' };
const NOW = new Date('2026-12-15T10:00:00Z');

test('Plan now: saves the next 30 days (reminders in WAT, Saturday GS emails, birthdays) and never sends', async () => {
  await db.exec(`insert into public.contacts (full_name, email, birthday_day, birthday_month) values ('Bisi Ade', 'bisi@example.com', 20, 12)`);
  const r = await planOnly({ now: NOW, programmes: [futaPrays, oldRetreat] });
  assert.deepEqual(r.errors, []);
  assert.match(r.alerts.join(' '), /No recap for “Workers’ Retreat”/);
  const recap = (await db.query<{ status: string }>(`select status from public.scheduled_messages where kind = 'recap'`)).rows;
  assert.deepEqual(recap, [{ status: 'dropped' }]);
  assert.ok(r.added > 0, `${r.added} rows saved`);
  const rows = (await db.query<{ kind: string; offset_days: number; due: string; send_at: Date }>(`select kind, offset_days, due_date::text as due, send_at from public.scheduled_messages order by due_date, kind`)).rows;
  const reminder = rows.find((x) => x.kind === 'reminder' && x.offset_days === 40)!;
  assert.equal(reminder.due, '2026-12-23');
  assert.equal(new Date(reminder.send_at).toISOString(), '2026-12-23T06:00:00.000Z', '7 AM in Lagos (WAT, UTC+1)');
  assert.ok(rows.some((x) => x.kind === 'gs_weekly' && x.due === '2026-12-19'), 'Saturday GS email planned');
  assert.ok(rows.some((x) => x.kind === 'birthday' && x.due === '2026-12-20'), 'birthday planned');
  assert.ok(rows.some((x) => x.kind === 'new_year' && x.due === '2027-01-01'), 'new year planned');
  assert.ok(rows.every((x) => x.due >= '2026-12-15' && x.due <= '2027-01-14'), 'only the next 30 days');
  assert.ok(r.inPlan === r.added - 1, 'the given-up recap is saved but not counted as planned');

  assert.ok(!calls.some((u) => u.includes('/v3/smtp/email') || u.includes('resend.com')), 'nothing sent');
  const counts = (await db.query<{ d: number; b: number; c: number }>(`select (select count(*) from public.scheduled_deliveries)::int as d, (select coalesce(sum(sent), 0) from public.send_budget)::int as b, (select count(*) from public.campaigns)::int as c`)).rows[0];
  assert.deepEqual(counts, { d: 0, b: 0, c: 0 }, 'no deliveries, no allowance used, no campaigns');
  assert.ok((await db.query(`select 1 from public.scheduled_messages where status not in ('planned', 'dropped')`)).rows.length === 0, 'nothing sent or skipped');

  const run = (await db.query<{ kind: string; planned_count: number; sent_count: number; error: string | null; finished: boolean }>(`select kind, planned_count, sent_count, error, finished_at is not null as finished from public.dispatcher_runs`)).rows;
  assert.deepEqual(run, [{ kind: 'plan', planned_count: r.inPlan, sent_count: 0, error: null, finished: true }]);

  const again = await planOnly({ now: NOW, programmes: [futaPrays, oldRetreat] });
  assert.equal(again.added, 0, 'planning twice adds nothing');
});

test('the daily job logs each run: counts when it works, the error in plain words when it doesn’t', async () => {
  const ok = await dailyJob({ db: fakeSupabase(db) as never, now: NOW, programmes: [futaPrays] });
  assert.equal(ok.ok, true, JSON.stringify(ok.errors));
  let runs = (await db.query<{ kind: string; planned_count: number; error: string | null; finished: boolean; details: { testMode: boolean } }>(`select kind, planned_count, error, finished_at is not null as finished, details from public.dispatcher_runs order by id`)).rows;
  assert.equal(runs.length, 1);
  assert.equal(runs[0].kind, 'daily');
  assert.ok(runs[0].planned_count > 0);
  assert.equal(runs[0].error, null);
  assert.equal(runs[0].finished, true);
  assert.equal(runs[0].details.testMode, true);

  // Settings row gone (as before migration 0012 was run): the run says so instead of failing silently.
  await db.exec(`delete from public.automation_settings`);
  try {
    const bad = await dailyJob({ db: fakeSupabase(db) as never, now: NOW, programmes: [futaPrays] });
    assert.equal(bad.ok, false);
    runs = (await db.query<{ kind: string; planned_count: number; error: string | null; finished: boolean; details: { testMode: boolean } }>(`select kind, planned_count, error, finished_at is not null as finished, details from public.dispatcher_runs order by id`)).rows;
    assert.equal(runs.length, 2);
    assert.match(runs[1].error ?? '', /Automatic emails are off until migration 0012 is run/);
    assert.equal(runs[1].finished, true);
  } finally {
    await db.exec(`insert into public.automation_settings (id) values (true) on conflict do nothing`);
  }
});

test('the daily job counts as stopped after 26 hours, or when it has never run', () => {
  const now = new Date('2026-12-16T12:00:00Z');
  assert.equal(isStale(null, now), true);
  assert.equal(isStale({ started_at: '2026-12-16T05:00:00Z' }, now), false);
  assert.equal(isStale({ started_at: '2026-12-15T09:59:00Z' }, now), true);
});
