import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initials, memberKey, officeRank, ordinal, sortMembers } from '@/lib/leadership/offices';

// Executive generations: office order and the spreadsheet import rules. (The Sanity generations and their
// migration script were removed in Dec 2026: leadership lives in the contact lists.)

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
