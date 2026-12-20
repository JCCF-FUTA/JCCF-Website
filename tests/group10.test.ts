import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { activeFor, crumbsFor, NAV_SECTIONS, NAV_TOP, openSections, parseOpen, sectionsFor } from '@/app/backoffice/nav';
import { firstName, inDaysLabel, nextBirthday, openedLine } from '@/lib/home/areas';

// Group 10: the back office nav, Home's area cards and the design tokens.

const root = process.cwd();

/** The page file behind a back office address (dynamic segments match any [param] folder). */
function pageExists(href: string): boolean {
  const parts = href.split('#')[0].split('?')[0].split('/').filter(Boolean);
  let dir = path.join(root, 'app');
  for (const part of parts) {
    const exact = path.join(dir, part);
    if (existsSync(exact) && statSync(exact).isDirectory()) { dir = exact; continue; }
    const dyn = readdirSync(dir).find((d) => /^\[.+\]$/.test(d));
    if (!dyn) return false;
    dir = path.join(dir, dyn);
  }
  return existsSync(path.join(dir, 'page.tsx'));
}

test('every nav link opens a real page', () => {
  for (const l of [...NAV_TOP, ...NAV_SECTIONS.flatMap((s) => s.items)]) {
    assert.ok(pageExists(l.href), `${l.label}: ${l.href}`);
    for (const a of l.also ?? []) assert.ok(pageExists(a), `${l.label} also: ${a}`);
  }
});

test('the current page’s item and section', () => {
  assert.deepEqual(activeFor('/backoffice'), { section: null, item: 'home' });
  assert.deepEqual(activeFor('/backoffice/prayer'), { section: null, item: 'inbox' });
  assert.deepEqual(activeFor('/backoffice/messages/42'), { section: null, item: 'inbox' });
  assert.deepEqual(activeFor('/backoffice/sermons/abc'), { section: 'content', item: 'programmes' });
  assert.deepEqual(activeFor('/backoffice/sending'), { section: 'communication', item: 'automatic' });
  assert.deepEqual(activeFor('/backoffice/settings/units'), { section: 'advanced', item: 'units' });
  assert.deepEqual(activeFor('/backoffice/settings/system'), { section: 'system', item: 'services' });
  assert.deepEqual(activeFor('/backoffice/content/site'), { section: 'settings', item: 'website' });
  // The Settings overview isn't an item, but it belongs to Settings.
  assert.deepEqual(activeFor('/backoffice/settings'), { section: 'settings', item: null });
  // Not an admin: Units isn't in the nav, so the page falls back to the Settings section.
  assert.deepEqual(activeFor('/backoffice/settings/units', sectionsFor(false)), { section: 'settings', item: null });
});

test('non-admins never see Advanced or System', () => {
  const ids = sectionsFor(false).map((s) => s.id);
  assert.deepEqual(ids, ['content', 'communication', 'people', 'settings']);
  assert.deepEqual(sectionsFor(true).map((s) => s.id), ['content', 'communication', 'people', 'settings', 'advanced', 'system']);
});

test('open sections: saved choice or defaults, and the current section always opens', () => {
  assert.deepEqual(openSections(null, null), ['content', 'communication']);
  assert.deepEqual(openSections(null, 'people'), ['content', 'communication', 'people']);
  assert.deepEqual(openSections(['settings'], 'content'), ['content', 'settings']);
  assert.deepEqual(openSections([], null), []);
  assert.equal(parseOpen(null), null);
  assert.equal(parseOpen('not json'), null);
  assert.equal(parseOpen('{"a":1}'), null);
  assert.deepEqual(parseOpen('["people","bogus",3]'), ['people']);
});

test('top bar titles and breadcrumbs', () => {
  assert.deepEqual(crumbsFor('/backoffice'), { title: 'Home' });
  assert.deepEqual(crumbsFor('/backoffice/newsletters'), { title: 'Messages' });
  assert.deepEqual(crumbsFor('/backoffice/programmes/new'), { title: 'New', parent: { label: 'Programmes & sermons', href: '/backoffice/programmes' } });
  assert.deepEqual(crumbsFor('/backoffice/sermons/abc'), { title: 'Details', parent: { label: 'Programmes & sermons', href: '/backoffice/sermons' } });
  assert.deepEqual(crumbsFor('/backoffice/search'), { title: 'Search' });
});

test('Home: next birthday by first name, today counts, 29 February kept on the 28th', () => {
  const people = [
    { full_name: 'Adaeze Okafor', birthday_day: 3, birthday_month: 1 },
    { full_name: 'Tolu Ade', birthday_day: 20, birthday_month: 12 },
    { full_name: 'Femi B', birthday_day: 20, birthday_month: 12 },
    { full_name: '   ', birthday_day: 21, birthday_month: 12 },
  ];
  assert.deepEqual(nextBirthday(people, { year: 2026, month: 12, day: 20 }), { name: 'Tolu', date: { year: 2026, month: 12, day: 20 }, inDays: 0, others: 1 });
  assert.deepEqual(nextBirthday(people.slice(0, 1), { year: 2026, month: 12, day: 20 })?.date, { year: 2027, month: 1, day: 3 });
  assert.deepEqual(nextBirthday([{ full_name: 'Leap Year', birthday_day: 29, birthday_month: 2 }], { year: 2027, month: 2, day: 1 })?.date, { year: 2027, month: 2, day: 28 });
  assert.equal(nextBirthday([], { year: 2026, month: 1, day: 1 }), null);
  assert.equal(firstName('  Adaeze   Okafor '), 'Adaeze');
  assert.equal(inDaysLabel(0), 'Today');
  assert.equal(inDaysLabel(1), 'Tomorrow');
  assert.equal(inDaysLabel(5), 'In 5 days');
});

test('Home: a percentage never appears without its count', () => {
  assert.equal(openedLine(12, 40), '12 of 40 opened (30%)');
  assert.equal(openedLine(0, 0), 'Not sent yet');
});

test('back office tokens: the check passes and backoffice.css loads only in the back office', () => {
  const r = spawnSync(process.execPath, ['scripts/check-backoffice-tokens.mjs'], { cwd: root, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  const importers: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = path.join(dir, name);
      if (statSync(p).isDirectory()) { if (name !== 'node_modules') walk(p); continue; }
      if (/\.(tsx?|css)$/.test(name) && /backoffice\.css/.test(readFileSync(p, 'utf8')) && !p.endsWith('backoffice.css')) importers.push(path.relative(root, p));
    }
  };
  walk(path.join(root, 'app'));
  walk(path.join(root, 'components'));
  // globals.css mentions the file in a comment only; the import itself is in the back office layout.
  assert.deepEqual(importers.filter((f) => /import ['"]\.\/backoffice\.css['"]/.test(readFileSync(path.join(root, f), 'utf8'))), ['app/backoffice/layout.tsx']);
  // Public CSS holds names only, never back office values.
  assert.doesNotMatch(readFileSync(path.join(root, 'app/globals.css'), 'utf8'), /--bo-[a-z-]+:\s*#/);
});
