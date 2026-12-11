import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { listBySlug, loadContext, type ListContext } from '@/lib/lists/data';
import { planNewSession, startNewSession } from '@/lib/lists/new-session';
import { checkNewSession, type NewSessionInput } from '@/lib/lists/sessions';
import { freshDb } from './helpers/db';
import { fakeSupabase } from './helpers/fake-supabase';

// Start new session: the new one becomes current, the old lists become past, nothing is deleted.

let db: Awaited<ReturnType<typeof freshDb>>;
let sb: ReturnType<typeof fakeSupabase>;
let ctx: ListContext;
const ACTOR = 'exec@example.com';
const input = (o: Partial<NewSessionInput> = {}): NewSessionInput => ({ number: 30, start: 2027, end: 2028, name: '', theme: '', copy: false, ...o });
const count = async (sql: string, args: unknown[] = []) => Number((await db.query<{ n: number }>(`select count(*)::int as n from (${sql}) x`, args)).rows[0].n);

before(async () => {
  db = await freshDb();
  sb = fakeSupabase(db);
  await db.exec(`insert into sessions (generation_number, generation_name, start_year, end_year, is_current) values (29, 'Old Gen', 2026, 2027, true)`);
  ctx = await loadContext(sb);
  const s = ctx.sessions[0].id;
  const id = (slug: string) => listBySlug(ctx, slug)!.id;
  await db.exec(`insert into contacts (full_name) values ('Hx One'), ('Hx Two'), ('Cop One'), ('Cogs One')`);
  await db.query(`insert into contact_list_members (contact_id, list_id, session_id, office_id, fellowship_id, fellowship_name)
    select c.id, $1, $2, o.id, 'fellowship-rcf', 'Redeemed Christian Fellowship'
      from (select id, row_number() over (order by full_name) n from contacts where full_name like 'Hx %') c
      join (select id, row_number() over (order by sort_order) n from household_offices) o on o.n = c.n`, [id('household-executives'), s]);
  await db.query(`insert into contact_list_members (contact_id, list_id, session_id, fellowship_id, fellowship_name, position)
    select id, $1, $2, 'fellowship-wcf', 'Winners Campus Fellowship', 'President' from contacts where full_name = 'Cop One'`, [id('committee-of-presidents'), s]);
  await db.query(`insert into contact_list_members (contact_id, list_id, session_id, fellowship_id, fellowship_name, position)
    select id, $1, $2, 'fellowship-wcf', 'Winners Campus Fellowship', 'General Secretary' from contacts where full_name = 'Cogs One'`, [id('committee-of-general-secretaries'), s]);
});

test('the next session is suggested, and mistakes are explained in plain words', async () => {
  const plan = await planNewSession(sb, ctx);
  assert.deepEqual(plan.suggested, { number: 30, start: 2027, end: 2028 });
  assert.deepEqual(plan.outgoing, { hx: 2, cop: 1 });
  assert.deepEqual(plan.becomingPast.map((l) => l.count), [1, 1, 2, 0]);

  assert.deepEqual(checkNewSession(input(), ctx.sessions), {});
  assert.deepEqual(checkNewSession(input({ end: 2029 }), ctx.sessions), {}, 'a two-year session is fine');
  assert.match(checkNewSession(input({ number: 29 }), ctx.sessions).number, /current generation is the 29th/);
  assert.match(checkNewSession(input({ start: 2026, end: 2027 }), ctx.sessions).start, /has to start after 2026/);
  assert.match(checkNewSession(input({ end: 2031 }), ctx.sessions).end, /1 to 3 years/);
  assert.match(checkNewSession(input({ name: 'x'.repeat(121) }), ctx.sessions).name, /120/);
  const sessions = [...ctx.sessions, { ...ctx.sessions[0], id: 'x', generation_number: 31, start_year: 2028, end_year: 2029, label: '2028/2029', is_current: false }];
  assert.match(checkNewSession(input({ number: 31 }), sessions).number, /31st generation is already 2028\/2029/);
  assert.match(checkNewSession(input({ start: 2028, end: 2029 }), sessions).start, /2028\/2029 is already the 31st generation/);
  assert.deepEqual(checkNewSession(input({ number: 31, start: 2028, end: 2029 }), sessions), {}, 'the same session typed in by an import is used');
});

test('starting it: the new session is current, the old entries are past, nothing is deleted, and it is in the history', async () => {
  const before = await count(`select 1 from contact_list_members where deleted_at is null`);
  const r = await startNewSession(sb, ctx, ACTOR, input({ name: 'New Gen', theme: 'Faithful', copy: true }));
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.session.label, '2027/2028');
  assert.equal(r.past, 4);
  assert.equal(r.copied, 3, 'two Household Executives and one President');

  const cur = (await db.query<{ label: string; generation_name: string }>(`select label, generation_name from sessions where is_current`)).rows;
  assert.deepEqual(cur, [{ label: '2027/2028', generation_name: 'New Gen' }]);
  assert.equal(await count(`select 1 from contact_list_members m join contact_lists l on l.id = m.list_id where l.slug <> 'alumni' and m.is_current`), 0);
  assert.equal(await count(`select 1 from contact_list_members where deleted_at is null`), before + 3, 'only the Alumni copies were added');
  assert.equal(await count(`select 1 from contacts where deleted_at is null`), 4);
  assert.deepEqual((await db.query(`select position, session from contact_list_members m join contact_lists l on l.id = m.list_id where l.slug = 'alumni' order by position`)).rows, [
    { position: 'Household President', session: '2026/2027' },
    { position: 'Household Vice President', session: '2026/2027' },
    { position: 'President', session: '2026/2027' },
  ], 'with their positions: the office for Household Executives');

  const history = (await db.query<{ summary: string }>(`select summary from audit_log where action = 'changed' and list_slug is null`)).rows;
  assert.deepEqual(history.map((h) => h.summary), ['Started the 30th generation (2027/2028) as the current session. 4 people on the 2026/2027 lists became past.']);

  // The public page now shows the new generation, with empty seats.
  const pub = (await db.query<{ v: { session: { label: string; generation_name: string }; executives: unknown[] | null } }>(`select public_leadership() as v`)).rows[0].v;
  assert.equal(pub.session.label, '2027/2028');
  assert.equal(pub.session.generation_name, 'New Gen');
  assert.equal((pub.executives ?? []).length, 0);
});

test('a session already typed in by an import is reused, not created twice', async () => {
  await db.exec(`insert into sessions (generation_number, start_year, end_year) values (31, 2028, 2029)`);
  const fresh = await loadContext(sb);
  const r = await startNewSession(sb, fresh, ACTOR, input({ number: 31, start: 2028, end: 2029 }));
  assert.equal(r.ok, true);
  assert.equal(await count(`select 1 from sessions where generation_number = 31`), 1);
  assert.deepEqual((await db.query(`select generation_number from sessions where is_current`)).rows, [{ generation_number: 31 }]);

  // Going backwards is refused.
  const back = await startNewSession(sb, await loadContext(sb), ACTOR, input({ number: 30, start: 2027, end: 2028 }));
  assert.equal(back.ok, false);
});
