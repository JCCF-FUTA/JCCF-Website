import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { before, beforeEach, test } from 'node:test';
import { digestSubject, digestText } from '@/lib/opportunities/digest';
import { cadence, nextCheckAt } from '@/lib/opportunities/schedule';
import { fieldsOf, mapSeedRow, parseSeed, seedChanges } from '@/lib/opportunities/seed';
import { aroundQuery, classifySignal, visibleText } from '@/lib/opportunities/signal';
import { checkOne, pickDue, runWatch, WATCH_UA, worthTelling, type WatchItem } from '@/lib/opportunities/watch';
import { daysToWindowStart, inWindow, parseWindow } from '@/lib/opportunities/window';
import { freshDb } from './helpers/db';
import { fakeSupabase } from './helpers/fake-supabase';

// The opportunities seed import and the "is it open?" watcher.

const TODAY = '2026-12-16';
const pad = (s: string) => `${s} ${'This page tells students about the programme, who may apply and what it pays. '.repeat(4)}`;

test('window parser: ranges, wrap-around, notes in brackets, “Rolling” and junk', () => {
  assert.deepEqual(parseWindow('June-July'), { months: [6, 7], start: 6 });
  assert.deepEqual(parseWindow('November-January'), { months: [1, 11, 12], start: 11 });
  assert.deepEqual(parseWindow('April-May (2026 closed 15 May)'), { months: [4, 5], start: 4 });
  assert.deepEqual(parseWindow('Mid December-early January'), { months: [1, 12], start: 12 });
  assert.deepEqual(parseWindow('Late in the year (2026 round closed 10 Dec 2026)'), null, 'the bracket is only notes');
  for (const junk of ['Rolling', 'Varies', 'Mid-year', 'Unknown', '', null, 'asdf 123']) assert.equal(parseWindow(junk), null, String(junk));
  assert.equal(inWindow(parseWindow('November-January'), TODAY), true);
  assert.equal(daysToWindowStart(parseWindow('January-March')!, TODAY), 16);
  assert.equal(daysToWindowStart(parseWindow('June')!, TODAY), 167);
});

test('signal rules: open words, closed words, a future deadline, only past dates, changed, too little text', () => {
  const v = (text: string, prev?: string) => classifySignal({ text: pad(text), today: TODAY, hash: 'new', previousHash: prev });
  assert.equal(v('Applications are open for the 2027 cohort.').signal, 'open');
  assert.equal(v('Click here to apply now.').signal, 'open');
  assert.equal(v('Applications are now closed. Thank you.').signal, 'closed');
  assert.equal(v('We are no longer accepting applications.').signal, 'closed');
  const future = v('Applications are closed for tracking, but the deadline: 31 January 2027 applies.');
  assert.deepEqual([future.signal, future.deadlineFound], ['open', '2027-01-31'], 'a future deadline wins');
  assert.equal(v('The closing date was 15 May 2026.').signal, 'closed', 'only past dates');
  assert.equal(v('Our office is closed on public holidays.').signal, 'closed');
  assert.equal(v('Welcome to our scholarship programme.', 'old').signal, 'changed');
  assert.equal(v('Welcome to our scholarship programme.', 'new').signal, 'unknown', 'same hash: no change');
  assert.equal(classifySignal({ text: 'Loading…', today: TODAY, hash: 'x' }).signal, 'unreachable');
  const cohort = classifySignal({ text: pad('Applications open on 12 January 2027.'), today: TODAY, hash: 'next' });
  assert.deepEqual([cohort.signal, cohort.opensOnFound], ['open', '2027-01-12']);
  assert.ok(v('Apply now').detail.length <= 160);
  assert.equal(visibleText('<nav>Apply now</nav><footer>closed</footer><main>Hello</main><script>apply now</script>'), 'Hello');
});

test('next check: daily near a deadline or the window; monthly when closed with the window far off; weekly otherwise', () => {
  const base = { today: TODAY, deadline: null, rolling: false, usualWindow: null, signal: 'unknown', failCount: 0 };
  assert.equal(cadence({ ...base, deadline: '2027-01-05' }), 'daily', 'deadline in 20 days');
  assert.equal(cadence({ ...base, deadline: '2027-01-08' }), 'weekly', 'deadline in 23 days');
  assert.equal(cadence({ ...base, usualWindow: 'November-December' }), 'daily', 'inside the window');
  assert.equal(cadence({ ...base, usualWindow: 'January-March' }), 'daily', 'window starts within 30 days');
  assert.equal(cadence({ ...base, usualWindow: 'March-April' }), 'weekly');
  assert.equal(cadence({ ...base, usualWindow: 'June-July', signal: 'closed' }), 'monthly', 'closed, window 5+ months away');
  assert.equal(cadence({ ...base, usualWindow: 'Rolling' }), 'weekly', 'unreadable window');
  assert.equal(cadence({ ...base, deadline: '2027-01-05', failCount: 3 }), 'monthly', 'check by hand: off the daily run');
  assert.equal(nextCheckAt({ ...base, deadline: '2027-01-05' }).at, '2026-12-17T04:30:00.000Z', 'before the next morning run');
});

test('seed mapping: drafts, “not open to FUTA” never watched, no link means nothing to watch', () => {
  const row = (o: Record<string, string>) => mapSeedRow({ type: 'Scholarship', title: 'X', official_link: 'https://x.org/apply', open_to_futa: 'Yes', rolling: 'No', levels: '100L;200L', ...o }).row!;
  assert.deepEqual([row({}).watch_enabled, row({}).watch_url, row({}).levels], [true, 'https://x.org/apply', ['100L', '200L']]);
  assert.deepEqual([row({ open_to_futa: 'No' }).watch_enabled, row({ open_to_futa: 'No' }).watch_url], [false, null]);
  assert.equal(row({ official_link: '' }).watch_enabled, false);
  assert.equal(row({ rolling: 'Yes' }).rolling, true);
  assert.equal(row({ type: 'Fellowship' }).type, 'fellowship');
  assert.equal(mapSeedRow({ type: 'Job', title: 'X' }).row, null);
  assert.deepEqual([fieldsOf('All programmes'), fieldsOf('STEM'), fieldsOf('Engineering and science'), fieldsOf('Accounting, finance, business, tech'), fieldsOf('Any (tech interest)')], ['all', 'stem', 'stem', null, null]);
  const r = row({ checked: 'Checked 15 Dec 2026', status_15_dec_2026: 'Not open' });
  assert.equal(r.checked_note, 'Checked 15 Dec 2026 · Status on 15 Dec 2026: Not open');
  assert.deepEqual(seedChanges({ ...r, levels: ['200L', '100L'] }, r), {}, 'same values: nothing to update');
  assert.deepEqual(Object.keys(seedChanges({ ...r, amount: 'old' }, r)), ['amount']);
});

test('the real seed file maps every row', () => {
  let csv: string;
  try { csv = readFileSync('jccf-opportunities-seed.csv', 'utf8'); } catch { return; }
  const { rows, problems } = parseSeed(csv);
  assert.deepEqual(problems, []);
  assert.equal(rows.length, 88);
  assert.ok(rows.filter((r) => r.open_to_futa === 'No').every((r) => !r.watch_enabled));
});

// ───── The watcher against a fake web ─────
const item = (o: Partial<WatchItem>): WatchItem => ({ id: 'x', title: 'X', status: 'suggested', watch_enabled: true, watch_url: null, official_url: 'https://a.org/s', deadline: null, rolling: false, usual_window: null, last_content_hash: null, last_signal: null, fail_count: 0, last_etag: null, last_modified_header: null, next_check_at: null, ...o });

test('picking: due ones only, never-checked first, one per site, at most the limit', () => {
  const now = new Date('2026-12-16T05:00:00Z');
  const items = [
    item({ id: 'later', official_url: 'https://b.org', next_check_at: '2026-12-20T00:00:00Z' }),
    item({ id: 'due', official_url: 'https://c.org', next_check_at: '2026-12-15T00:00:00Z' }),
    item({ id: 'new', official_url: 'https://a.org/1' }),
    item({ id: 'same-site', official_url: 'https://a.org/2' }),
    item({ id: 'off', official_url: 'https://d.org', watch_enabled: false }),
    item({ id: 'nolink', official_url: null }),
    item({ id: 'rejected', official_url: 'https://e.org', status: 'rejected' }),
  ];
  assert.deepEqual(pickDue(items, now).map((i) => i.id), ['new', 'due']);
  assert.deepEqual(pickDue(items, now, 1).map((i) => i.id), ['new']);
});

let db: Awaited<ReturnType<typeof freshDb>>;
let seen: { url: string; headers: Headers }[] = [];
let web: Record<string, () => Response> = {};
const fakeFetch = (async (url: string | URL, init?: RequestInit) => {
  const u = String(url);
  seen.push({ url: u, headers: new Headers(init?.headers) });
  const page = web[u];
  if (!page) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } });
  return page();
}) as typeof fetch;

before(async () => { db = await freshDb(); });
beforeEach(async () => { seen = []; web = {}; await db.exec(`delete from public.opportunity_checks; delete from public.opportunities;`); });

async function add(title: string, url: string, extra = '') {
  const { rows } = await db.query<{ id: string }>(`insert into public.opportunities (title, official_url, watch_url, dedupe_key${extra ? ', usual_window' : ''}) values ($1, $2, $2, $1${extra ? ', $3' : ''}) returning id`, extra ? [title, url, extra] : [title, url]);
  return rows[0].id;
}

test('a real run: robots first, our user agent, the signal and check saved; dry runs write nothing; robots blocks are respected', async () => {
  await add('Open one', 'https://open.org/apply', 'January-February');
  await add('Blocked one', 'https://shy.org/apply');
  await add('Gone one', 'https://gone.org/apply');
  web['https://open.org/robots.txt'] = () => new Response('User-agent: *\nAllow: /');
  web['https://open.org/apply'] = () => new Response(`<html><nav>closed</nav><main>${pad('Applications are open. Deadline: 31 January 2027.')}</main></html>`, { headers: { etag: '"v1"' } });
  web['https://shy.org/robots.txt'] = () => new Response('User-agent: JCCFFUTA-OpportunityWatch\nDisallow: /');
  const sb = fakeSupabase(db) as never;
  const now = new Date('2026-12-16T05:00:00Z');

  const dry = await runWatch(sb, { now, fetchImpl: fakeFetch, dry: true });
  assert.equal(dry.results.length, 3);
  assert.equal((await db.query(`select 1 from public.opportunity_checks`)).rows.length, 0, 'dry: nothing written');

  seen = [];
  const run = await runWatch(sb, { now, fetchImpl: fakeFetch });
  const by = (t: string) => run.results.find((r) => r.title === t)!;
  assert.deepEqual([by('Open one').signal, by('Open one').deadlineFound, by('Open one').cadence], ['open', '2027-01-31', 'daily']);
  assert.deepEqual([by('Blocked one').signal, by('Blocked one').detail], ['unknown', 'robots.txt blocks checking - check by hand']);
  assert.ok(!seen.some((s) => s.url === 'https://shy.org/apply'), 'a blocked page is never fetched');
  assert.deepEqual([by('Gone one').signal, by('Gone one').detail], ['unreachable', 'Not checked: the web address wasn’t found (check the link).']);
  assert.ok(seen.every((s) => s.headers.get('user-agent') === WATCH_UA));
  assert.ok(seen.every((s) => !s.headers.get('cookie')), 'no cookies');
  const saved = (await db.query<{ title: string; last_signal: string; last_etag: string | null; fail_count: number }>(`select title, last_signal, last_etag, fail_count from public.opportunities order by title`)).rows;
  assert.deepEqual(saved.map((r) => [r.title, r.last_signal, r.fail_count]), [['Blocked one', 'unknown', 0], ['Gone one', 'unreachable', 1], ['Open one', 'open', 0]]);
  const check = (await db.query<{ signal: string; deadline_found: string }>(`select signal, deadline_found::text from public.opportunity_checks c join public.opportunities o on o.id = c.opportunity_id where o.title = 'Open one'`)).rows[0];
  assert.deepEqual(check, { signal: 'open', deadline_found: '2027-01-31' });
  assert.equal((await db.query<{ deadline: string | null }>(`select deadline from public.opportunities where title = 'Open one'`)).rows[0].deadline, null, 'the real deadline is never overwritten');

  // The next check asks "changed?"; a 304 keeps the signal.
  await db.exec(`update public.opportunities set next_check_at = null`);
  web['https://open.org/apply'] = () => new Response(null, { status: 304 });
  seen = [];
  const again = await runWatch(sb, { now: new Date('2026-12-17T05:00:00Z'), fetchImpl: fakeFetch });
  assert.equal(seen.find((s) => s.url === 'https://open.org/apply')?.headers.get('if-none-match'), '"v1"');
  assert.equal(again.results.find((r) => r.title === 'Open one')!.signal, 'open');
});

test('three unreachable checks in a row: “check by hand”, once, and off the daily run', async () => {
  await add('Flaky', 'https://flaky.org/x');
  const sb = fakeSupabase(db) as never;
  const results = [];
  for (let d = 16; d <= 19; d++) {
    await db.exec(`update public.opportunities set next_check_at = null`);
    results.push((await runWatch(sb, { now: new Date(`2026-12-${d}T05:00:00Z`), fetchImpl: fakeFetch })).results[0]);
  }
  assert.deepEqual(results.map((r) => [r.failCount, r.handCheckNow, r.cadence]), [[1, false, 'weekly'], [2, false, 'weekly'], [3, true, 'monthly'], [4, false, 'monthly']]);
  assert.match(results[2].detail, /^Unreachable 3 times in a row: check by hand/);
});

test('the digest: one email only when something opened, changed or needs a hand check', () => {
  const r = (o: object) => ({ id: '1', title: 'NLNG', url: 'https://nlng.com', http: 200, signal: 'open', detail: 'Applications are open', deadlineFound: null, hash: null, etag: null, lastModified: null, previousSignal: null, failCount: 0, handCheckNow: false, cadence: 'daily', nextCheckAt: '', ...o }) as never;
  const t = worthTelling([r({}), r({ id: '2', previousSignal: 'open' }), r({ id: '3', signal: 'changed' }), r({ id: '4', signal: 'changed' }), r({ id: '5', signal: 'unreachable', handCheckNow: true })]);
  assert.equal(digestSubject(t), 'Opportunities: 1 just opened, 2 changed, 1 to check by hand');
  assert.match(digestText(t), /• NLNG: looks open now\n {2}What we saw: Applications are open\n {2}Official page: https:\/\/nlng\.com\n {2}In the backoffice: .*scholarships\?tab=all&open=1/);
  const none = worthTelling([r({ previousSignal: 'open' }), r({ signal: 'closed' })]);
  assert.equal(none.opened.length + none.changed.length + none.byHand.length, 0, 'nothing to tell: no email');
});

test('aggregator mode: only the text around the award counts', async () => {
  const listing = `Other awards. Shell scholarship applications are now open, apply now. ${'Filler about many awards. '.repeat(40)} BOVAS Scholarship 2027: the deadline is 20 January 2027 for students. ${'More filler. '.repeat(80)}`;
  const near = aroundQuery(listing, 'BOVAS scholarship');
  assert.ok(near.includes('20 January 2027'));
  assert.ok(!near.includes('Shell'), 'another award’s “apply now” is out of range');
  assert.equal(aroundQuery('Nothing about it here.', 'BOVAS scholarship'), '');
  assert.ok(aroundQuery('The Bovas Foundation award…', 'BOVAS scholarship').includes('Bovas'), 'falls back to the first word');

  const robots = new Map<string, string | null | { error: string }>([['https://agg.example', '']]);
  const page = (html: string) => (async () => new Response(html, { status: 200 })) as unknown as typeof fetch;
  const agg = item({ watch_url: 'https://agg.example/?s=bovas', watch_mode: 'aggregator', watch_query: 'BOVAS scholarship' });
  const now = new Date(`${TODAY}T08:00:00Z`);
  const open = await checkOne(agg, { now, fetchImpl: page(`<main>${listing}</main>`), robots });
  assert.equal(open.signal, 'open');
  assert.equal(open.deadlineFound, '2027-01-20');
  const none = await checkOne(agg, { now, fetchImpl: page(`<main>Shell scholarship: apply now. ${'Filler. '.repeat(60)}</main>`), robots });
  assert.equal(none.signal, 'unknown');
  assert.match(none.detail, /No post about “BOVAS scholarship”/);
});
