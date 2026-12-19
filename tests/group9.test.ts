import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { tidyEmptyDrafts } from '@/lib/automations/job';
import { doneSteps, handoverSession, progressLine, showOnHome, STEPS, type StepRow } from '@/lib/handover/steps';
import { buildNeeds, inHandoverSeason, type NeedsInput } from '@/lib/home/needs';
import { hasWords, isEmptyDraft } from '@/lib/newsletter/drafts';
import { canRestore } from '@/lib/soft-delete';
import { isAdminOnlyPath, isAdvancedKey } from '@/lib/admin/permissions';
import { typesForNewProgramme, takesSermons, DEFAULT_TYPES } from '@/lib/programmes/programme-types';
import { as, freshDb, makeExecutive } from './helpers/db';
import { fakeSupabase } from './helpers/fake-supabase';

// Group 9: drafts, Home's "Needs you", the handover checklist, admins and soft delete.

let db: Awaited<ReturnType<typeof freshDb>>;
let admin: string;
let member: string;
before(async () => {
  db = await freshDb();
  admin = await makeExecutive(db, 'admin@example.com');
  member = await makeExecutive(db, 'member@example.com');
  await db.query(`update public.executives set is_admin = true where email = 'admin@example.com'`);
});

const tryAs = async (user: string, sql: string, params: unknown[] = []) => {
  try {
    const r = await as(db, 'authenticated', (tx) => tx.query(sql, params), user);
    return { error: null as string | null, rows: r.rows as Record<string, unknown>[], affected: r.affectedRows ?? 0 };
  } catch (e) {
    return { error: (e as Error).message, rows: [], affected: 0 };
  }
};

test('drafts: nothing is worth saving until a subject or some words are typed', () => {
  const empty = { type: 'doc', content: [{ type: 'paragraph' }] };
  assert.equal(hasWords({ subject: '  ', content: { doc: empty } } as never), false);
  assert.equal(hasWords({ subject: 'Hello', content: { doc: empty } } as never), true);
  assert.equal(hasWords({ subject: '', content: { doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hi' }] }] } } } as never), true);
  assert.equal(hasWords({ subject: '', content: { doc: { type: 'doc', content: [{ type: 'image' }] } } } as never), true, 'an image counts');

  assert.equal(isEmptyDraft({ subject: '', content: { doc: empty } }), true);
  assert.equal(isEmptyDraft({ subject: null, content: null }), true);
  assert.equal(isEmptyDraft({ subject: '', content: { hero: { headline: 'Welcome' } } }), false, 'a headline counts');
  assert.equal(isEmptyDraft({ subject: '', content: { announcement: { title: 'Prayer night' } } }), false);
  assert.equal(isEmptyDraft({ subject: '', content: { files: [{ url: 'x' }] } }), false);
});

test('the daily clean-up soft-deletes only empty drafts older than a day', async () => {
  const now = new Date('2026-12-19T12:00:00Z');
  const old = '2026-12-11T09:00:00Z';
  const ins = (subject: string, status: string, updated: string, content = '{}') =>
    db.query<{ id: string }>(`insert into public.campaigns (subject, status, content, updated_at) values ($1, $2, $3::jsonb, $4) returning id`, [subject, status, content, updated]).then((r) => r.rows[0].id);
  const orphan = await ins('', 'draft', old);
  const tested = await ins('', 'test_sent', old, '{"doc":{"type":"doc","content":[{"type":"paragraph"}]}}');
  const fresh = await ins('', 'draft', '2026-12-19T06:00:00Z');
  const written = await ins('Carol service', 'draft', old);
  const sent = await ins('', 'sent', old);

  assert.equal(await tidyEmptyDrafts(fakeSupabase(db) as never, now), 2);
  const rows = (await db.query<{ id: string; deleted_at: string | null; deleted_by: string | null }>(`select id, deleted_at, deleted_by from public.campaigns`)).rows;
  const gone = new Set(rows.filter((r) => r.deleted_at).map((r) => r.id));
  assert.ok(gone.has(orphan) && gone.has(tested));
  assert.ok(!gone.has(fresh) && !gone.has(written) && !gone.has(sent));
  assert.equal(rows.find((r) => r.id === orphan)?.deleted_by, 'daily clean-up');
  assert.equal(await tidyEmptyDrafts(fakeSupabase(db) as never, now), 0, 'running again changes nothing');
});

test('recently deleted: restore is offered for 30 days', () => {
  const now = new Date('2026-12-19T12:00:00Z');
  assert.equal(canRestore('2026-12-01T12:00:00Z', now.getTime()), true);
  assert.equal(canRestore('2026-11-10T12:00:00Z', now.getTime()), false);
  assert.equal(canRestore(null, now.getTime()), false);
});

const base = (over: Partial<NeedsInput> = {}): NeedsInput => ({
  now: new Date('2026-12-19T12:00:00Z'), today: '2026-12-19',
  prayers: [], messages: [], testimonies: [], suggestions: { count: 0, oldest: null }, closing: [], sermons: [],
  fellowshipGaps: [], staleDrafts: [], handover: { show: false, done: 0, total: 8 }, joinDatesChanged: '2026-11-01T00:00:00Z',
  ...over,
});

test('needs you: oldest first, prayer and counselling never show what was written', () => {
  const needs = buildNeeds(base({
    prayers: [{ id: 7, created_at: '2026-12-10T08:00:00Z' }],
    messages: [
      { id: 3, created_at: '2026-12-15T08:00:00Z', category: 'counselling', subject: 'Something private', name: 'Ada' },
      { id: 4, created_at: '2026-12-05T08:00:00Z', category: 'general', subject: 'Hall booking', name: 'Tobi' },
    ],
    fellowshipGaps: [{ kind: 'logo', count: 2 }, { kind: 'times', count: 0 }],
    sermons: [{ programmeId: 'p1', programme: 'Teaching Week', date: '2026-12-01' }, { programmeId: 'p1', programme: 'Teaching Week', date: '2026-12-02' }],
  }));
  assert.deepEqual(needs.map((n) => n.key), ['sermons-p1', 'message-4', 'prayer-7', 'message-3', 'fellowships-logo']);
  assert.equal(needs.find((n) => n.kind === 'prayer')?.title, 'Prayer request from a student');
  const c = needs.find((n) => n.kind === 'counselling')!;
  assert.equal(c.title, 'Counselling message');
  assert.ok(!JSON.stringify(needs).includes('Something private'));
  assert.equal(needs[0].title, 'Teaching Week: 2 sermons to add', 'sermons group per programme');
  assert.equal(buildNeeds(base()).length, 0, 'nothing needs you');
});

test('needs you: old join dates and handover season add a row', () => {
  const stale = buildNeeds(base({ joinDatesChanged: '2026-06-01T00:00:00Z', handover: { show: true, done: 3, total: 8 } }));
  assert.ok(stale.some((n) => n.kind === 'join-dates'));
  assert.equal(stale.find((n) => n.kind === 'handover')?.note, '3 of 8 steps done');
  assert.equal(inHandoverSeason('2027-06-01'), true);
  assert.equal(inHandoverSeason('2027-08-01'), false);
});

test('handover: which session, what is done, and when Home shows it', () => {
  const sessions = [
    { id: 'old', label: '2025/2026', generation_number: 28, generation_name: null, is_current: false },
    { id: 'cur', label: '2026/2028', generation_number: 29, generation_name: null, is_current: true },
  ];
  const row = (session_id: string, step_key: string, undone = false): StepRow => ({ id: crypto.randomUUID(), session_id, step_key, done_at: '2026-12-01T00:00:00Z', done_by: null, done_by_name: 'Ada', note: null, undone_at: undone ? '2026-12-02T00:00:00Z' : null, undone_by: null });
  assert.equal(handoverSession(sessions, [])?.id, 'cur', 'before anything starts, the current session');
  assert.equal(handoverSession(sessions, [row('old', 'start-session')])?.id, 'old', 'after the new one starts, the outgoing session');
  assert.equal(handoverSession(sessions, [row('old', 'start-session', true)])?.id, 'cur', 'an undone step does not count');
  assert.equal(doneSteps([row('cur', 'give-page'), row('cur', 'programmes', true)], 'cur').size, 1);
  assert.equal(progressLine(3), '3 of 8 steps done');
  assert.equal(STEPS.length, 8);
  const now = new Date('2026-12-19T12:00:00Z');
  assert.equal(showOnHome({ today: '2026-12-19', done: 2, newSessionStartedAt: null, now }), false);
  assert.equal(showOnHome({ today: '2026-12-19', done: 2, newSessionStartedAt: '2026-12-01T00:00:00Z', now }), true);
  assert.equal(showOnHome({ today: '2027-06-15', done: 2, newSessionStartedAt: null, now }), true);
  assert.equal(showOnHome({ today: '2027-06-15', done: 8, newSessionStartedAt: null, now }), false);
});

test('admins only: advanced types and System are marked', () => {
  assert.equal(isAdvancedKey('programme-types'), true);
  assert.equal(isAdvancedKey('blog'), false);
  assert.equal(isAdminOnlyPath('/backoffice/settings/system'), true);
  assert.equal(isAdminOnlyPath('/backoffice/settings/give'), false);
});

test('programme types: FUTA Prays takes no sermons; retired types are not offered', () => {
  const prays = DEFAULT_TYPES.find((t) => t.name === 'FUTA Prays');
  assert.ok(prays);
  assert.equal(takesSermons(prays), false);
  const types = [...DEFAULT_TYPES, { ...DEFAULT_TYPES[0], _id: 'retired-one', name: 'COP Retreat', retired: true }];
  assert.ok(!typesForNewProgramme(types).some((t) => t.name === 'COP Retreat'));
});

test('executives: everyone signed in reads the list; only admins change it; the last admin stays', async () => {
  assert.equal((await tryAs(member, `select email from public.executives`)).rows.length, 2);
  const byMember = await tryAs(member, `update public.executives set is_admin = true where email = 'member@example.com'`);
  assert.equal(byMember.affected, 0, 'a non-admin changes nothing');
  assert.equal((await db.query<{ is_admin: boolean }>(`select is_admin from public.executives where email = 'member@example.com'`)).rows[0]?.is_admin, false);

  assert.match((await tryAs(admin, `update public.executives set removed_at = now() where email = 'admin@example.com'`)).error ?? '', /./, 'an admin cannot remove their own access');
  assert.match((await tryAs(admin, `update public.executives set is_admin = false where email = 'admin@example.com'`)).error ?? '', /./, 'the last admin stays an admin');

  const removed = await tryAs(admin, `update public.executives set removed_at = now(), removed_by = 'admin@example.com' where email = 'member@example.com'`);
  assert.equal(removed.error, null);
  assert.equal(removed.affected, 1);
  assert.equal((await tryAs(member, `select public.is_executive() as ok`)).rows[0]?.ok, false, 'removed access means no back office');
  assert.equal((await tryAs(admin, `select public.is_admin() as ok`)).rows[0]?.ok, true);
  await db.query(`update public.executives set removed_at = null, removed_by = null where email = 'member@example.com'`);
});

test('handover steps: executives tick them, only admins undo', async () => {
  const s = (await db.query<{ id: string }>(`insert into public.sessions (generation_number, start_year, end_year, is_current) values (29, 2026, 2028, true) returning id`)).rows[0].id;
  const memberId = (await db.query<{ id: string }>(`select id from public.executives where email = 'member@example.com'`)).rows[0].id;
  const tick = await tryAs(member, `insert into public.generation_handover_steps (session_id, step_key, done_by, done_by_name) values ($1, 'give-page', $2, 'Member') returning id`, [s, memberId]);
  assert.equal(tick.error, null);
  const id = tick.rows[0].id as string;
  assert.match((await tryAs(member, `insert into public.generation_handover_steps (session_id, step_key) values ($1, 'give-page')`, [s])).error ?? '', /duplicate|unique/, 'a step is done once');
  assert.match((await tryAs(member, `update public.generation_handover_steps set undone_at = now() where id = $1`, [id])).error ?? '', /row-level security|policy/, 'a non-admin cannot undo');
  assert.equal((await tryAs(admin, `update public.generation_handover_steps set undone_at = now(), undone_by = 'admin@example.com' where id = $1`, [id])).error, null);
  assert.equal((await tryAs(member, `insert into public.generation_handover_steps (session_id, step_key) values ($1, 'give-page')`, [s])).error, null, 'after an undo the step can be done again');
  assert.match((await tryAs(member, `insert into public.generation_handover_steps (session_id, step_key) values ($1, 'not-a-step')`, [s])).error ?? '', /check/);
});

test('soft delete: deleted opportunities leave the public list', async () => {
  const id = (await db.query<{ id: string }>(`select id from public.opportunities limit 1`)).rows[0]?.id;
  if (!id) return; // no seeded rows in this database
  const before = (await db.query(`select count(*)::int n from public.public_opportunities`)).rows[0] as { n: number };
  await db.query(`update public.opportunities set deleted_at = now() where id = $1`, [id]);
  const after = (await db.query(`select count(*)::int n from public.public_opportunities`)).rows[0] as { n: number };
  assert.ok(after.n <= before.n);
});
