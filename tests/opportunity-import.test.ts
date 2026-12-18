import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { before, test } from 'node:test';
import { describeImport, importSeed, looksLikeOpportunities } from '@/lib/opportunities/import';
import { parseSeed } from '@/lib/opportunities/seed';
import { freshDb } from './helpers/db';
import { fakeSupabase } from './helpers/fake-supabase';

// Importing the opportunities file: the backoffice and the script share these rules.

const HEAD = 'type,title,sponsor,official_link,reference_link,deadline,rolling,opens_on,usual_window,levels,field_of_study,min_cgpa,amount,summary,eligibility_notes,open_to_futa,status_15_dec_2026,checked';
const CSV = `${HEAD}
Scholarship,NLNG Undergraduate Scholarship,Nigeria LNG,https://nlng.com/s,,,No,,November-December,100L,All programmes,Any,"₦300,000 a year",For first-year students. It pays every year.,Age 18-25,Yes,Check now,Checked 15 Dec 2026
Internship,Lafarge Africa Internship,Lafarge Africa,https://lafarge.ng,,,No,,Varies,300L;400L,Engineering and science,,,"Industrial training. Paid.",,Maybe,Unknown,Not checked
Scholarship,BOVAS Undergraduate Scholarship,BOVAS Foundation,,https://blog.example/bovas,,No,,June-July,200L,STEM,3.50,Full tuition,Pays tuition. For UI students.,University of Ibadan students only.,No,Not for FUTA students,Checked 15 Dec 2026`;

let db: Awaited<ReturnType<typeof freshDb>>;
before(async () => { db = await freshDb(); });

test('new rows go in as drafts; a second import changes nothing; published ones are never touched', async () => {
  const sb = fakeSupabase(db) as never;
  const { rows } = parseSeed(CSV);
  const first = await importSeed(sb, rows, { apply: true });
  assert.equal(describeImport(first), '3 added as drafts, 0 updated, 0 skipped.');
  const saved = (await db.query<{ title: string; status: string; watch_enabled: boolean }>(`select title, status, watch_enabled from public.opportunities order by title`)).rows;
  assert.deepEqual(saved.map((r) => [r.title, r.status, r.watch_enabled]), [
    ['BOVAS Undergraduate Scholarship', 'suggested', false], ['Lafarge Africa Internship', 'suggested', true], ['NLNG Undergraduate Scholarship', 'suggested', true],
  ]);

  const again = await importSeed(sb, rows, { apply: true });
  assert.equal(describeImport(again), '0 added as drafts, 0 updated, 3 skipped (3 no change).');

  // An executive publishes NLNG; the file changes its amount: the published one stays as the executive left it.
  await db.exec(`update public.opportunities set status = 'approved', summary = 'Our words. Two sentences.', rolling = true where title = 'NLNG Undergraduate Scholarship'`);
  const edited = parseSeed(CSV.replace('₦300,000 a year', '₦350,000 a year').replace('Industrial training. Paid.', 'Industrial training for SIWES. Paid.')).rows;
  const third = await importSeed(sb, edited, { apply: true });
  assert.equal(describeImport(third), '0 added as drafts, 1 updated, 2 skipped (1 already published (left alone); 1 no change).');
  assert.equal((await db.query<{ amount: string }>(`select amount from public.opportunities where title = 'NLNG Undergraduate Scholarship'`)).rows[0].amount, '₦300,000 a year');
});

test('a dry run writes nothing', async () => {
  await db.exec(`delete from public.opportunities`);
  const r = await importSeed(fakeSupabase(db) as never, parseSeed(CSV).rows, { apply: false });
  assert.equal(r.inserted, 3);
  assert.equal((await db.query(`select 1 from public.opportunities`)).rows.length, 0);
});

test('the Sources import recognises the opportunities file (and not a sources list)', () => {
  assert.equal(looksLikeOpportunities(CSV), true);
  assert.equal(looksLikeOpportunities('\uFEFF' + CSV), true);
  assert.equal(looksLikeOpportunities('name,url,kind,active,check_every_days,notes\nBlog,https://x.org,rss,yes,1,'), false);
  let real: string;
  try { real = readFileSync('jccf-opportunities-seed.csv', 'utf8'); } catch { return; }
  assert.equal(looksLikeOpportunities(real), true);
});
