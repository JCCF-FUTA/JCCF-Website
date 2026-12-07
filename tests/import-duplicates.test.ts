import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { checkRow, lookupKey, possibleDuplicateKey, withLookup, type ImportValues } from '@/lib/contacts/import';
import { everyone, lookup } from '@/lib/contacts/import-run';
import { freshDb } from './helpers/db';
import { fakeSupabase } from './helpers/fake-supabase';

// Import preview: rows with no email and no phone whose name is already in contacts.
const LISTS = [{ id: 'l1', slug: 'alumni', name: 'Alumni' }];
const keyOf = (v: ImportValues) => lookupKey(v, checkRow({ list: 'Alumni', ...v }, LISTS, null).contact);

let found: (keys: (string | null)[]) => ReturnType<typeof lookup>;
before(async () => {
  const db = await freshDb();
  await db.exec(`insert into contacts (full_name, email, phone) values
    ('Grace  Adeyemi', null, null), ('Tunde Bakare', 'tunde@example.com', null), ('Ada Obi', null, '08031234567')`);
  const people = await everyone(fakeSupabase(db));
  found = (keys) => lookup(people, keys);
});

test('possibleDuplicateKey: only rows with a name and no email or phone', () => {
  assert.equal(possibleDuplicateKey({ full_name: '  GRACE   adeyemi ' }), 'p:grace adeyemi');
  assert.equal(possibleDuplicateKey({ full_name: 'Grace Adeyemi', email: 'g@example.com' }), null);
  assert.equal(possibleDuplicateKey({ full_name: 'Grace Adeyemi', phone: '0803 123 4567' }), null);
  assert.equal(possibleDuplicateKey({ full_name: '   ' }), null);
});

test('same full name (any case, extra spaces) is found as a possible duplicate', () => {
  const [hit, miss] = found([keyOf({ full_name: 'grace adeyemi ' }), keyOf({ full_name: 'Grace Adeyemi-Cole' })]);
  assert.equal(hit?.name, 'Grace  Adeyemi');
  assert.equal(miss, null);
});

test('a row with an email or phone is matched the usual way, never as a possible duplicate', () => {
  assert.equal(keyOf({ full_name: 'Grace Adeyemi', email: 'new@example.com' }), 'e:new@example.com');
  const [byEmail, byPhone] = found([keyOf({ full_name: 'T. Bakare', email: 'TUNDE@example.com' }), keyOf({ full_name: 'Ada Obi', phone: '+234 803 123 4567' })]);
  assert.equal(byEmail?.name, 'Tunde Bakare');
  assert.equal(byPhone?.name, 'Ada Obi');
});

test('a possible duplicate starts skipped; "Import anyway" sticks through later lookups', () => {
  type R = { skip: boolean; match: { id: string; name: string } | null; dupe: { id: string; name: string } | null };
  const blank: R = { skip: false, match: null, dupe: null };
  const key = keyOf({ full_name: 'Grace Adeyemi' });
  const [hit] = found([key]);
  const flagged = withLookup(blank, key, hit);
  assert.equal(flagged.skip, true);
  assert.equal(flagged.dupe?.name, 'Grace  Adeyemi');
  assert.equal(flagged.match, null);

  const anyway = { ...flagged, skip: false };
  assert.equal(withLookup(anyway, key, hit).skip, false);

  // Fixed by adding an email: an ordinary new row.
  assert.deepEqual(withLookup(anyway, 'e:grace@example.com', null), { skip: false, match: null, dupe: null });
  // No one with that name: nothing flagged, not skipped.
  assert.deepEqual(withLookup(blank, 'p:someone new', null), blank);
});
