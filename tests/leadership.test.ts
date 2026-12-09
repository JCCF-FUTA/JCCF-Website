import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initials, memberKey, officeRank, ordinal, sortMembers } from '@/lib/leadership/offices';
import { checkLeadershipRows, columnFor, normalizeSession, TEMPLATE_LINES, type ExistingGeneration } from '@/lib/leadership/import';
import { GENERATIONS_QUERY } from '@/lib/sanity/queries';
// @ts-expect-error plain JS script, no types
import { FROM_CONSTITUTION, planLeadershipMigration } from '../scripts/migrate-leadership.mjs';

// Executive generations: office order, the spreadsheet import rules, and the migration plan.

test('offices sort in the constitution’s order, matched loosely and by other names', () => {
  const people = ['Drama Coordinator', 'PRO', 'Household President', 'general secretary', 'Welfare Secretary', 'Vice-President', 'Treasurer']
    .map((office, i) => ({ office, fullName: `Person ${i}` }));
  assert.deepEqual(sortMembers(people).map((p) => p.office),
    ['Household President', 'Vice-President', 'general secretary', 'Treasurer', 'PRO', 'Drama Coordinator', 'Welfare Secretary']);
  assert.equal(officeRank('Sisters Coordinator & Financial Secretary/Treasurer'), 4);
  // A custom order from Studio wins
  assert.equal(officeRank('Choir Coordinator', [{ office: 'Choir Coordinator' }, { office: 'President' }]), 0);
});

test('ordinals, initials and member matching', () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 29].map(ordinal), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '29th']);
  assert.equal(initials('Prof. Ada Ngozi Obi'), 'AO');
  assert.equal(initials('Olayinka'), 'O');
  assert.equal(initials(''), '?');
  assert.equal(memberKey('Household President', 'Ada  OBI'), memberKey('president', 'ada obi'));
});

test('headings are matched in any case, and sessions are normalised', () => {
  assert.equal(columnFor('Full Name'), 'full_name');
  assert.equal(columnFor('PHOTO_FILE'), 'photo_file');
  assert.equal(columnFor('Generation-Name'), 'generation_name');
  assert.equal(columnFor('phone'), null);
  assert.equal(columnFor('email'), null);
  assert.equal(normalizeSession('2026/27'), '2026/2027');
  assert.equal(normalizeSession('2026 - 2027'), '2026/2027');
  assert.equal(normalizeSession('2026/2028'), null);
  assert.equal(normalizeSession('next year'), null);
  assert.equal(TEMPLATE_LINES.length, 2);
  assert.equal(TEMPLATE_LINES[0], 'generation,generation_name,session,office,full_name,fellowship,photo_file');
});

const existing: ExistingGeneration[] = [{
  _id: 'g29', number: 29, session: '2026/2027',
  members: [{ _key: 'k1', office: 'President', fullName: 'Ada Obi', hasPhoto: true }, { _key: 'k2', office: 'General Secretary', fullName: 'Tunde Ade', hasPhoto: false }],
}];

test('the import preview groups by generation and flags every problem', () => {
  const p = checkLeadershipRows([
    { generation: '29', office: 'Household President', full_name: 'ADA OBI', photo_file: 'missing.jpg' }, // update, keeps photo
    { generation: '29', office: 'General Secretary', full_name: 'Tunde Ade', photo_file: 'Tunde.JPG' },      // update, photo uploaded
    { generation: '29', office: 'General Secretary', full_name: 'tunde ade' },                              // duplicate
    { generation: '28', generation_name: 'Watchmen', session: '2025/26', office: 'President', full_name: 'Kemi Bello', photo_file: 'kemi.jpg' }, // photo not uploaded
    { generation: '28', generation_name: 'Other name', office: 'Choir Coordinator', full_name: 'Bola Ade' }, // name conflict
    { generation: '', office: 'President', full_name: 'No Gen' },
    { generation: '27th', office: '', full_name: '' },
    { generation: 'abc', office: 'President', full_name: 'X' },
  ], ['photos/tunde.jpg'], existing);

  assert.deepEqual(p.generations.map((g) => [g.number, g.exists]), [[29, true], [28, false], [27, false]]);
  const [g29, g28, g27] = p.generations;
  assert.deepEqual(g29.rows.map((r) => r.action), ['update', 'update', 'error']);
  assert.equal(g29.rows[0].key, 'k1');
  assert.match(g29.rows[0].notes[0], /keeps the current photo/);
  assert.match(g29.rows[2].errors[0], /Same person and office as row 3/);
  assert.equal(g28.name, 'Watchmen');
  assert.equal(g28.session, '2025/2026');
  assert.deepEqual(g28.rows[0].errors, ['No uploaded photo named kemi.jpg.']);
  assert.match(g28.rows[1].errors[0], /already named “Watchmen”/);
  assert.deepEqual(g27.rows[0].errors, ['Office is missing.', 'Full name is missing.']);
  assert.equal(p.unplaced.length, 2);
  assert.match(p.unplaced[0].errors[0], /Generation number is missing/);
  assert.match(p.unplaced[1].errors[0], /isn’t a generation number/);
  assert.equal(p.ready, 2);
  assert.equal(p.problems, 6);
});

test('the public generations query asks for names, offices, fellowships and photos only', () => {
  for (const f of ['email', 'phone', 'whatsapp', 'contact']) assert.ok(!GENERATIONS_QUERY.toLowerCase().includes(f), f);
});

test('the migration creates the current 29th generation once, and never takes "current" from another', () => {
  const leaders = [
    { _id: 'l1', name: 'Ada Obi', office: 'Household President', group: 'executive', quote: 'Grace', photo: { asset: { _ref: 'image-abc-100x100-jpg' }, alt: 'Ada' } },
    { _id: 'l2', name: 'Name to be confirmed', office: 'Vice President', group: 'executive' },
    { _id: 'l3', name: 'Prof. Laseinde', office: 'Grand Patron', group: 'adviser' },
    { _id: 'l4', name: 'Bola Ade', office: 'Choir Coordinator', group: 'unit' },
  ];
  const first = planLeadershipMigration({ leaders, generations: [], hasOfficeOrder: false });
  const g29 = first.creates.find((c: { number: number }) => c.number === 29);
  assert.equal(g29.isCurrent, true);
  assert.equal(g29.session, '2026/2027');
  assert.deepEqual(g29.members.map((m: { office: string; fullName: string }) => `${m.office}: ${m.fullName}`), ['President: Ada Obi', 'Choir Coordinator: Bola Ade']);
  assert.equal(g29.members[0].photo.asset._ref, 'image-abc-100x100-jpg');
  assert.equal(g29.members[0].shortBio, 'Grace');
  assert.ok(first.officeOrder);
  assert.equal(first.creates.find((c: { number: number }) => c.number === 26).members.length, FROM_CONSTITUTION.filter((c: { number: number }) => c.number === 26).length);

  // Run again after it was applied: nothing left to do
  const applied = first.creates.map((c: { _id: string; number: number; isCurrent?: boolean; session?: string; members: unknown[] }) => ({ ...c }));
  const again = planLeadershipMigration({ leaders, generations: applied, hasOfficeOrder: true });
  assert.deepEqual([again.creates.length, again.patches.length, again.officeOrder], [0, 0, null]);

  // Another generation already current: 29 is created but not marked
  const other = planLeadershipMigration({ leaders: [], generations: [{ _id: 'x', number: 30, isCurrent: true, members: [] }], hasOfficeOrder: true, withConstitution: false });
  assert.equal(other.creates[0].number, 29);
  assert.equal(other.creates[0].isCurrent, undefined);
  assert.equal(other.patches.length, 0);
});
