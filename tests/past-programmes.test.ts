import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groupByYear, isSeries, lagosYear, otherEditions, seriesOf, showsOnPast } from '@/lib/programmes/series';
import type { Programme } from '@/lib/types';

// Past Programmes: series, years, other editions.

const prog = (slug: string, start: string, extra: Partial<Programme> = {}): Programme => ({ slug, title: slug, kind: 'Programme', start, ...extra });

test('series: the one set in the Studio wins; older programmes are recognised from their type or title', () => {
  assert.equal(seriesOf(prog('a', '2026-01-01', { series: 'ppw', kind: 'Teaching Week' })), 'ppw');
  assert.deepEqual([
    ['Teaching Week', 'Teaching Week 2025'], ['Week of Prayers', 'Prayer & Prophetic Week'], ['Retreat', 'PPW 2024'],
    ['Retreat', 'Workers’ Retreat 2026'], ['Orientation', 'Freshers Orientation'], ['Service', 'Handover Service 2026'],
    ['Combined Sunday Service', 'Combined Service'],
  ].map(([kind, title]) => seriesOf({ kind, title })), ['teaching-week', 'ppw', 'ppw', 'workers-retreat', 'freshers-summit', 'handover-service', 'other']);
  assert.ok(isSeries('freshers-summit'));
  assert.ok(!isSeries('toString'));
});

test('grouped by year in Nigerian time, newest year and newest programme first', () => {
  assert.equal(lagosYear('2025-12-31T23:30:00Z'), 2026); // 00:30 on 1 Jan in Lagos
  const groups = groupByYear([prog('a', '2025-03-01T10:00:00+01:00'), prog('b', '2026-05-01T10:00:00+01:00'), prog('c', '2026-11-01T10:00:00+01:00'), prog('d', '2024-10-01T10:00:00+01:00')]);
  assert.deepEqual(groups.map((g) => [g.year, g.items.map((p) => p.slug)]), [[2026, ['c', 'b']], [2025, ['a']], [2024, ['d']]]);
  assert.deepEqual(groupByYear([]), []);
});

test('other editions: same series, not itself, newest first; none for Other', () => {
  const all = [
    prog('tw-2024', '2024-06-01', { kind: 'Teaching Week' }), prog('tw-2026', '2026-06-01', { kind: 'Teaching Week' }),
    prog('tw-2025', '2025-06-01', { series: 'teaching-week' }), prog('ppw-2025', '2025-02-01', { series: 'ppw' }),
    prog('service', '2025-09-01'), prog('service-2', '2025-10-01'),
  ];
  assert.deepEqual(otherEditions(all, all[1]).map((p) => p.slug), ['tw-2025', 'tw-2024']);
  assert.deepEqual(otherEditions(all, all[3]), []);
  assert.deepEqual(otherEditions(all, all[4]), []);
});

test('a FUTA Prays evening shows on Past Programmes only when it has a flyer or photos', () => {
  assert.ok(showsOnPast({ kind: 'Teaching Week' }));
  assert.ok(!showsOnPast({ kind: 'FUTA Prays' }));
  assert.ok(showsOnPast({ kind: 'FUTA Prays', photoCount: 12 }));
});
