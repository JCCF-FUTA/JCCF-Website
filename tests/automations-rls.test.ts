import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { as, deniedAs, freshDb, makeExecutive } from './helpers/db';

// Step 5: the new tables are executives-only; anon gets nothing at all.

const TABLES = ['scheduled_messages', 'scheduled_deliveries', 'automation_settings', 'announcements', 'notification_log', 'resend_usage'];
let db: Awaited<ReturnType<typeof freshDb>>;
before(async () => { db = await freshDb(); });

test('anon cannot read or change any automation table', async () => {
  for (const t of TABLES) {
    assert.match(await deniedAs(db, 'anon', `select * from public.${t}`) ?? 'allowed', /permission denied/, `select ${t}`);
    assert.match(await deniedAs(db, 'anon', `delete from public.${t}`) ?? 'allowed', /permission denied/, `delete ${t}`);
  }
  assert.match(await deniedAs(db, 'anon', `update public.automation_settings set test_mode = false`) ?? 'allowed', /permission denied/);
});

test('signed in but not an executive: no rows; an executive: the settings row, test mode on', async () => {
  const stranger = crypto.randomUUID();
  const none = await as(db, 'authenticated', (tx) => tx.query(`select * from public.automation_settings`), stranger);
  assert.equal(none.rows.length, 0);
  const exec = await makeExecutive(db);
  const mine = await as(db, 'authenticated', (tx) => tx.query<{ test_mode: boolean; paused_all: boolean }>(`select test_mode, paused_all from public.automation_settings`), exec);
  assert.deepEqual(mine.rows, [{ test_mode: true, paused_all: false }]);
});

test('anon cannot call the server-only functions', async () => {
  assert.match(await deniedAs(db, 'anon', `select public.resend_usage_add(1)`) ?? 'allowed', /permission denied/);
  assert.match(await deniedAs(db, 'anon', `select public.newsletter_release_budget(1)`) ?? 'allowed', /permission denied/);
  assert.match(await deniedAs(db, 'anon', `select * from public.greeting_people(array['a@example.com'])`) ?? 'allowed', /permission denied/);
});

test('planning the same message twice is refused by the database', async () => {
  const ins = `insert into public.scheduled_messages (kind, ref, offset_days, due_date, send_at) values ('reminder', 'p1', 7, '2027-04-01', '2027-04-01T06:00:00Z')`;
  await db.exec(ins);
  await assert.rejects(db.exec(ins), /duplicate key/);
});
