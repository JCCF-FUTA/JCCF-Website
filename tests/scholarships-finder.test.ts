import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { before, beforeEach, test } from 'node:test';
import { parseCsv } from '@/lib/content/fellowship-sheet';
import { classify } from '@/lib/scholarships/filter';
import { parseFeed, parsePage, USER_AGENT } from '@/lib/scholarships/fetch';
import { robotsAllows } from '@/lib/scholarships/robots';
import { checkSources, dueSources, expireOpportunities, MAX_SOURCES_PER_RUN, type Source } from '@/lib/scholarships/run';
import { dedupeKey, excerpt, findDates, findDeadline, normaliseUrl, plainText, sameSite } from '@/lib/scholarships/text';
import { deriveAliases, matchWatchlist, parseLevels, parseOpeningMonths } from '@/lib/scholarships/watchlist';
import { freshDb } from './helpers/db';
import { fakeSupabase } from './helpers/fake-supabase';

// Part B, Step 2: finding opportunities.

test('opening months: ranges, single months, wrap-around, lists, and “Flexible”', () => {
  assert.deepEqual(parseOpeningMonths('November-December'), [11, 12]);
  assert.deepEqual(parseOpeningMonths('June'), [6]);
  assert.deepEqual(parseOpeningMonths('Flexible'), []);
  assert.deepEqual(parseOpeningMonths('February-May'), [2, 3, 4, 5]);
  assert.deepEqual(parseOpeningMonths('June–November'), [6, 7, 8, 9, 10, 11]);
  assert.deepEqual(parseOpeningMonths('November to February'), [1, 2, 11, 12]);
  assert.deepEqual(parseOpeningMonths('June, July'), [6, 7]);
  assert.deepEqual(parseOpeningMonths('Sept-Oct'), [9, 10]);
  assert.deepEqual(parseOpeningMonths(''), []);
});

test('every row of scholarship-watchlist.csv parses to opening months (Bet9ja is Flexible)', () => {
  let csv: string;
  try { csv = readFileSync('scholarship-watchlist.csv', 'utf8'); } catch { return; } // the file isn't committed
  const [head, ...rows] = parseCsv(csv).filter((r) => r.some((c) => c.trim()));
  assert.deepEqual(head, ['name', 'fields', 'levels', 'min_cgpa', 'usual_opening', 'amount', 'other_requirements', 'source']);
  assert.equal(rows.length, 20);
  for (const r of rows) {
    const name = r[0];
    const months = parseOpeningMonths(r[4]);
    if (name.startsWith('Bet9ja')) assert.deepEqual(months, []);
    else assert.ok(months.length > 0, name);
  }
  assert.deepEqual(parseLevels('100L;200L'), ['100L', '200L']);
  assert.deepEqual(parseLevels('Any level'), ['Any']);
});

test('dedupe: the same page with tracking, www. or a trailing slash, and the same words, is one key', () => {
  const a = dedupeKey('NLNG Undergraduate Scholarship 2026', 'https://www.example.org/nlng-2026/?utm_source=x#top');
  const b = dedupeKey('NLNG undergraduate scholarship, 2026!', 'http://example.org/nlng-2026');
  assert.equal(a, b);
  assert.notEqual(a, dedupeKey('NLNG Undergraduate Scholarship 2027', 'https://example.org/nlng-2026'), 'a new edition is new');
  assert.equal(normaliseUrl('https://Example.org/A/index.html'), 'example.org/a');
  assert.ok(sameSite('https://blog.example.com.ng/x', 'https://www.example.com.ng/y'));
  assert.ok(!sameSite('https://nlng.com/apply', 'https://scholarsblog.ng/nlng'));
});

test('keyword filter: keeps Nigerian undergraduate opportunities; skips postgraduate-only, foreign-only and paid schemes', () => {
  assert.equal(classify('NLNG Undergraduate Scholarship 2026 for Nigerian students').keep, true);
  assert.equal(classify('MTN Internship for university students').type, 'internship');
  assert.equal(classify('Federal Government Bursary Award for 200L students').keep, true);
  assert.equal(classify('Top 10 football transfers this week').keep, false);
  assert.equal(classify('Fully funded scholarship', 'For students in Germany').keep, true, 'students counts as relevant');
  assert.equal(classify('Shell PhD Scholarship for Nigerians').reason, 'postgraduate only');
  assert.equal(classify('Masters and undergraduate scholarships for Nigerians').keep, true, 'undergraduate too');
  assert.equal(classify('Gates Scholarship for students', 'US citizens only').reason, 'for citizens of another country only');
  assert.equal(classify('Easy scholarship for Nigerian students', 'Pay ₦5,000 processing fee to apply').reason, 'asks for a fee to apply');
  assert.equal(classify('Scholarship for Nigerian undergraduates', 'There is no application fee.').keep, true);
});

test('watchlist matching by name or alias, whole words, any case; aliases worked out from the name', () => {
  assert.deepEqual(deriveAliases('NLNG Undergraduate Scholarship'), ['NLNG']);
  assert.deepEqual(deriveAliases('SPDC (Shell) National Merit Scholarship').sort(), ['SPDC', 'Shell']);
  assert.deepEqual(deriveAliases('Federal Government of Nigeria (FGN) Undergraduate Scholarship').sort(), ['FGN', 'Federal Government of Nigeria']);
  assert.deepEqual(deriveAliases('Jim Ovia Scholarship'), ['Jim Ovia']);
  const list = [
    { id: 'nlng', name: 'NLNG Undergraduate Scholarship', aliases: ['NLNG', 'Nigeria LNG'] },
    { id: 'mtn', name: 'MTN Science and Technology Scholarship', aliases: ['MTN'] },
  ];
  assert.equal(matchWatchlist('Nigeria LNG opens its 2026 scholarship', list)?.id, 'nlng');
  assert.equal(matchWatchlist('nlng scholarship: apply now', list)?.id, 'nlng');
  assert.equal(matchWatchlist('MTN Foundation scholarship 2026', list)?.id, 'mtn');
  assert.equal(matchWatchlist('Mountain scholarship', list), null, 'whole words only');
});

test('robots.txt: our own group wins over *, longest rule wins, Allow on a tie, wildcards', () => {
  const txt = `User-agent: *\nDisallow: /private\nAllow: /private/scholarships\n\nUser-agent: BadBot\nDisallow: /\n`;
  assert.equal(robotsAllows(txt, '/private/x'), false);
  assert.equal(robotsAllows(txt, '/private/scholarships/nlng'), true);
  assert.equal(robotsAllows(txt, '/news'), true);
  assert.equal(robotsAllows(`User-agent: JCCF-FUTA-ScholarshipBot\nDisallow: /\n\nUser-agent: *\nAllow: /`, '/anything'), false);
  assert.equal(robotsAllows(`User-agent: *\nDisallow: /*.pdf$`, '/list.pdf'), false);
  assert.equal(robotsAllows(`User-agent: *\nDisallow:`, '/x'), true);
  assert.equal(robotsAllows('', '/x'), true);
});

test('fetched text is made plain: no tags, scripts or entities survive; excerpts stay under 200 characters', () => {
  assert.equal(plainText('<p>Apply <b>now</b><script>alert(1)</script> &amp; win &lt;script&gt;x&lt;/script&gt;</p>'), 'Apply now & win');
  assert.ok(excerpt('word '.repeat(100)).length <= 200);
  const items = parseFeed(`<rss><channel><item><title><![CDATA[NLNG Scholarship <i>2026</i>]]></title><link>https://example.org/nlng</link><description>&lt;p&gt;Deadline: 31 December 2026&lt;/p&gt;</description></item></channel></rss>`, 'https://example.org/feed');
  assert.deepEqual(items, [{ title: 'NLNG Scholarship 2026', link: 'https://example.org/nlng', text: 'Deadline: 31 December 2026' }]);
  const page = parsePage(`<nav><a href="/home">Home page of the blog</a></nav><a href="/s/1">MTN Scholarship for students 2026</a><a href="javascript:alert(1)">Click this javascript link</a>`, 'https://example.org/list');
  assert.deepEqual(page.map((p) => p.link), ['https://example.org/s/1']);
  assert.deepEqual(findDates('Opens 1st November, 2026 and closes December 15, 2026 (15/12/2026)').map((d) => d.date), ['2026-11-01', '2026-12-15']);
  assert.equal(findDeadline('Opens 1 November 2026. Deadline: 15 December 2026.'), '2026-12-15');
});

test('per-run limit: at most 5 due sources, the longest-unchecked first; inactive and not-yet-due ones wait', () => {
  const now = new Date('2026-12-15T05:00:00Z');
  const s = (id: string, last: string | null, extra: Partial<Source> = {}): Source => ({ id, name: id, url: `https://${id}.org`, kind: 'page', active: true, check_every_days: 1, last_checked_at: last, ...extra });
  const sources = [
    s('a', '2026-12-14T05:00:00Z'), s('b', null), s('c', '2026-12-10T05:00:00Z'), s('d', '2026-12-13T05:00:00Z'), s('e', '2026-12-12T05:00:00Z'),
    s('f', '2026-12-11T05:00:00Z'), s('g', '2026-12-14T20:00:00Z'), s('h', null, { active: false }), s('i', '2026-12-13T05:00:00Z', { check_every_days: 7 }),
  ];
  assert.equal(MAX_SOURCES_PER_RUN, 5);
  assert.deepEqual(dueSources(sources, now).map((x) => x.id), ['b', 'c', 'f', 'e', 'd']);
});

let db: Awaited<ReturnType<typeof freshDb>>;
let requests: { url: string; ua: string | null }[] = [];
const SITE_PAGES: Record<string, { status: number; body: string }> = {};
const fakeFetch = (async (url: string | URL, init?: RequestInit) => {
  const u = String(url);
  requests.push({ url: u, ua: new Headers(init?.headers).get('user-agent') });
  const page = SITE_PAGES[u];
  return page ? new Response(page.body, { status: page.status }) : new Response('not found', { status: 404 });
}) as typeof fetch;

before(async () => {
  db = await freshDb();
  (globalThis as { __testSupabase?: unknown }).__testSupabase = fakeSupabase(db);
});
beforeEach(async () => {
  requests = [];
  for (const k of Object.keys(SITE_PAGES)) delete SITE_PAGES[k];
  await db.exec(`delete from public.opportunities; delete from public.scholarship_sources; delete from public.scholarship_watchlist;`);
});

const FEED = `<rss><channel>
  <item><title>NLNG Undergraduate Scholarship 2026 for Nigerian students</title><link>https://blog.example/nlng-2026?utm_source=rss</link><description>Deadline: 31 December 2026. Open to 100L students.</description></item>
  <item><title>MTN Internship for university students</title><link>https://blog.example/mtn</link><description>Apply soon.</description></item>
  <item><title>PhD scholarship in Canada</title><link>https://blog.example/phd</link><description>Doctoral only.</description></item>
  <item><title>Celebrity news</title><link>https://blog.example/news</link><description>Nothing here.</description></item>
</channel></rss>`;

test('a source check saves suggestions once, marks watchlist matches, keeps only a short excerpt, and logs in plain words', async () => {
  await db.exec(`insert into public.scholarship_sources (id, name, url, kind) values ('00000000-0000-0000-0000-00000000000a', 'Scholarship blog', 'https://blog.example/feed', 'rss')`);
  await db.exec(`insert into public.scholarship_watchlist (name, aliases) values ('NLNG Undergraduate Scholarship', '{NLNG}')`);
  SITE_PAGES['https://blog.example/robots.txt'] = { status: 200, body: 'User-agent: *\nDisallow: /private' };
  SITE_PAGES['https://blog.example/feed'] = { status: 200, body: FEED };
  const sb = fakeSupabase(db) as never;
  const now = new Date('2026-12-15T05:00:00Z');
  const [r] = await checkSources(sb, { now, fetchImpl: fakeFetch });
  assert.equal(r.result, 'Found 2 new, 0 already known, 2 not relevant (1 watchlist match).');
  assert.ok(requests.every((x) => x.ua === USER_AGENT), 'our user agent on every request');
  assert.equal(requests[0].url, 'https://blog.example/robots.txt', 'robots.txt first');
  const rows = (await db.query<{ title: string; status: string; watch: boolean; deadline: string | null; excerpt: string }>(`select title, status, watchlist_id is not null as watch, deadline::text, excerpt from public.opportunities order by title`)).rows;
  assert.deepEqual(rows.map((x) => [x.title, x.status, x.watch, x.deadline]), [
    ['MTN Internship for university students', 'suggested', false, null],
    ['NLNG Undergraduate Scholarship 2026 for Nigerian students', 'suggested', true, '2026-12-31'],
  ]);
  assert.ok(rows.every((x) => x.excerpt.length <= 200));
  const src = (await db.query<{ last_result: string; checked: boolean }>(`select last_result, last_checked_at is not null as checked from public.scholarship_sources`)).rows[0];
  assert.deepEqual(src, { last_result: r.result, checked: true });

  // The next day: nothing suggested twice, even if the link's tracking changes.
  SITE_PAGES['https://blog.example/feed'] = { status: 200, body: FEED.replace('utm_source=rss', 'utm_source=email') };
  const [again] = await checkSources(sb, { now: new Date('2026-12-16T05:00:00Z'), fetchImpl: fakeFetch });
  assert.equal(again.result, 'Found 0 new, 2 already known, 2 not relevant.');
  assert.equal((await db.query(`select 1 from public.opportunities`)).rows.length, 2);
});

test('robots.txt is respected: a disallowed page is never fetched', async () => {
  await db.exec(`insert into public.scholarship_sources (name, url, kind) values ('Blocked', 'https://shy.example/scholarships', 'page')`);
  SITE_PAGES['https://shy.example/robots.txt'] = { status: 200, body: 'User-agent: *\nDisallow: /scholarships' };
  SITE_PAGES['https://shy.example/scholarships'] = { status: 200, body: '<a href="/x">NLNG Scholarship for Nigerian students</a>' };
  const [r] = await checkSources(fakeSupabase(db) as never, { fetchImpl: fakeFetch });
  assert.equal(r.ok, false);
  assert.match(r.result, /robots\.txt asks bots not to read this page/);
  assert.deepEqual(requests.map((x) => x.url), ['https://shy.example/robots.txt']);
});

test('“Test this source now” (dry) shows what it would find and saves nothing', async () => {
  await db.exec(`insert into public.scholarship_sources (id, name, url, kind, active) values ('00000000-0000-0000-0000-00000000000b', 'Off for now', 'https://blog.example/feed', 'rss', false)`);
  SITE_PAGES['https://blog.example/feed'] = { status: 200, body: FEED };
  const [r] = await checkSources(fakeSupabase(db) as never, { only: '00000000-0000-0000-0000-00000000000b', dry: true, fetchImpl: fakeFetch });
  assert.equal(r.candidates.filter((c) => c.status === 'new').length, 2);
  assert.equal((await db.query(`select 1 from public.opportunities`)).rows.length, 0);
  assert.equal((await db.query<{ c: boolean }>(`select last_checked_at is null as c from public.scholarship_sources`)).rows[0].c, true);
});

test('auto-expiry: an approved opportunity expires the day after its deadline', async () => {
  await db.exec(`insert into public.opportunities (title, status, official_url, summary, deadline, rolling, dedupe_key) values
    ('Closed yesterday', 'approved', 'https://x.org', 'Words.', '2026-12-14', false, 'e1'),
    ('Closes today', 'approved', 'https://x.org', 'Words.', '2026-12-15', false, 'e2'),
    ('Rolling', 'approved', 'https://x.org', 'Words.', null, true, 'e3'),
    ('Old suggestion', 'suggested', null, null, '2026-01-01', false, 'e4')`);
  assert.equal(await expireOpportunities(fakeSupabase(db) as never, '2026-12-15'), 1);
  const rows = (await db.query<{ title: string; status: string }>(`select title, status from public.opportunities order by title`)).rows;
  assert.deepEqual(rows.map((x) => `${x.title}: ${x.status}`), ['Closed yesterday: watching_next_cohort', 'Closes today: approved', 'Old suggestion: suggested', 'Rolling: approved']);
});
