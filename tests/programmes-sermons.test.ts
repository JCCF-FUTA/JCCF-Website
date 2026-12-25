import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildSlots, dayPlan, DEFAULT_TYPES, findType, isUnlocked, normaliseSession, sermonPlace, unlocksOn } from '@/lib/programmes/programme-types';
import { checkRows, planImport, programmeIdFor, rowsFromCsv, sermonIdFor, summarise, type ImportRow } from '@/lib/programmes/sermon-import';
import { PROGRAMME_QUERY, PROGRAMMES_QUERY, SERMONS_QUERY } from '@/lib/sanity/queries';

// Part 1: programme types, sermon slots, the import.

const T = (slug: string) => DEFAULT_TYPES.find((t) => t.slug === slug)!;
const PPW = T('prayer-and-prophetic-week');
const TW = T('teaching-week');

test('types: names, aliases, “&” and apostrophes all find the right type', () => {
  assert.equal(findType('Prayer & Prophetic Week', DEFAULT_TYPES)?.slug, 'prayer-and-prophetic-week');
  assert.equal(findType('prayer and prophetic week', DEFAULT_TYPES)?.slug, 'prayer-and-prophetic-week');
  assert.equal(findType('PPW', DEFAULT_TYPES)?.slug, 'prayer-and-prophetic-week');
  assert.equal(findType('Workers’ Retreat', DEFAULT_TYPES)?.slug, 'workers-retreat');
  assert.equal(findType('Change of Pulpit', DEFAULT_TYPES)?.slug, 'pulpit-rotation');
  assert.equal(findType('COP Retreat', DEFAULT_TYPES), null);
  assert.deepEqual(
    [normaliseSession('2023/24'), normaliseSession('2026-2027'), normaliseSession('2026/2028'), normaliseSession('2019/2020/2021')],
    ['2023/2024', null, null, '2019/2020/2021'],
  );
});

test('slots: PPW gets days 1–5 and 7 (6 is evangelism), dated from the start; Teaching Week skips 5 and 6', () => {
  const ppw = buildSlots(PPW, '2027-01-25', 1);
  assert.deepEqual(ppw.map((s) => [s.day, s.date]), [[1, '2027-01-25'], [2, '2027-01-26'], [3, '2027-01-27'], [4, '2027-01-28'], [5, '2027-01-29'], [7, '2027-01-31']]);
  assert.deepEqual(dayPlan(PPW, '2027-01-25').filter((d) => !d.sermon).map((d) => d.label), ['Day 6: Evangelism']);
  assert.deepEqual(buildSlots(TW, '2027-05-10', 1).map((s) => s.day), [1, 2, 3, 4, 7]);
  assert.deepEqual(dayPlan(TW, '2027-05-10').filter((d) => !d.sermon).map((d) => d.label), ['Day 5: Choir concert', 'Day 6: Evangelism']);
  assert.equal(buildSlots(T('freshers-summit'), '2026-11-28', 2).length, 2);
  assert.deepEqual(buildSlots(T('pulpit-rotation'), '2026-12-13', 3), [], 'Pulpit Rotation: no slots');
  // Planned ministers survive a change of dates or count.
  const planned = buildSlots(PPW, '2027-01-25', 1).map((s) => (s.day === 3 ? { ...s, ministerName: 'A. B. Name' } : s));
  assert.equal(buildSlots(PPW, '2027-02-01', 1, planned).find((s) => s.day === 3)?.ministerName, 'A. B. Name');
  assert.equal(buildSlots(PPW, '2027-02-01', 1, planned).find((s) => s.day === 3)?.date, '2027-02-03');
});

test('a sermon opens the day after its day (by-day) or the day after the programme (by minister)', () => {
  const day3 = buildSlots(PPW, '2027-01-25', 1)[2];
  assert.equal(unlocksOn(PPW, day3, '2027-01-31'), '2027-01-28');
  assert.equal(isUnlocked(PPW, day3, '2027-01-31', '2027-01-27'), false, 'not on the day itself');
  assert.equal(isUnlocked(PPW, day3, '2027-01-31', '2027-01-28'), true);
  const fs = buildSlots(T('workers-retreat'), '2026-11-14', 1)[0];
  assert.equal(isUnlocked(T('workers-retreat'), fs, '2026-11-16', '2026-11-16'), false);
  assert.equal(isUnlocked(T('workers-retreat'), fs, '2026-11-16', '2026-11-17'), true);
  assert.equal(sermonPlace('Prayer & Prophetic Week 2025', 3), 'Prayer & Prophetic Week 2025 · Day 3');
});

test('the template’s example rows: all skipped with a warning, so nothing would be saved', () => {
  const { rows, problem } = rowsFromCsv(readFileSync('public/templates/sermons-import-template.csv', 'utf8'));
  assert.equal(problem, undefined);
  assert.equal(rows.length, 14);
  const checks = checkRows(rows, DEFAULT_TYPES);
  assert.deepEqual(summarise(checks), { ok: 0, warning: 0, error: 0, example: 14 });
  assert.ok(checks.every((c) => /Example row from the template/.test(c.messages[0])));
  assert.deepEqual(planImport(rows, checks, DEFAULT_TYPES), [], 'nothing to save');
});

const row = (o: Partial<ImportRow>): ImportRow => ({
  programme_type: 'Prayer & Prophetic Week', session: '2023/2024', programme_title: 'Prayer & Prophetic Week 2024', start_date: '2024-02-05', end_date: '2024-02-11',
  venue: 'Chapel of Faith', day_number: '1', sermon_date: '2024-02-05', minister_name: 'Tolu Ade', minister_title: 'Pastor', sermon_title: 'Pray without ceasing',
  youtube_url: '', telegram_url: '', audio_url: '', notes: '', ...o,
});

test('the checks: unknown type, a no-sermon day, two ministers on one day, bad dates and links', () => {
  const rows = [
    row({}),
    row({ day_number: '6', sermon_date: '2024-02-10', minister_name: 'Day Six' }),
    row({ day_number: '2', sermon_date: '2024-02-06', minister_name: 'First' }),
    row({ day_number: '2', sermon_date: '2024-02-06', minister_name: 'Second' }),
    row({ programme_type: 'COP Retreat', programme_title: 'COP Retreat 2024', minister_name: 'X' }),
    row({ programme_title: 'TW', programme_type: 'Teaching Week', start_date: '2024-05-06', end_date: '2024-05-12', day_number: '5', sermon_date: '2024-05-10', minister_name: 'Choir' }),
    row({ day_number: '3', sermon_date: '2024-13-40', minister_name: 'Bad Date', youtube_url: 'https://vimeo.com/1', telegram_url: 'http://t.me/x', audio_url: 'ftp://a' }),
    row({ programme_type: 'JCCF Pulpit Rotation', programme_title: 'Pulpit Rotation 2024', minister_name: 'Y' }),
    row({ day_number: '4', sermon_date: '2024-02-09', minister_name: 'Off by one' }),
  ];
  const c = checkRows(rows, DEFAULT_TYPES);
  assert.equal(c[0].status, 'ok');
  assert.match(c[1].messages.join(' '), /Day 6 of Prayer & Prophetic Week is evangelism: no sermon/);
  assert.equal(c[2].status, 'error');
  assert.match(c[3].messages.join(' '), /Two ministers on day 2 \(rows 4 and 5\)/);
  assert.match(c[4].messages.join(' '), /Unknown programme type “COP Retreat”/);
  assert.match(c[5].messages.join(' '), /Day 5 of Teaching Week is choir concert/);
  assert.equal(c[6].messages.length, 4, c[6].messages.join(' | '));
  assert.match(c[7].messages.join(' '), /JCCF Pulpit Rotation has no sermons/);
  assert.equal(c[8].status, 'warning');
  assert.match(c[8].messages.join(' '), /Day 4 starts on 2024-02-08/);
  // Skip the bad rows: only the good ones are planned, under one programme.
  const skip = new Set([1, 2, 3, 4, 5, 6, 7]);
  const plan = planImport(rows, checkRows(rows, DEFAULT_TYPES, skip), DEFAULT_TYPES, skip);
  assert.equal(plan.length, 1);
  assert.deepEqual(plan[0].sermons.map((s) => [s.slotKey, s.ministerName]), [['day-1', 'Tolu Ade'], ['day-4', 'Off by one']]);
});

test('re-importing gives the same ids, so nothing is duplicated', () => {
  const a = planImport([row({})], checkRows([row({})], DEFAULT_TYPES), DEFAULT_TYPES);
  const b = planImport([row({ programme_title: '  prayer & PROPHETIC week 2024 ', session: '2023/24' })], checkRows([row({ programme_title: '  prayer & PROPHETIC week 2024 ', session: '2023/24' })], DEFAULT_TYPES), DEFAULT_TYPES);
  assert.equal(a[0].id, b[0].id);
  assert.equal(a[0].sermons[0].id, b[0].sermons[0].id);
  assert.match(a[0].id, /^programme-imp-[0-9a-f]{8}$/);
  assert.equal(a[0].id, programmeIdFor('2023/2024|prayer prophetic week 2024'));
  assert.match(sermonIdFor('k', 'day-1'), /^sermon-imp-[0-9a-f]{8}$/);
});

test('hidden programmes (the COP Retreat) and their sermons are left out of every public query', () => {
  for (const q of [PROGRAMMES_QUERY, PROGRAMME_QUERY]) assert.match(q, /hidden != true/);
  assert.match(SERMONS_QUERY, /!\(programme->hidden == true\)/);
});
