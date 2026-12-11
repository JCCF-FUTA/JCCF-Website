import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import readXlsxFile from 'read-excel-file/node';
import { listBySlug, listSummaries, loadContext, loadMembers, type ListContext } from '@/lib/lists/data';
import { householdExport, gridExport } from '@/lib/lists/export-run';
import { addEntry, copyToAlumni } from '@/lib/lists/members';
import { cell, exportColumns, TEMPLATES } from '@/lib/lists/templates';
import { freshDb } from './helpers/db';
import { fakeSupabase } from './helpers/fake-supabase';

// Household Executives exports (Part 3) and adding people with the seat check in the app.

let db: Awaited<ReturnType<typeof freshDb>>;
let sb: ReturnType<typeof fakeSupabase>;
let ctx: ListContext;
const ACTOR = 'exec@example.com';
const office = (name: string) => ctx.offices.find((o) => o.name === name)!.id;
const session = (n: number) => ctx.sessions.find((s) => s.generation_number === n)!.id;
const text = (b: Uint8Array | string) => (typeof b === 'string' ? b : new TextDecoder().decode(b));

before(async () => {
  db = await freshDb();
  sb = fakeSupabase(db);
  await db.exec(`insert into sessions (generation_number, generation_name, start_year, end_year, is_current) values
    (27, 'Older', 2023, 2025, false), (28, null, 2025, 2026, false), (29, 'The Lord''s Watchmen', 2026, 2027, true)`);
  ctx = await loadContext(sb);
  const add = async (name: string, email: string, gen: number, off: string, extra: Record<string, unknown> = {}) => {
    const r = await addEntry(sb, ctx, ACTOR, 'household-executives', { person: { full_name: name, email, phone: '0801 000 0000', birthday_day: 3, birthday_month: 4, ...extra } }, { sessionId: session(gen), officeId: office(off), fellowshipId: 'fellowship-rcf' });
    assert.equal(r.ok, true, JSON.stringify(r));
  };
  await add('Gs TwentySeven', 'gs27@example.com', 27, 'General Secretary');
  await add('Gs TwentyEight', 'gs28@example.com', 28, 'General Secretary');
  await add('Gs TwentyNine', 'gs29@example.com', 29, 'General Secretary');
  await add('Pres TwentyNine', 'p29@example.com', 29, 'President');
  await add('Drama TwentyEight', 'd28@example.com', 28, 'Drama Coordinator');
  await add('Deleted Person', 'deleted@example.com', 29, 'Vice President');
  await db.exec(`update contacts set deleted_at = now(), deleted_by = 'exec@example.com' where full_name = 'Deleted Person'`);
  await db.exec(`update contact_list_members set deleted_at = now() where contact_id = (select id from contacts where full_name = 'Deleted Person')`);
});

test('one office: everyone who held it, newest first; no contact details unless asked', async () => {
  const f = await householdExport(sb, ctx, ACTOR, { what: 'office', officeId: office('General Secretary'), contact: false, format: 'xlsx' });
  assert.match(f.filename, /^JCCF-Household-General-Secretary-\d{4}-\d{2}-\d{2}\.xlsx$/);
  const sheets = await readXlsxFile(Buffer.from(f.body as Uint8Array));
  assert.equal(sheets.length, 1);
  assert.deepEqual(sheets[0].data[0], ['generation', 'session', 'office', 'full_name', 'fellowship']);
  assert.deepEqual(sheets[0].data.slice(1).map((r) => r[3]), ['Gs TwentyNine', 'Gs TwentyEight', 'Gs TwentySeven']);
  assert.equal(sheets[0].data[3][1], '2023/2025'); // a two-year session
  for (const leak of ['@example.com', '0801', 'Apr']) assert.ok(!text(f.body).includes(leak), leak);
});

test('all offices: one sheet per office in office order; deleted people never appear', async () => {
  const f = await householdExport(sb, ctx, ACTOR, { what: 'all-offices', contact: true, format: 'xlsx' });
  assert.match(f.filename, /^JCCF-Household-All-Offices-/);
  const sheets = await readXlsxFile(Buffer.from(f.body as Uint8Array));
  assert.deepEqual(sheets.map((s) => s.sheet), ctx.offices.map((o) => o.name.replace(/\//g, '-').slice(0, 31)));
  const gs = sheets.find((s) => s.sheet === 'General Secretary')!;
  assert.deepEqual(gs.data[0], ['generation', 'session', 'office', 'full_name', 'fellowship', 'email', 'phone', 'birthday']);
  assert.deepEqual(gs.data.slice(1).map((r) => r[0]), [29, 28, 27]);
  assert.equal(gs.data[1][5], 'gs29@example.com');
  assert.ok(!text(f.body).includes('Deleted Person'));
});

test('by generation, with a session range; CSV puts it in one file', async () => {
  const f = await householdExport(sb, ctx, ACTOR, { what: 'by-generation', from: 28, to: 29, contact: false, format: 'xlsx' });
  const sheets = await readXlsxFile(Buffer.from(f.body as Uint8Array));
  assert.deepEqual(sheets.map((s) => s.sheet), ['29th 2026-2027', '28th 2025-2026']);
  assert.deepEqual(sheets[0].data.slice(1).map((r) => r[2]), ['President', 'General Secretary']); // office order
  assert.ok(!text(f.body).includes('TwentySeven'));

  const csv = await householdExport(sb, ctx, ACTOR, { what: 'all-offices', contact: false, format: 'csv' });
  assert.match(csv.filename, /\.csv$/);
  const lines = text(csv.body).replace('﻿', '').split('\r\n');
  assert.equal(lines[0], 'generation,session,office,full_name,fellowship');
  assert.equal(lines.length, 1 + 5);
  assert.match(lines[1], /^29,2026\/2027,President,Pres TwentyNine/);
});

test('every export is in the change history, with whether contact details were included', async () => {
  await gridExport(sb, ctx, ACTOR);
  const { rows } = await db.query<{ actor: string; summary: string; after: { contact_details: boolean; what: string } }>(
    `select actor, summary, after from audit_log where action = 'exported' order by id`);
  assert.equal(rows.length, 5);
  assert.ok(rows.every((r) => r.actor === ACTOR));
  assert.deepEqual(rows.map((r) => r.after.contact_details), [false, true, false, false, false]);
  assert.match(rows[1].summary, /all offices, all sessions, with email, phone and birthday/);
  assert.equal(rows[4].after.what, 'grid');
});

test('the grid: sessions as rows, offices as columns, empty seats empty', async () => {
  const f = await gridExport(sb, ctx, ACTOR);
  const [sheet] = await readXlsxFile(Buffer.from(f.body as Uint8Array));
  assert.equal(sheet.data[0][0], 'Session');
  assert.equal(sheet.data[0][1], 'President');
  assert.match(String(sheet.data[1][0]), /^29th · 2026\/2027/);
  assert.equal(sheet.data[1][1], 'Pres TwentyNine');
  assert.equal(sheet.data[1][2], null); // Vice President: the only holder is deleted
});

test('adding someone to a filled seat asks first; replacing removes only that entry', async () => {
  const before = (await db.query<{ n: number }>('select count(*)::int as n from contacts')).rows[0].n;
  const clash = await addEntry(sb, ctx, ACTOR, 'household-executives', { person: { full_name: 'Second GS' } }, { sessionId: session(29), officeId: office('General Secretary') });
  assert.ok(!clash.ok && 'clash' in clash);
  assert.equal(clash.clash.name, 'Gs TwentyNine');
  assert.equal((await db.query<{ n: number }>('select count(*)::int as n from contacts')).rows[0].n, before, 'nobody saved until they choose');

  const replaced = await addEntry(sb, ctx, ACTOR, 'household-executives', { person: { full_name: 'Second GS' } }, { sessionId: session(29), officeId: office('General Secretary') }, true);
  assert.equal(replaced.ok, true);
  const old = (await db.query<{ deleted_at: string | null; c_deleted: string | null }>(
    `select m.deleted_at, c.deleted_at as c_deleted from contact_list_members m join contacts c on c.id = m.contact_id where c.full_name = 'Gs TwentyNine'`)).rows[0];
  assert.ok(old.deleted_at, 'old seat entry removed');
  assert.equal(old.c_deleted, null, 'still in contacts');
  const h = (await db.query<{ summary: string }>(`select summary from audit_log where action = 'replaced in seat'`)).rows;
  assert.match(h[0].summary, /^Replaced Gs TwentyNine with Second GS/);
});

test('Copy to Alumni keeps the position, session and fellowship; twice adds nobody twice', async () => {
  const ids = (await db.query<{ id: string }>(`select m.id from contact_list_members m join contacts c on c.id = m.contact_id where c.full_name in ('Pres TwentyNine', 'Drama TwentyEight') and m.deleted_at is null`)).rows.map((r) => r.id);
  assert.deepEqual(await copyToAlumni(sb, ctx, ACTOR, ids), { copied: 2, already: 0 });
  assert.deepEqual(await copyToAlumni(sb, ctx, ACTOR, ids), { copied: 0, already: 2 });
  const { rows } = await db.query<{ position: string; session: string; fellowship_id: string }>(
    `select m.position, m.session, m.fellowship_id from contact_list_members m join contact_lists l on l.id = m.list_id where l.slug = 'alumni' order by m.position`);
  assert.deepEqual(rows, [{ position: 'Drama Coordinator', session: '2025/2026', fellowship_id: 'fellowship-rcf' }, { position: 'President', session: '2026/2027', fellowship_id: 'fellowship-rcf' }]);
});

test('the lists home: current people and empty seats in the current session', async () => {
  const all = await listSummaries(sb, ctx);
  const hx = all.find((x) => x.list.slug === 'household-executives')!;
  // 29th: General Secretary and President filled (the deleted Vice President doesn't count).
  assert.equal(hx.seats, ctx.offices.length);
  assert.equal(hx.empty, ctx.offices.length - 2);
  assert.equal(hx.current, 2);
  const cop = all.find((x) => x.list.slug === 'committee-of-presidents')!;
  assert.equal(cop.seats, ctx.fellowships.length);
  assert.equal(all.find((x) => x.list.slug === 'fathers-of-the-land')!.seats, null);
});

test('the selection’s CSV: the list’s own columns, contact details only when ticked', async () => {
  for (const slug of Object.keys(TEMPLATES)) {
    const off = exportColumns(slug, false);
    for (const c of ['email', 'phone', 'birthday_day', 'birthday_month', 'note', 'photo_file']) assert.ok(!off.includes(c as never), `${slug} ${c}`);
    assert.ok(off.includes('full_name'));
  }
  assert.deepEqual(exportColumns('household-executives', true), ['generation', 'session', 'office', 'full_name', 'email', 'phone', 'fellowship', 'birthday_day', 'birthday_month']);
  const list = listBySlug(ctx, 'household-executives')!;
  const gs = (await loadMembers(sb, ctx, list.id)).find((m) => m.name === 'Gs TwentyEight')!;
  assert.deepEqual(exportColumns('household-executives', false).map((c) => cell(gs, c)), [28, '2025/2026', 'General Secretary', 'Gs TwentyEight', gs.fellowshipName]);
  assert.ok(gs.fellowshipName);
});
