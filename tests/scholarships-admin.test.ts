import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { checkOpportunity, parseSourcesCsv, parseWatchlistCsv, sentenceCount, type OpportunityInput } from '@/lib/scholarships/admin';

// Part B, Step 3: the approve / add form's rules, and the CSV imports.

const ok: OpportunityInput = {
  type: 'scholarship', title: 'NLNG Undergraduate Scholarship 2026', sponsor: 'Nigeria LNG', official_url: 'https://nlng.com/scholarships', found_at_url: 'https://blog.example/nlng',
  deadline: '2026-12-31', rolling: false, opens_on: '', levels: ['100L'], fields: 'all', min_cgpa: '', amount: '₦300,000 per year',
  summary: 'For first-year students in Nigerian universities. It pays ₦300,000 a year until graduation.', eligibility_notes: '', key_requirements: '', documents_required: '', how_to_apply: '', confirm_same_site: false, confirm_past: false,
};
const TODAY = '2026-12-15';

test('a complete form is accepted; “Any” replaces the other levels', () => {
  const r = checkOpportunity({ ...ok, levels: ['100L', 'Any'] }, TODAY);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.row?.levels, ['Any']);
  assert.equal(r.row?.deadline, '2026-12-31');
});

test('type, official link, deadline or Rolling, levels and a 2–3 sentence summary are required', () => {
  const r = checkOpportunity({ ...ok, type: '', official_url: '', deadline: '', levels: [], summary: 'Just one sentence.' }, TODAY);
  assert.equal(r.row, null);
  assert.deepEqual(r.errors, [
    'Choose the type.', 'Add the official link: the sponsor’s own page for applying.', 'Add the deadline, or tick “Rolling” if there isn’t one.',
    'Tick at least one level (or Any).', 'The summary should be 2 or 3 sentences in your own words (it has 1).',
  ]);
  assert.deepEqual(checkOpportunity({ ...ok, deadline: '', rolling: true }, TODAY).errors, [], 'Rolling instead of a deadline');
  assert.equal(sentenceCount('One. Two! Three? Four.'), 4);
  assert.match(checkOpportunity({ ...ok, official_url: 'nlng.com' }, TODAY).errors[0], /isn’t a web address/);
});

test('warns when the official link is on the site it was found on, until confirmed', () => {
  const r = checkOpportunity({ ...ok, official_url: 'https://www.blog.example/apply' }, TODAY);
  assert.equal(r.sameSiteWarning, true);
  assert.match(r.errors.join(' '), /Is this the sponsor’s own site\?/);
  assert.deepEqual(checkOpportunity({ ...ok, official_url: 'https://www.blog.example/apply', confirm_same_site: true }, TODAY).errors, []);
});

test('warns when the deadline has passed, until confirmed', () => {
  const r = checkOpportunity({ ...ok, deadline: '2026-12-14' }, TODAY);
  assert.equal(r.pastWarning, true);
  assert.match(r.errors.join(' '), /already passed/);
  assert.deepEqual(checkOpportunity({ ...ok, deadline: '2026-12-15' }, TODAY).errors, [], 'closing today is fine');
  assert.deepEqual(checkOpportunity({ ...ok, deadline: '2026-12-14', confirm_past: true }, TODAY).errors, []);
});

test('the watchlist CSV: exactly these columns; months, levels and aliases worked out', () => {
  const csv = `name,fields,levels,min_cgpa,usual_opening,amount,other_requirements,source
NLNG Undergraduate Scholarship,All programmes,100L,Any,November-December,"₦300,000 per year","Age 18-25",Dr B.M. Macaulay list
Bet9ja Foundation Scholarship,STEM,300L;400L,4.00,Flexible,Full tuition fee,,Dr B.M. Macaulay list
,STEM,200L,3.50,June,x,,y`;
  const { rows, errors } = parseWatchlistCsv(csv);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], { name: 'NLNG Undergraduate Scholarship', fields: 'All programmes', levels: ['100L'], min_cgpa: 'Any', usual_opening: 'November-December', opening_months: [11, 12], amount: '₦300,000 per year', other_requirements: 'Age 18-25', source: 'Dr B.M. Macaulay list', aliases: ['NLNG'] });
  assert.deepEqual(rows[1].opening_months, [], 'Flexible: no set month');
  assert.deepEqual(rows[1].levels, ['300L', '400L']);
  assert.deepEqual(errors, ['Row 4: no name, skipped.']);
  assert.match(parseWatchlistCsv('name,amount\nX,1').errors[0], /Missing: fields, levels, min_cgpa, usual_opening, other_requirements, source/);
});

test('the real scholarship-watchlist.csv imports all 20 rows', () => {
  let text: string;
  try { text = readFileSync('scholarship-watchlist.csv', 'utf8'); } catch { return; }
  const { rows, errors } = parseWatchlistCsv(text);
  assert.deepEqual(errors, []);
  assert.equal(rows.length, 20);
  assert.equal(rows.filter((r) => !r.opening_months.length).map((r) => r.name).join(), 'Bet9ja Foundation Scholarship');
  assert.ok(rows.every((r) => r.levels.length), 'every row has levels');
  assert.deepEqual(rows.find((r) => r.name.startsWith('SPDC'))?.opening_months, [6, 7, 8, 9, 10, 11]);
});

test('the sources CSV: name and url needed; kind and active read loosely', () => {
  const { rows, errors } = parseSourcesCsv('name,url,kind,active,check_every_days,notes\nBlog,https://blog.example/feed,RSS,yes,2,\nPage,https://p.example,page,no,,x\nBad,not-a-url,,,,');
  assert.deepEqual(rows, [
    { name: 'Blog', url: 'https://blog.example/feed', kind: 'rss', active: true, check_every_days: 2, notes: null },
    { name: 'Page', url: 'https://p.example', kind: 'page', active: false, check_every_days: 1, notes: 'x' },
  ]);
  assert.deepEqual(errors, ['Row 4: needs a name and a web address; skipped.']);
});
