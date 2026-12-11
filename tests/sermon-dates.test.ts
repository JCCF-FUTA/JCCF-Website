import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PROGRAMME_QUERY, SERMON_QUERY, SERMONS_QUERY } from '@/lib/sanity/queries';
import { byShownDateDesc, shownSermonDate } from '@/lib/sermons/dates';

// A sermon shows (and is sorted by) the date preached, else its programme's date, else the date added.

test('the date shown: preached, then the programme’s date, then the date added', () => {
  // "The making of Kings", Teaching Week 2023, uploaded on 11 Dec 2026
  assert.equal(shownSermonDate({ date: '2026-12-11', datePreached: '2023-06-20', programmeStart: '2023-06-18T15:00:00Z' }), '2023-06-20');
  assert.equal(shownSermonDate({ date: '2026-12-11', programmeStart: '2023-06-18T15:00:00Z' }), '2023-06-18T15:00:00Z');
  assert.equal(shownSermonDate({ date: '2026-12-11' }), '2026-12-11');
  assert.equal(shownSermonDate({ date: '2026-12-11', datePreached: '' }), '2026-12-11', 'an empty field is ignored');
});

test('lists are sorted by the date shown, newest first', () => {
  const list = [
    { title: 'Kings', date: '2026-12-11', datePreached: '2023-06-20' },
    { title: 'Retreat', date: '2026-11-20', programmeStart: '2026-11-14T08:00:00Z' },
    { title: 'Plain', date: '2026-12-01' },
  ].sort(byShownDateDesc);
  assert.deepEqual(list.map((s) => s.title), ['Plain', 'Retreat', 'Kings']);
});

test('the public queries show and sort by the same date', () => {
  const shown = 'coalesce(datePreached, programme->start, date)';
  for (const q of [SERMONS_QUERY, SERMON_QUERY, PROGRAMME_QUERY]) assert.ok(q.includes(`"date": ${shown}`));
  assert.ok(SERMONS_QUERY.includes(`order(${shown} desc)`));
  assert.ok(PROGRAMME_QUERY.includes(`order(${shown} asc)`));
});
