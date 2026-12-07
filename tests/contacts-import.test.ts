import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { runImport, type ImportInput } from '@/lib/contacts/import-run';
import { freshDb } from './helpers/db';
import { fakeSupabase } from './helpers/fake-supabase';

// Writing a spreadsheet import (lib/contacts/import-run.ts) against migration 0006.

let db: Awaited<ReturnType<typeof freshDb>>;
let sb: ReturnType<typeof fakeSupabase>;
before(async () => {
  db = await freshDb();
  sb = fakeSupabase(db);
  await db.exec(`insert into contacts (full_name, email, phone, fellowship) values
    ('Existing Person', 'exists@example.com', null, null),
    ('Phone Match', null, '0802 333 4444', 'RCF')`);
});

const rows = [
  { full_name: 'Ada Example', email: 'ADA@Example.com', phone: '+234 801 234 5678', list: 'committee-of-presidents', position: 'President', fellowship: 'SUCF', session: '2025/26', birthday_day: '14', birthday_month: 'Mar' },
  { full_name: 'Ada Example', email: 'ada@example.com', list: 'Alumni', position: 'President', session: '2023/2024' },
  { full_name: 'Existing Person (new spelling)', email: 'exists@example.com', list: 'school officials', position: 'Registrar', fellowship: 'FCS', birthday: '1999-02-28' },
  { full_name: 'phone match', phone: '+234 802 333 4444', list: 'alumni', birthday_day: '29', birthday_month: '2' },
  { full_name: 'No Contact Info', list: '' },
  { full_name: 'Bad Email', email: 'nope', list: 'alumni' },
  { full_name: 'Skipped By Me', email: 'skip@example.com', list: 'alumni' },
].map((values, i) => ({ row: i + 2, values, skip: i === 6 }));
const run = (input: Partial<ImportInput>) =>
  runImport(sb, { filename: 't.csv', mode: 'update', consent: true, defaultList: 'household-executives', rows, ...input }, 'exec@example.com');
const count = async (sql: string) => (await db.query<{ n: number }>(sql)).rows[0].n;

test('without the consent tick nothing is written', async () => {
  const res = await run({ consent: false });
  assert.equal(res.ok, false);
  assert.equal(await count('select count(*)::int as n from contacts'), 2);
});

test('first import: rows for one person merge, matches by email or name + phone, problems reported', async () => {
  const res = await run({});
  assert.ok(res.ok);
  assert.deepEqual({ created: res.created, updated: res.updated, skipped: res.skipped, entries: res.entries }, { created: 2, updated: 2, skipped: 2, entries: 5 });
  assert.deepEqual(res.problems, [{ row: 7, reason: 'Not a valid email' }]);

  const { rows: people } = await db.query(`select full_name, email::text, phone, fellowship, birthday_day, birthday_month from contacts order by full_name`);
  assert.deepEqual(people, [
    { full_name: 'Ada Example', email: 'ada@example.com', phone: '+234 801 234 5678', fellowship: 'SUCF', birthday_day: 14, birthday_month: 3 },
    { full_name: 'Existing Person (new spelling)', email: 'exists@example.com', phone: null, fellowship: 'FCS', birthday_day: 28, birthday_month: 2 },
    { full_name: 'No Contact Info', email: null, phone: null, fellowship: null, birthday_day: null, birthday_month: null },
    { full_name: 'phone match', email: null, phone: '+234 802 333 4444', fellowship: 'RCF', birthday_day: 29, birthday_month: 2 },
  ]);
  const { rows: entries } = await db.query(`select c.full_name, l.slug, m.position, m.session, m.is_current from contact_list_members m
    join contacts c on c.id = m.contact_id join contact_lists l on l.id = m.list_id order by c.full_name, l.slug`);
  assert.deepEqual(entries, [
    { full_name: 'Ada Example', slug: 'alumni', position: 'President', session: '2023/2024', is_current: true },
    { full_name: 'Ada Example', slug: 'committee-of-presidents', position: 'President', session: '2025/2026', is_current: true },
    { full_name: 'Existing Person (new spelling)', slug: 'school-officials', position: 'Registrar', session: null, is_current: true },
    { full_name: 'No Contact Info', slug: 'household-executives', position: null, session: null, is_current: true },
    { full_name: 'phone match', slug: 'alumni', position: null, session: null, is_current: true },
  ]);
  const { rows: batches } = await db.query(`select uploaded_by, filename, row_count, created_count, updated_count, skipped_count, consent_confirmed from import_batches`);
  assert.deepEqual(batches, [{ uploaded_by: 'exec@example.com', filename: 't.csv', row_count: 7, created_count: 2, updated_count: 2, skipped_count: 2, consent_confirmed: true }]);
});

test('the same file again: nobody twice (except a row with no email or phone, which can’t be matched)', async () => {
  const res = await run({});
  assert.ok(res.ok);
  assert.deepEqual({ created: res.created, updated: res.updated, entries: res.entries, already: res.already }, { created: 1, updated: 3, entries: 1, already: 4 });
  assert.equal(await count(`select count(*)::int as n from contacts where email = 'ada@example.com'`), 1);
});

test('skip mode leaves matched people out entirely', async () => {
  const res = await run({ mode: 'skip', defaultList: null, filename: 's.csv', rows: [
    { row: 2, values: { full_name: 'Ada Renamed', email: 'ada@example.com', list: 'fathers-of-the-land' }, skip: false },
    { row: 3, values: { full_name: 'Brand New', email: 'new@example.com', list: 'fathers-of-the-land', birthday: '14 March 1990' }, skip: false },
  ] });
  assert.ok(res.ok);
  assert.deepEqual({ created: res.created, updated: res.updated, skipped: res.skipped, entries: res.entries }, { created: 1, updated: 0, skipped: 1, entries: 1 });
  assert.deepEqual((await db.query(`select full_name from contacts where email = 'ada@example.com'`)).rows, [{ full_name: 'Ada Example' }]);
  // The year in a "14 March 1990" cell is thrown away.
  assert.deepEqual((await db.query(`select birthday_day, birthday_month from contacts where email = 'new@example.com'`)).rows, [{ birthday_day: 14, birthday_month: 3 }]);
});

test('a row with an email matches by email first, even if its name and phone fit someone else', async () => {
  const res = await run({ defaultList: null, filename: 'c.csv', rows: [
    { row: 2, values: { full_name: 'phone match', phone: '08023334444', email: 'ada@example.com', list: 'alumni' }, skip: false },
  ] });
  assert.ok(res.ok);
  assert.deepEqual({ created: res.created, updated: res.updated }, { created: 0, updated: 1 });
});

test('the import never looked anyone up by email in a request URL', () => {
  for (const r of sb.requests) assert.doesNotMatch(r.url, /@|%40/, r.url);
});
