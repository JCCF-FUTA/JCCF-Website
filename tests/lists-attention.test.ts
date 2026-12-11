import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { before, test } from 'node:test';
import { keepInSeat, matchAgain, needsAttention } from '@/lib/lists/attention';
import { listBySlug, loadContext, type ListContext } from '@/lib/lists/data';
import { freshDb } from './helpers/db';
import { fakeSupabase } from './helpers/fake-supabase';

// Part 6: “Needs your attention”, and switching the seat rules on afterwards.

let db: Awaited<ReturnType<typeof freshDb>>;
let sb: ReturnType<typeof fakeSupabase>;
let ctx: ListContext;
const ACTOR = 'exec@example.com';

before(async () => {
  db = await freshDb();
  sb = fakeSupabase(db);
  await db.exec(`insert into sessions (generation_number, start_year, end_year, is_current) values (29, 2026, 2027, true)`);
  ctx = await loadContext(sb);
  // Data from before the rules: two Presidents of WCF in one session (the rule is off for the COP list).
  await db.exec(`drop index if exists contact_list_members_seat_cop`);
  const cop = listBySlug(ctx, 'committee-of-presidents')!.id;
  await db.exec(`insert into contacts (full_name) values ('Lasekan One'), ('Adedokun Two'), ('Typed Session')`);
  await db.query(`insert into contact_list_members (contact_id, list_id, session_id, fellowship_id, fellowship_name, position)
    select id, $1, $2, 'fellowship-wcf', 'Winners Campus Fellowship', 'President' from contacts where full_name in ('Lasekan One', 'Adedokun Two')`, [cop, ctx.sessions[0].id]);
  await db.query(`insert into contact_list_members (contact_id, list_id, session, fellowship_id, position)
    select id, $1, '2030/2031', 'fellowship-rcf', 'President' from contacts where full_name = 'Typed Session'`, [cop]);
});

test('seats with two people and entries that couldn’t be matched are listed; the COP rule is off', async () => {
  const a = await needsAttention(sb, ctx);
  assert.equal(a.seats.length, 1);
  assert.deepEqual(a.seats[0].members.map((m) => m.name).sort(), ['Adedokun Two', 'Lasekan One']);
  assert.equal(a.seats[0].label, 'President, WCF, 2026/2027');
  assert.deepEqual(a.unlinked.map((u) => [u.member.name, u.missing, u.typed.session]), [['Typed Session', ['session'], '2030/2031']]);
  assert.deepEqual(a.rulesOff, ['Committee of Presidents']);
  assert.equal(a.total, 2);
});

test('keeping one person: the other comes off that seat only, recorded; 0010 can then run', async () => {
  const a = await needsAttention(sb, ctx);
  const keep = a.seats[0].members.find((m) => m.name === 'Lasekan One')!;
  const r = await keepInSeat(sb, ctx, ACTOR, keep.id);
  assert.equal(r.ok, true);
  assert.ok(await db.query(`select 1 from contacts where full_name = 'Adedokun Two' and deleted_at is null`).then((x) => x.rows.length));
  assert.ok((await db.query(`select 1 from audit_log where action = 'removed from list' and summary like 'Removed Adedokun Two%'`)).rows.length);

  // The typed session matches once that session exists.
  await db.exec(`insert into sessions (generation_number, start_year, end_year) values (33, 2030, 2031)`);
  assert.equal(await matchAgain(sb), 1);
  const after = await needsAttention(sb, await loadContext(sb));
  assert.equal(after.total, 0);
  await db.exec(readFileSync('supabase/migrations/0010_seat_rules.sql', 'utf8'));
  assert.deepEqual((await needsAttention(sb, ctx)).rulesOff, []);
});
