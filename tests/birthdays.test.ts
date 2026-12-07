import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, birthdayInYear, formatBirthday, isBirthdayOn, lagosDate, longDate, parseBirthdayCell, parseMonth } from '@/lib/contacts/birthday';

// The one shared birthday helper: 29 Feb is kept on 28 Feb in years that aren't leap years.

test('29 February in leap and non-leap years', () => {
  assert.deepEqual(birthdayInYear(29, 2, 2027), { day: 28, month: 2 });
  assert.deepEqual(birthdayInYear(29, 2, 2028), { day: 29, month: 2 });
  assert.deepEqual(birthdayInYear(29, 2, 2100), { day: 28, month: 2 });
  assert.deepEqual(birthdayInYear(29, 2, 2000), { day: 29, month: 2 });
  assert.equal(isBirthdayOn(29, 2, { year: 2027, month: 2, day: 28 }), true);
  assert.equal(isBirthdayOn(29, 2, { year: 2027, month: 3, day: 1 }), false);
  assert.equal(isBirthdayOn(28, 2, { year: 2028, month: 2, day: 28 }), true);
  assert.equal(isBirthdayOn(29, 2, { year: 2028, month: 2, day: 28 }), false);
});

test('dates: across a year, Lagos time, written out', () => {
  assert.deepEqual(addDays({ year: 2026, month: 12, day: 25 }, 10), { year: 2027, month: 1, day: 4 });
  assert.deepEqual(lagosDate(new Date('2026-12-07T23:30:00Z')), { year: 2026, month: 12, day: 8 });
  assert.equal(longDate({ year: 2026, month: 12, day: 8 }), 'Tuesday 8 December');
});

test('reading months and birthday cells; showing a birthday', () => {
  assert.deepEqual(['Mar', 'march', '3', '03', 'Sept', '13', 'Marc'].map(parseMonth), [3, 3, 3, 3, 9, null, null]);
  assert.deepEqual(['14/03/1999', '1999-03-14', '14 March', 'March 14', '14th of Mar 1999', '31/04', 'garbage', '29-2'].map((s) => parseBirthdayCell(s)), [
    { day: 14, month: 3 }, { day: 14, month: 3 }, { day: 14, month: 3 }, { day: 14, month: 3 }, { day: 14, month: 3 }, null, null, { day: 29, month: 2 },
  ]);
  assert.deepEqual([formatBirthday(14, 3), formatBirthday(null, 3), formatBirthday(30, 2)], ['14 Mar', '', '']);
});
