import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { FELLOWSHIPS, HOUSEHOLD, matchFellowship, matchNamed, OFFICES, seedAliases, UNITS } from '@/lib/lists/catalog';
import { seatKey } from '@/lib/lists/rules';
import { findSession, nextSession, normaliseSession, type SessionRow } from '@/lib/lists/sessions';
import { as, deniedAs, freshDb, makeExecutive } from './helpers/db';
import { fakeSupabase } from './helpers/fake-supabase';

// Migration 0009: sessions, offices, units, fellowship names, seat rules and the public Leadership read.

let db: Awaited<ReturnType<typeof freshDb>>;
let exec: string;
const ids: Record<string, string> = {};
const one = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await db.query<T>(sql, p)).rows[0];

before(async () => {
  db = await freshDb();
  exec = await makeExecutive(db);
  // Generation 28 (past) and 29 (current), in one statement as the app does.
  await db.exec(`insert into sessions (generation_number, generation_name, theme, start_year, end_year, is_current) values
    (28, 'The Builders', 'Arise', 2025, 2026, false), (29, 'The Lord''s Watchmen', 'Watch and pray', 2026, 2027, true)`);
  for (const r of (await db.query<{ slug: string; id: string }>('select slug, id from contact_lists')).rows) ids[r.slug] = r.id;
  for (const r of (await db.query<{ generation_number: number; id: string }>('select generation_number, id from sessions')).rows) ids[`s${r.generation_number}`] = r.id;
  for (const r of (await db.query<{ name: string; id: string }>('select name, id from household_offices')).rows) ids[r.name] = r.id;
  for (const r of (await db.query<{ name: string; id: string }>('select name, id from units')).rows) ids[`unit:${r.name}`] = r.id;
});

const person = async (name: string, extra: Record<string, unknown> = {}) =>
  (await one<{ id: string }>(`insert into contacts (full_name, email, phone, birthday_day, birthday_month, notes) values ($1, $2, $3, $4, $5, $6) returning id`,
    [name, extra.email ?? null, extra.phone ?? null, extra.day ?? null, extra.month ?? null, extra.notes ?? null])).id;
const member = (list: string, contact: string, m: Record<string, unknown>) =>
  db.query<{ id: string; seat: string | null; is_current: boolean; session: string | null }>(
    `insert into contact_list_members (contact_id, list_id, session_id, fellowship_id, fellowship_name, office_id, unit_id, position, is_current, photo_url)
     values ($1, $2, $3, $4, $5, $6, $7, $8, coalesce($9, true), $10) returning id, seat, is_current, session`,
    [contact, ids[list], m.session_id ?? null, m.fellowship_id ?? null, m.fellowship_name ?? null, m.office_id ?? null, m.unit_id ?? null, m.position ?? null, m.is_current ?? null, m.photo_url ?? null]).then((r) => r.rows[0]);

test('session labels: short years expand, labels contain consecutive years, and the SQL twin agrees', async () => {
  const cases: [string, string | null][] = [
    ['2026/27', '2026/2027'], ['2026/2027', '2026/2027'], ['2019/2020/2021', '2019/2020/2021'],
    ['2019/2021', null], ['2018/2021', null], ['2027/2026', null], ['1999/00', '1999/2000'],
    ['2026-2027', null], ['2026 / 2027', null], ['2026/2027 session', null],
    ['2026', null], ['next year', null], ['', null],
  ];
  for (const [raw, want] of cases) {
    assert.equal(normaliseSession(raw)?.label ?? null, want, raw);
    assert.equal((await one<{ v: string | null }>('select public.normalise_session_label($1) as v', [raw])).v, want, `SQL ${raw}`);
  }
  assert.equal(nextSession({ end_year: 2027 }).label, '2027/2028');
  assert.equal(nextSession({ end_year: 2027 }, 2).label, '2027/2028/2029');
  assert.equal(normaliseSession('2019/2020/2021')?.end, 2021);
  assert.equal(normaliseSession('2022/2024'), null);
  assert.equal(normaliseSession('2022/23')?.label, '2022/2023');
  const sessions = [{ id: 'a', generation_number: 29, label: '2026/2027' }] as SessionRow[];
  assert.equal(findSession('2026/27', sessions)?.id, 'a');
  assert.equal(findSession('29th', sessions)?.id, 'a');
  assert.equal(findSession('2030/31', sessions), null);
});

test('fellowship names: short names, full names and aliases find the same fellowship', async () => {
  const list = FELLOWSHIPS.map((f) => ({ id: f.id, name: f.name, short: f.short }));
  assert.equal(FELLOWSHIPS.length, 26);
  for (const raw of ['RCF', 'rcf', 'Redeemed Christian Fellowship', 'redeemed  christian fellowship.']) assert.equal(matchFellowship(raw, list)?.id, 'fellowship-rcf', raw);
  assert.equal(matchFellowship('CCF NIFES', list, seedAliases())?.id, 'fellowship-ccf-nifes');
  assert.equal(matchFellowship('CSF-FOLC', list)?.id, 'fellowship-csf-folc');
  assert.equal(matchFellowship('Winners Campus Fellowship', list, seedAliases())?.id, 'fellowship-wcf');
  assert.equal(matchFellowship('Some Other Group', list, seedAliases()), null);
  assert.equal(matchFellowship('Rhema CF', list)?.id, 'fellowship-rhemacf');
  assert.equal(matchFellowship('ALF (CACSA)', list)?.id, 'fellowship-alf');
  assert.equal(matchFellowship('JCCF', list), null);
  assert.equal(matchFellowship('JCCF', [...list, HOUSEHOLD])?.id, 'jccf-household');
  assert.equal(matchNamed('JCCF PRO', OFFICES)?.name, 'Public Relations Officer/Publicity Coordinator');
  // The migration seeded the same aliases.
  const { n } = await one<{ n: number }>("select count(distinct fellowship_id)::int as n from fellowship_aliases where fellowship_id like 'fellowship-%'");
  assert.equal(n, 26);
  for (const a of ['RCF', 'CCF NIFES', 'CSF-FOLC', 'Redeemed Christian Fellowship']) {
    assert.ok(await one(`select 1 from fellowship_aliases where alias = $1`, [a.toLowerCase()]), a);
  }
  // Offices and units from the constitution, with short forms.
  assert.equal(matchNamed('GS', OFFICES)?.name, 'General Secretary');
  assert.equal(matchNamed('PRO', OFFICES)?.name, 'Public Relations Officer/Publicity Coordinator');
  assert.equal(matchNamed('vp', OFFICES)?.name, 'Vice President');
  assert.equal(matchNamed('Mass Choir', UNITS)?.name, 'Choir');
  assert.deepEqual((await db.query<{ name: string }>('select name from household_offices order by sort_order')).rows.map((r) => r.name), OFFICES.map((o) => o.name));
  assert.deepEqual((await db.query<{ name: string }>('select name from units order by sort_order')).rows.map((r) => r.name), UNITS.map((u) => u.name));
});

test('seat rule: one President per fellowship per session on the Committee of Presidents', async () => {
  const a = await person('Tolu Ade'); const b = await person('David Oke');
  const m = await member('committee-of-presidents', a, { session_id: ids.s29, fellowship_id: 'fellowship-rcf' });
  assert.equal(m.seat, seatKey('committee-of-presidents', { session_id: ids.s29, fellowship_id: 'fellowship-rcf' }));
  assert.equal(m.session, '2026/2027');
  await assert.rejects(member('committee-of-presidents', b, { session_id: ids.s29, fellowship_id: 'fellowship-rcf' }), /contact_list_members_seat_cop/);
  await member('committee-of-presidents', b, { session_id: ids.s28, fellowship_id: 'fellowship-rcf' }); // another session: fine
  await member('committee-of-presidents', b, { session_id: ids.s29, fellowship_id: 'fellowship-sucf' }); // another fellowship: fine
});

test('seat rule: one General Secretary per fellowship per session', async () => {
  const a = await person('GS One'); const b = await person('GS Two');
  await member('committee-of-general-secretaries', a, { session_id: ids.s29, fellowship_id: 'fellowship-bsf' });
  await assert.rejects(member('committee-of-general-secretaries', b, { session_id: ids.s29, fellowship_id: 'fellowship-bsf' }), /seat_cogs/);
});

test('seat rule: one person per office per session on the Household Executives', async () => {
  const a = await person('Exec A'); const b = await person('Exec B');
  await member('household-executives', a, { session_id: ids.s29, office_id: ids['General Secretary'] });
  await assert.rejects(member('household-executives', b, { session_id: ids.s29, office_id: ids['General Secretary'] }), /seat_hx/);
  await member('household-executives', b, { session_id: ids.s28, office_id: ids['General Secretary'] });
});

test('seat rule: one assistant per unit per session', async () => {
  const a = await person('UA A'); const b = await person('UA B');
  await member('jccf-unit-assistants', a, { session_id: ids.s29, unit_id: ids['unit:Choir'] });
  await assert.rejects(member('jccf-unit-assistants', b, { session_id: ids.s29, unit_id: ids['unit:Choir'] }), /seat_ua/);
});

test('seat rule: one current holder per School Officials position; past holders don’t count', async () => {
  const a = await person('VC Now'); const b = await person('VC Before'); const c = await person('VC Clash');
  await member('school-officials', a, { position: 'Vice-Chancellor', is_current: true });
  await member('school-officials', b, { position: 'Vice-Chancellor', is_current: false });
  await assert.rejects(member('school-officials', c, { position: ' vice-chancellor ', is_current: true }), /seat_so/);
});

test('Alumni and Fathers of the Land: no seats, but the same person isn’t added twice the same way', async () => {
  const a = await person('Alum A'); const b = await person('Alum B');
  const x = await member('alumni', a, { position: 'President', session_id: ids.s28 });
  assert.equal(x.seat, null);
  await member('alumni', b, { position: 'President', session_id: ids.s28 });
  await assert.rejects(member('alumni', a, { position: 'President', session_id: ids.s28 }), /once_live/);
});

test('a removed entry frees its seat (and can then be filled)', async () => {
  const a = await person('Old Holder'); const b = await person('New Holder');
  const m = await member('household-executives', a, { session_id: ids.s29, office_id: ids['Drama Coordinator'] });
  await db.query(`update contact_list_members set deleted_at = now(), deleted_by = 'exec@example.com' where id = $1`, [m.id]);
  assert.equal((await one<{ seat: string | null }>('select seat from contact_list_members where id = $1', [m.id])).seat, null);
  await member('household-executives', b, { session_id: ids.s29, office_id: ids['Drama Coordinator'] });
});

test('exactly one current session: a second current one fails; switching moves everyone’s current/past', async () => {
  await assert.rejects(db.exec(`insert into sessions (generation_number, start_year, end_year, is_current) values (30, 2027, 2028, true)`), /sessions_one_current_idx/);
  // A first session that isn't current would leave none: refused at commit (deferred check).
  const empty = await freshDb();
  await assert.rejects(empty.exec(`insert into sessions (generation_number, start_year, end_year, is_current) values (1, 1996, 1997, false)`), /Exactly one session/);

  const p = await person('Switch Test');
  const m = await member('household-executives', p, { session_id: ids.s29, office_id: ids['Choir Coordinator'] });
  assert.equal(m.is_current, true);
  await db.query('select public.set_current_session($1)', [ids.s28]);
  assert.equal((await one<{ is_current: boolean }>('select is_current from contact_list_members where id = $1', [m.id])).is_current, false);
  assert.equal((await one<{ n: number }>('select count(*)::int as n from sessions where is_current')).n, 1);
  await db.query('select public.set_current_session($1)', [ids.s29]);
  assert.equal((await one<{ is_current: boolean }>('select is_current from contact_list_members where id = $1', [m.id])).is_current, true);
});

test('backfill: typed sessions and fellowship names are matched; anything unknown is left for an executive', async () => {
  const p = await person('Typed Session');
  await db.query(`update contacts set fellowship = 'CCF NIFES' where id = $1`, [p]);
  const known = await member('committee-of-presidents', p, {});
  await db.query(`update contact_list_members set session = '2025/26' where id = $1`, [known.id]);
  const q = await person('Unknown Session');
  await db.query(`update contacts set fellowship = 'Nobody Knows' where id = $1`, [q]);
  const unknown = await member('committee-of-presidents', q, {});
  await db.query(`update contact_list_members set session = '2031/32' where id = $1`, [unknown.id]);

  await db.query('select public.link_member_sessions()');
  await db.query('select public.link_member_names()');
  const k = await one<{ session_id: string | null; fellowship_id: string | null; fellowship_name: string | null; seat: string | null }>('select session_id, fellowship_id, fellowship_name, seat from contact_list_members where id = $1', [known.id]);
  assert.equal(k.session_id, ids.s28);
  assert.equal(k.fellowship_id, 'fellowship-ccf-nifes');
  assert.match(k.fellowship_name ?? '', /^Campus Christian Fellowship/);
  assert.ok(k.seat);
  const u = await one<{ session_id: string | null; fellowship_id: string | null }>('select session_id, fellowship_id from contact_list_members where id = $1', [unknown.id]);
  assert.deepEqual(u, { session_id: null, fellowship_id: null });
});

test('the check lists seats that break a rule, before a rule is switched on', async () => {
  const d = await freshDb();
  await d.exec(`insert into sessions (generation_number, start_year, end_year, is_current) values (29, 2026, 2027, true)`);
  await d.exec('drop index contact_list_members_seat_cop');
  await d.exec(`insert into contacts (full_name) values ('One'), ('Two');
    insert into contact_list_members (contact_id, list_id, session_id, fellowship_id)
    select c.id, l.id, s.id, 'fellowship-rcf' from contacts c, contact_lists l, sessions s where l.slug = 'committee-of-presidents'`);
  const problems = (await d.query<{ list_slug: string; people: number }>('select list_slug, people from public.seat_rule_problems()')).rows;
  assert.deepEqual(problems, [{ list_slug: 'committee-of-presidents', people: 2 }]);
  const status = (await d.query<{ code: string; enforced: boolean }>('select code, enforced from public.seat_rules_status()')).rows;
  assert.equal(status.find((s) => s.code === 'cop')?.enforced, false);
  assert.equal(status.find((s) => s.code === 'hx')?.enforced, true);
  // 0010 refuses while the clash is there.
  const { readFileSync } = await import('node:fs');
  await assert.rejects(d.exec(readFileSync('supabase/migrations/0010_seat_rules.sql', 'utf8')), /could not create unique index/);
});

test('public read: only the current session’s Household Executives and Unit Assistants, never contact details', async () => {
  const d = await freshDb();
  await d.exec(`insert into sessions (generation_number, generation_name, theme, start_year, end_year, is_current) values
    (28, 'Old Ones', 'Past theme', 2025, 2026, false), (29, 'The Lord''s Watchmen', 'Watch', 2026, 2027, true)`);
  await d.exec(`
    insert into contacts (full_name, email, phone, birthday_day, birthday_month, notes, fellowship) values
      ('Current President', 'secret-current@example.com', '08011111111', 14, 3, 'private note', 'RCF'),
      ('Past President', 'secret-past@example.com', '08022222222', 1, 1, 'old note', 'SUCF'),
      ('Current Choir Assistant', 'ua@example.com', '08033333333', 2, 2, null, 'BSF'),
      ('Removed Officer', 'gone@example.com', null, null, null, null, null);
    insert into contact_list_members (contact_id, list_id, session_id, office_id, fellowship_name, photo_url)
      select c.id, l.id, s.id, o.id, 'Redeemed Christian Fellowship', 'https://res.cloudinary.com/demo/image/upload/p.jpg'
      from contacts c, contact_lists l, sessions s, household_offices o
      where c.full_name = 'Current President' and l.slug = 'household-executives' and s.generation_number = 29 and o.name = 'President';
    insert into contact_list_members (contact_id, list_id, session_id, office_id, fellowship_name)
      select c.id, l.id, s.id, o.id, 'Scripture Union Campus Fellowship'
      from contacts c, contact_lists l, sessions s, household_offices o
      where c.full_name = 'Past President' and l.slug = 'household-executives' and s.generation_number = 28 and o.name = 'President';
    insert into contact_list_members (contact_id, list_id, session_id, unit_id, fellowship_name)
      select c.id, l.id, s.id, u.id, 'Baptist Student Fellowship'
      from contacts c, contact_lists l, sessions s, units u
      where c.full_name = 'Current Choir Assistant' and l.slug = 'jccf-unit-assistants' and s.generation_number = 29 and u.name = 'Choir';
    insert into contact_list_members (contact_id, list_id, session_id, office_id, deleted_at)
      select c.id, l.id, s.id, o.id, now()
      from contacts c, contact_lists l, sessions s, household_offices o
      where c.full_name = 'Removed Officer' and l.slug = 'household-executives' and s.generation_number = 29 and o.name = 'Vice President';
  `);
  const anon = fakeSupabase(d, { role: 'anon' });
  const { data, error } = await anon.rpc('public_leadership');
  assert.equal(error, null);
  const text = JSON.stringify(data);
  assert.deepEqual(data.session, { generation_number: 29, generation_name: 'The Lord\'s Watchmen', label: '2026/2027', theme: 'Watch' });
  assert.deepEqual(data.executives, [{ full_name: 'Current President', office: 'President', fellowship: 'Redeemed Christian Fellowship', photo_url: 'https://res.cloudinary.com/demo/image/upload/p.jpg' }]);
  assert.deepEqual(data.assistants, [{ full_name: 'Current Choir Assistant', unit: 'Choir', fellowship: 'Baptist Student Fellowship' }]);
  for (const leak of ['Past President', 'Old Ones', 'Removed Officer', '@example.com', '0801', '0803', 'private note', 'birthday', 'email', 'phone']) {
    assert.ok(!text.includes(leak), leak);
  }
  // No current session at all: nothing.
  const none = await freshDb();
  assert.equal((await fakeSupabase(none, { role: 'anon' }).rpc('public_leadership')).data, null);
});

test('anon can read none of the tables behind it; executives can’t delete people or rewrite history', async () => {
  for (const t of ['sessions', 'household_offices', 'units', 'fellowship_aliases', 'audit_log', 'contacts', 'contact_list_members']) {
    assert.match(await deniedAs(db, 'anon', `select * from public.${t}`) ?? 'allowed', /permission denied/, t);
  }
  await as(db, 'authenticated', (tx) => tx.query(`insert into audit_log (actor, action, summary) values ('exec@example.com', 'added', 'Added Ada to Alumni')`), exec);
  const seen = await as(db, 'authenticated', (tx) => tx.query<{ n: number }>('select count(*)::int as n from audit_log'), exec);
  assert.ok(seen.rows[0].n >= 1);
  for (const sql of [`update audit_log set summary = 'x'`, 'delete from audit_log', 'delete from contacts', 'delete from contact_list_members']) {
    try { await as(db, 'authenticated', (tx) => tx.query(sql), exec); assert.fail(sql); } catch (e) { assert.match((e as Error).message, /permission denied/, sql); }
  }
  // Someone signed in but not an executive sees no history.
  const outsider = await as(db, 'authenticated', (tx) => tx.query<{ n: number }>('select count(*)::int as n from audit_log'), crypto.randomUUID());
  assert.equal(outsider.rows[0].n, 0);
});
