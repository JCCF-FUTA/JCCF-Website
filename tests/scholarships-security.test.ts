import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { GET } from '@/app/api/cron/daily/route';
import { dailyJob } from '@/lib/automations/job';
import { freshDb } from './helpers/db';
import { fakeSupabase } from './helpers/fake-supabase';

// Part B, Step 6: the finder can't be started from outside, and its work is logged with the daily run.

let db: Awaited<ReturnType<typeof freshDb>>;
const realFetch = globalThis.fetch;
let calls: string[] = [];

before(async () => {
  db = await freshDb();
  (globalThis as { __testSupabase?: unknown }).__testSupabase = fakeSupabase(db);
  delete process.env.BREVO_API_KEY;
  globalThis.fetch = (async (url: string | URL) => {
    const u = String(url);
    calls.push(u);
    if (u === 'https://blog.example/robots.txt') return new Response('User-agent: *\nAllow: /', { status: 200 });
    if (u === 'https://blog.example/feed') return new Response('<rss><item><title>KPMG Scholarship for Nigerian undergraduates</title><link>https://blog.example/kpmg</link><description>&lt;script&gt;alert(1)&lt;/script&gt;Apply now.</description></item></rss>', { status: 200 });
    return new Response('', { status: 404 });
  }) as typeof fetch;
  await db.exec(`insert into public.scholarship_sources (name, url, kind) values ('Blog', 'https://blog.example/feed', 'rss')`);
});
after(() => { globalThis.fetch = realFetch; });

test('the daily job (and so the finder) refuses anyone without CRON_SECRET', async () => {
  process.env.CRON_SECRET = 'right-secret';
  for (const auth of [null, 'Bearer wrong', 'right-secret']) {
    const res = await GET(new Request('https://www.jccffuta.org/api/cron/daily', { headers: auth ? { authorization: auth } : {} }));
    assert.equal(res.status, 401, String(auth));
  }
  delete process.env.CRON_SECRET;
  assert.equal((await GET(new Request('https://www.jccffuta.org/api/cron/daily', { headers: { authorization: 'Bearer ' } }))).status, 503, 'no secret set: nothing runs');
  assert.deepEqual(calls, [], 'no source was fetched');
  assert.equal((await db.query(`select 1 from public.dispatcher_runs`)).rows.length, 0, 'no run happened');
});

test('a daily run checks the sources, saves plain-text suggestions, and logs it in dispatcher_runs', async () => {
  const r = await dailyJob({ db: fakeSupabase(db) as never, now: new Date('2026-12-16T05:00:00Z'), programmes: [] });
  assert.deepEqual(r.errors, []);
  const s = (await db.query<{ title: string; excerpt: string; status: string }>(`select title, excerpt, status from public.opportunities`)).rows;
  assert.deepEqual(s, [{ title: 'KPMG Scholarship for Nigerian undergraduates', excerpt: 'Apply now.', status: 'suggested' }], 'no markup is kept');
  const run = (await db.query<{ details: { scholarships: { sourcesChecked: number; newSuggestions: number; results: string[] } } }>(`select details from public.dispatcher_runs where kind = 'daily'`)).rows[0];
  assert.equal(run.details.scholarships.sourcesChecked, 1);
  assert.equal(run.details.scholarships.newSuggestions, 1);
  assert.deepEqual(run.details.scholarships.results, ['Blog: Found 1 new, 0 already known.']);
});
