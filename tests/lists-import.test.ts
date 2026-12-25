import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { listBySlug, loadContext, loadMembers, type ListContext } from '@/lib/lists/data';
import { lookupKeys, matchHeadings, NO_DECISIONS, plan, readRows, template, type Decisions, type InRow } from '@/lib/lists/import';
import { importFacts, runListImport } from '@/lib/lists/import-run';
import { looksAlike, nameWords } from '@/lib/contacts/import';
import { addEntry } from '@/lib/lists/members';
import { freshDb } from './helpers/db';
import { fakeSupabase } from './helpers/fake-supabase';

// Part 5: importing a spreadsheet into one list.

let db: Awaited<ReturnType<typeof freshDb>>;
let sb: ReturnType<typeof fakeSupabase>;
let ctx: ListContext;
const ACTOR = 'exec@example.com';
const COP = 'committee-of-presidents';
const session = (n: number) => ctx.sessions.find((s) => s.generation_number === n)!.id;
const one = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
const decide = (d: Partial<Decisions>): Decisions => ({ ...NO_DECISIONS, ...d });
const review = async (slug: string, rows: InRow[], d: Partial<Decisions> = {}) => plan(ctx, slug, rows, await importFacts(sb, ctx, slug, lookupKeys(rows)), decide(d));
const go = (slug: string, rows: InRow[], d: Partial<Decisions> = {}, consent = true) => runListImport(sb, ctx, ACTOR, slug, { filename: 'test.xlsx', consent, rows, decisions: decide(d) });
const row = (n: number, values: InRow['values']): InRow => ({ row: n, values });

before(async () => {
  db = await freshDb();
  sb = fakeSupabase(db);
  await db.exec(`insert into sessions (generation_number, generation_name, start_year, end_year, is_current) values
    (12, 'Joel Company', 2008, 2009, false),
    (23, 'Heirs of Promise', 2019, 2021, false),
    (27, null, 2023, 2025, false),
    (28, null, 2025, 2026, false),
    (29, 'The Lord''s Watchmen', 2026, 2027, true)`);
  ctx = await loadContext(sb);
  const r = await addEntry(sb, ctx, ACTOR, COP, { person: { full_name: 'Tolu Ade', email: 'tolu@example.com' } }, { sessionId: session(29), fellowshipId: 'fellowship-rcf' });
  assert.equal(r.ok, true);
});

test('headings: any case, other common names, unknown ones left for the executive; templates per list', () => {
  assert.deepEqual(matchHeadings(['Full Name', 'E-mail', 'FELLOWSHIP', 'Session', 'Birthday', 'Shoe size'], COP), ['full_name', 'email', 'fellowship', 'session', 'birthday', null]);
  assert.deepEqual(matchHeadings(['Position', 'Title', 'Name'], 'school-officials'), ['position', 'title', 'full_name']);
  assert.deepEqual(matchHeadings(['Position'], 'alumni'), ['position_held']);
  assert.deepEqual(matchHeadings(['generation', 'generation_name', 'session', 'full_name'], 'alumni'), ['generation', 'generation_name', 'session', 'full_name']);
  assert.deepEqual(template('alumni')[0], ['generation', 'generation_name', 'session', 'position_held', 'full_name', 'email', 'phone', 'fellowship', 'birthday_day', 'birthday_month']);
  assert.deepEqual(template('household-executives')[0], ['generation', 'session', 'office', 'full_name', 'email', 'phone', 'fellowship', 'birthday_day', 'birthday_month', 'photo_file']);
  assert.deepEqual(template('fathers-of-the-land')[0], ['title', 'full_name', 'email', 'phone', 'note', 'birthday_day', 'birthday_month']);
  const { rows } = readRows([['Name', 'Birthday'], ['A', '14/03/1999'], ['', ''], ['B', '']], matchHeadings(['Name', 'Birthday'], COP));
  assert.deepEqual(rows.map((r) => r.row), [2, 4]);
});

test('birthdays (one column, year dropped; months as 3, March or Mar), sessions incl. two-year, fellowship aliases', async () => {
  const p = await review(COP, [
    row(2, { full_name: 'A One', fellowship: 'ALF (CACSA)', session: '2023/2024/2025', birthday: '14/03/1999' }),
    row(3, { full_name: 'B Two', fellowship: 'Baptist Students Fellowship', session: '2025/2026', birthday_day: '2', birthday_month: '3' }),
    row(4, { full_name: 'C Three', fellowship: 'gsf', session: '2026/2027', birthday_day: '5', birthday_month: 'March' }),
    row(5, { full_name: 'D Four', fellowship: 'ASF', session: '29th', birthday_day: '6', birthday_month: 'mar' }),
    row(6, { full_name: 'E Five', fellowship: 'RCF', session: '2026/27', birthday: '31 Feb' }),
  ]);
  const [a, b, c, d, e] = p.rows;
  assert.deepEqual([a.status, a.entry!.fellowship_id, a.entry!.session, a.person!.birthday_day, a.person!.birthday_month], ['new', 'fellowship-alf', '2023/2024/2025', 14, 3]);
  assert.deepEqual([b.entry!.fellowship_id, b.entry!.session, b.person!.birthday_month], ['fellowship-bsf', '2025/2026', 3]);
  assert.deepEqual([c.person!.birthday_month, d.person!.birthday_month, d.entry!.session], [3, 3, '2026/2027']);
  assert.equal(e.status, 'problem');
  assert.match(e.problems[0], /birthday/);
});

test('a seat someone else holds: asked, never replaced without a choice', async () => {
  const rows = [row(2, { full_name: 'David Oke', fellowship: 'RCF', session: '2026/2027' })];
  const p = await review(COP, rows);
  assert.equal(p.rows[0].status, 'clash');
  assert.equal(p.rows[0].holder!.name, 'Tolu Ade');
  assert.equal(p.blocking, 1);

  const refused = await go(COP, rows);
  assert.equal(refused.ok, false);
  assert.equal(await one(`select 1 from contacts where full_name = 'David Oke'`), undefined, 'nothing written');

  const kept = await go(COP, rows, { clash: { 2: 'keep' } });
  assert.equal(kept.ok, true);
  assert.deepEqual(kept.ok && kept.skipped.map((s) => s.reason), ['Tolu Ade keeps President, RCF, 2026/2027']);
  assert.equal(await one(`select 1 from contacts where full_name = 'David Oke'`), undefined);

  const replaced = await go(COP, rows, { clash: { 2: 'replace' } });
  assert.equal(replaced.ok && replaced.replaced, 1);
  const cop = await loadMembers(sb, ctx, listBySlug(ctx, COP)!.id);
  assert.deepEqual(cop.filter((m) => m.fellowshipId === 'fellowship-rcf' && m.sessionId === session(29)).map((m) => m.name), ['David Oke']);
  assert.ok(await one(`select 1 from contacts where full_name = 'Tolu Ade' and deleted_at is null`), 'Tolu stays in contacts');
  assert.ok(await one(`select 1 from audit_log where action = 'replaced in seat' and summary like 'Replaced Tolu Ade with David Oke%'`));
});

test('already in this seat: fill in missing details (default) or replace them with the file', async () => {
  await db.exec(`update contacts set phone = '0801 000 0000' where full_name = 'David Oke'`);
  const rows = [row(2, { full_name: 'David Oke', phone: '0801 000 0000', email: 'david@example.com', fellowship: 'RCF', session: '2026/2027', birthday_day: '1', birthday_month: 'Jan' })];
  assert.equal((await review(COP, rows)).rows[0].status, 'same');
  const fill = await go(COP, rows);
  assert.equal(fill.ok && fill.same, 1);
  const after = await one<{ email: string; birthday_day: number }>(`select email, birthday_day from contacts where full_name = 'David Oke'`);
  assert.deepEqual([after!.email, after!.birthday_day], ['david@example.com', 1]);

  // Fill never overwrites; replace does (empty cells still erase nothing).
  const again = [row(2, { full_name: 'David Oke', email: 'david@example.com', fellowship: 'RCF', session: '2026/2027', birthday_day: '9', birthday_month: 'Sep' })];
  await go(COP, again);
  assert.equal((await one<{ birthday_day: number }>(`select birthday_day from contacts where full_name = 'David Oke'`))!.birthday_day, 1);
  await go(COP, again, { mode: 'replace' });
  const r = await one<{ birthday_day: number; phone: string }>(`select birthday_day, phone from contacts where full_name = 'David Oke'`);
  assert.deepEqual([r!.birthday_day, r!.phone], [9, '0801 000 0000']);
});

test('two rows for one seat: pick one; the other is skipped', async () => {
  const rows = [row(2, { full_name: 'P One', fellowship: 'WCF', session: '2026/2027' }), row(3, { full_name: 'P Two', fellowship: 'WCF', session: '2026/27' })];
  const p = await review(COP, rows);
  assert.deepEqual(p.rows.map((r) => r.status), ['twice', 'twice']);
  const seat = p.rows[0].seat!;
  const picked = await review(COP, rows, { pick: { [seat]: 3 } });
  assert.deepEqual(picked.rows.map((r) => r.status), ['skipped', 'new']);
  assert.equal(picked.blocking, 0);
});

test('couldn’t match: choose, skip, or tick “Create session”', async () => {
  const rows = [row(2, { full_name: 'Q One', fellowship: 'Nowhere Fellowship', session: '2027/2028' })];
  const p = await review(COP, rows);
  assert.equal(p.rows[0].status, 'unmatched');
  const s = p.rows[0].unmatched.find((u) => u.field === 'session')!;
  assert.deepEqual(s.newSession, { label: '2027/2028', start: 2027, end: 2028, generation: 30 });
  assert.equal((await review(COP, rows, { create: ['2027/2028'] })).rows[0].status, 'unmatched', 'the fellowship still needs choosing');
  const fixed = { create: ['2027/2028'], fixes: { 2: { fellowshipId: 'fellowship-wcf' } } };
  assert.equal((await review(COP, rows, fixed)).rows[0].status, 'new');
  const r = await go(COP, rows, fixed);
  assert.deepEqual(r.ok && r.sessions, ['2027/2028']);
  const made = await one<{ generation_number: number; is_current: boolean }>(`select generation_number, is_current from sessions where label = '2027/2028'`);
  assert.deepEqual([made!.generation_number, made!.is_current], [30, false]);
  ctx = await loadContext(sb);
});

test('invalid session labels explain the required consecutive full-year format', async () => {
  const p = await review(COP, [row(2, { full_name: 'Bad Session', fellowship: 'RCF', session: '2025-2026' })]);
  assert.equal(p.rows[0].status, 'problem');
  assert.match(p.rows[0].problems.join(' '), /Expected YYYY\/YYYY/);
});

test('alumni generation rows link to sessions and mismatches are skipped', async () => {
  const rows = [
    row(2, { full_name: 'Alumni Twelve', generation: '12', generation_name: 'Joel Company', session: '2008/2009', position_held: 'President' }),
    row(3, { full_name: 'Alumni Twenty Three', generation: '23', generation_name: 'Heirs of Promise', session: '2019/2020/2021', position_held: 'General Secretary' }),
    row(4, { full_name: 'Alumni Mismatch', generation: '12', session: '2009/2010', position_held: 'Treasurer' }),
    row(5, { full_name: 'Alumni Missing', generation: '26', session: '2023/2024', position_held: 'Treasurer' }),
  ];
  const p = await review('alumni', rows);
  assert.equal(p.rows[0].status, 'new');
  assert.equal(p.rows[0].entry!.session_id, session(12));
  assert.equal(p.rows[0].entry!.session, '2008/2009');
  assert.equal(p.rows[1].status, 'new');
  assert.equal(p.rows[1].entry!.session_id, session(23));
  assert.equal(p.rows[1].entry!.session, '2019/2020/2021');
  assert.equal(p.rows[2].status, 'problem');
  assert.match(p.rows[2].problems.join(' '), /Session label disagrees/);
  assert.equal(p.rows[3].status, 'problem');
  assert.match(p.rows[3].problems.join(' '), /generation 26 has no session row yet/);
  const r = await go('alumni', rows);
  assert.equal(r.ok, true);
  assert.equal(r.ok && r.skipped.length, 2);
});

test('people: matched by email, then name + phone; a name alone is a possible duplicate, skipped unless chosen', async () => {
  await db.exec(`insert into contacts (full_name, phone) values ('Ngozi Eze', '0809 111 2222'), ('Same Name', null)`);
  const rows = [
    row(2, { full_name: 'Tolu Ade', email: 'TOLU@example.com', position_held: 'Secretary' }),
    row(3, { full_name: 'ngozi  eze', phone: '+234 809 111 2222', position_held: 'Treasurer' }),
    row(4, { full_name: 'Same Name', position_held: 'PRO' }),
  ];
  const p = await review('alumni', rows);
  assert.deepEqual(p.rows.map((r) => r.status), ['update', 'update', 'dupe']);
  assert.equal(p.rows[0].who.kind === 'existing' && p.rows[0].who.name, 'Tolu Ade');
  const r = await go('alumni', rows);
  assert.equal(r.ok && r.created, 0);
  assert.deepEqual(r.ok && r.skipped.map((s) => s.row), [4]);
  assert.equal((await review('alumni', rows, { dupes: { 4: 'new' } })).rows[2].status, 'new');
});

test('name words and look-alikes: initials ignored, any order, same birthday needed', () => {
  assert.deepEqual(nameWords('Orijagbemila E. Oluwatukesi'), ['orijagbemila', 'oluwatukesi']);
  assert.deepEqual(nameWords('  Adéọlá  J. Ade '), ['adeola', 'ade']);
  const b = (full_name: string, birthday_day: number | null = 31, birthday_month: number | null = 12) => ({ full_name, birthday_day, birthday_month });
  assert.equal(looksAlike(b('Orijagbemila E. Oluwatukesi'), b('Orijagbemila Oluwatukesi Eliezer')), true);
  assert.equal(looksAlike(b('Oyedeji Oluwaseun J.'), b('Oyedeji John Oluwaseun')), true);
  assert.equal(looksAlike(b('Christos Oluyemi'), b('Oluyemi Christos Iniade')), true);
  assert.equal(looksAlike(b('Orijagbemila E. Oluwatukesi'), b('Orijagbemila Oluwatukesi Eliezer', 30)), false, 'another birthday');
  assert.equal(looksAlike(b('Michael Ade'), b('Michael Oke')), false, 'one word in common');
  assert.equal(looksAlike(b('Same Person', null, null), b('Same Person', null, null)), false, 'no birthday');
});

test('a file with emails still finds people already in contacts without one (same name, or birthday + name)', async () => {
  await db.exec(`insert into contacts (full_name, birthday_day, birthday_month) values ('Orijagbemila E. Oluwatukesi', 31, 12), ('Odeh Marvellous Heritage', 5, 12)`);
  const rows = [
    row(2, { full_name: 'Orijagbemila Oluwatukesi Eliezer', email: 'oriji@example.com', birthday: '31 December', position_held: 'Secretary' }),
    row(3, { full_name: 'Odeh Marvellous Heritage', email: 'odeh@example.com', position_held: 'PRO' }),
    row(4, { full_name: 'Orijagbemila Somebody Else', email: 'else@example.com', birthday: '31 December', position_held: 'Treasurer' }),
  ];
  const p = await review('alumni', rows);
  assert.deepEqual(p.rows.map((r) => [r.status, r.dupe?.name ?? null, r.dupeBy ?? null]), [
    ['dupe', 'Orijagbemila E. Oluwatukesi', 'birthday'],
    ['dupe', 'Odeh Marvellous Heritage', 'name'],
    ['new', null, null],
  ]);
  // “It’s the same person”: their email is filled in, and nobody is added twice.
  const before = await one<{ n: number }>(`select count(*)::int as n from contacts`);
  const r = await go('alumni', rows, { dupes: { 2: 'same', 3: 'same' } });
  assert.equal(r.ok && r.created, 1);
  assert.equal((await one<{ n: number }>(`select count(*)::int as n from contacts`))!.n, before!.n + 1);
  const oriji = await one<{ email: string; full_name: string }>(`select email, full_name from contacts where full_name like 'Orijagbemila E.%'`);
  assert.equal(oriji!.email, 'oriji@example.com');
});

test('consent is required, and the import is in the change history', async () => {
  const r = await go('fathers-of-the-land', [row(2, { title: 'Pastor', full_name: 'Father One' })], {}, false);
  assert.equal(r.ok, false);
  const ok = await go('fathers-of-the-land', [row(2, { title: 'Pastor', full_name: 'Father One', note: 'Patron' })]);
  assert.equal(ok.ok && ok.created, 1);
  const f = await one<{ title: string; notes: string }>(`select title, notes from contacts where full_name = 'Father One'`);
  assert.deepEqual([f!.title, f!.notes], ['Pastor', 'Patron']);
  assert.ok(await one(`select 1 from audit_log where action = 'imported' and list_slug = 'fathers-of-the-land' and summary like 'Imported test.xlsx into Fathers of the Land: 1 new person%'`));
  assert.ok(await one(`select 1 from import_batches where consent_confirmed and filename = 'test.xlsx'`));
});
