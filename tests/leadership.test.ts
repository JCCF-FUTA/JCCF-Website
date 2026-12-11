import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initials, memberKey, officeRank, ordinal, sortMembers } from '@/lib/leadership/offices';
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
  assert.equal(initials('Prof. Ada Ngozi Obi'), 'O');
  assert.equal(initials('Prof. E. O. Laseinde'), 'L', 'the surname, skipping the title and initials');
  for (const t of ['Prof.', 'Dr', 'Rev.', 'Mrs', 'Mr', 'Pastor', 'Apostle', 'Bishop']) assert.equal(initials(`${t} Tolu Ade`), 'A', t);
  assert.equal(initials('Pastor (Dr.) A. B. Name'), 'N');
  assert.equal(initials('Olayinka'), 'O');
  assert.equal(initials(''), '?');
  assert.equal(memberKey('Household President', 'Ada  OBI'), memberKey('president', 'ada obi'));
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
