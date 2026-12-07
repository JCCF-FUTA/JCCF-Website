import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { before, test } from 'node:test';
import { as, deniedAs, freshDb, makeExecutive } from './helpers/db';
import { fakeSupabase } from './helpers/fake-supabase';

// Migration 0006: the contact tables are private. Anonymous visitors (the website's public key) get
// nothing; signed-in users who aren't executives see no rows. The live check against a real project,
// from outside, is `npm run check:contacts-rls`.
const PRIVATE = ['contacts', 'contact_list_members', 'import_batches'] as const;

let db: Awaited<ReturnType<typeof freshDb>>;
let exec: string;
before(async () => {
  db = await freshDb();
  exec = await makeExecutive(db);
  await db.exec(`
    insert into contacts (full_name, email, birthday_day, birthday_month) values ('Private Person', 'private@example.com', 14, 3);
    insert into contact_list_members (contact_id, list_id) select c.id, l.id from contacts c, contact_lists l where l.slug = 'alumni';
    insert into import_batches (uploaded_by, filename, consent_confirmed) values ('exec@example.com', 'people.xlsx', true);
  `);
});

test('anon cannot read, add, change or delete contacts, contact_list_members or import_batches', async () => {
  for (const t of PRIVATE) {
    assert.match(await deniedAs(db, 'anon', `select * from public.${t}`) ?? 'allowed', /permission denied/, `select ${t}`);
    assert.match(await deniedAs(db, 'anon', `delete from public.${t}`) ?? 'allowed', /permission denied/, `delete ${t}`);
  }
  assert.match(await deniedAs(db, 'anon', `insert into public.contacts (full_name) values ('Probe')`) ?? 'allowed', /permission denied/);
  assert.match(await deniedAs(db, 'anon', `update public.contacts set full_name = 'Changed'`) ?? 'allowed', /permission denied/);
  assert.match(await deniedAs(db, 'anon', `insert into public.import_batches (filename, consent_confirmed) values ('x', true)`) ?? 'allowed', /permission denied/);
});

test('through the API client as anon: an error and no rows', async () => {
  const anon = fakeSupabase(db, { role: 'anon' });
  for (const t of PRIVATE) {
    const { data, error } = await anon.from(t).select('*');
    assert.equal(data, null, t);
    assert.match(error?.message ?? '', /permission denied/, t);
  }
});

test('supabase/tests/0006_contacts_rls.sql: RLS on, no anon privileges, one policy each', async () => {
  const sql = readFileSync('supabase/tests/0006_contacts_rls.sql', 'utf8');
  const { rows } = await db.query<Record<string, unknown>>(sql);
  assert.equal(rows.length, 4);
  for (const r of rows) {
    assert.deepEqual({ rls_on: r.rls_on, anon_select: r.anon_select, anon_insert: r.anon_insert, anon_update: r.anon_update, anon_delete: r.anon_delete },
      { rls_on: true, anon_select: false, anon_insert: false, anon_update: false, anon_delete: false }, String(r.table));
    assert.equal(Number(r.policies), 1, String(r.table));
  }
});

test('a signed-in user who is not an executive sees no rows; an executive sees them', async () => {
  const count = (user: string, t: string) => as(db, 'authenticated', (tx) => tx.query<{ n: number }>(`select count(*)::int as n from public.${t}`), user);
  const outsider = crypto.randomUUID();
  for (const t of PRIVATE) {
    assert.equal((await count(outsider, t)).rows[0].n, 0, t);
    assert.equal((await count(exec, t)).rows[0].n, 1, t);
  }
});
