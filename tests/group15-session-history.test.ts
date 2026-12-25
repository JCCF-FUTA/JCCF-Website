import assert from 'node:assert/strict';
import { test } from 'node:test';
import { freshDb } from './helpers/db';

test('Group 15 inserts past sessions without changing the current session or RLS policies', async () => {
  const db = await freshDb({ keepSessionHistory: true });
  const sessions = (await db.query<{ generation_number: number; generation_name: string | null; label: string; is_current: boolean }>(
    'select generation_number, generation_name, label, is_current from public.sessions order by generation_number',
  )).rows;

  assert.equal(sessions.length, 29);
  assert.deepEqual(sessions[22], {
    generation_number: 23, generation_name: 'Heirs of Promise', label: '2019/2020/2021', is_current: false,
  });
  assert.equal(sessions[0].generation_name, null);
  assert.deepEqual(sessions[28], {
    generation_number: 29, generation_name: "The Lord's Watchmen", label: '2026/2027', is_current: true,
  });
  assert.equal(sessions.filter((session) => session.is_current).length, 1);

  const rls = await db.query<{ relrowsecurity: boolean }>(
    "select relrowsecurity from pg_class where oid = 'public.contact_list_members'::regclass",
  );
  assert.equal(rls.rows[0].relrowsecurity, true);
  const policies = await db.query<{ policyname: string }>(
    "select policyname from pg_policies where schemaname = 'public' and tablename = 'contact_list_members'",
  );
  assert.deepEqual(policies.rows.map((policy) => policy.policyname), ['executives only']);

  const membershipColumns = await db.query<{ column_name: string }>(
    "select column_name from information_schema.columns where table_schema = 'public' and table_name = 'contact_list_members'",
  );
  const names = new Set(membershipColumns.rows.map((column) => column.column_name));
  assert.equal(names.has('session_id'), true);
  assert.equal(names.has('generation_number'), false);
  assert.equal(names.has('generation_name'), false);
});
