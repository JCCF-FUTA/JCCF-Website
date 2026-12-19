import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { before, test } from 'node:test';
import { describeImport, importSeed, looksLikeOpportunities, replaceAll, RETIRED } from '@/lib/opportunities/import';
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

// ───── Replacing the whole list with a new file (19 Dec 2026) ─────
const HEAD2 = `${HEAD},watch_mode,watch_query,watch_urls,documents_required,how_to_apply,key_requirements,requirements_source`;
const CSV2 = `${HEAD2}
Scholarship,NLNG Undergraduate Scholarship,Nigeria LNG,https://nlng.com/s,,,No,,November-December,100L,All programmes,Any,"₦400,000 a year",For first-year students. It pays every year.,,Yes,Check now,Checked 19 Dec 2026,official,,https://nlng.com/s,"CV; transcript",Apply on the portal.,100L full-time,Read on the official page 19 Dec 2026
Scholarship,BOVAS Scholarship,BOVAS Foundation,,https://blog.example/bovas,,No,,June-July,200L,STEM,3.50,Full tuition,Pays tuition. For UI students.,,Yes,Unknown,Not checked,aggregator,BOVAS scholarship,https://agg.example/?s=bovas | https://agg2.example/?s=bovas,,,,Not found`;

test('the new columns: aggregator mode watches the listing site; requirements are read', () => {
  const { rows, problems } = parseSeed(CSV2);
  assert.deepEqual(problems, []);
  const [nlng, bovas] = rows;
  assert.equal(nlng.documents_required, 'CV; transcript');
  assert.equal(nlng.key_requirements, '100L full-time');
  assert.equal(nlng.watch_mode, 'official');
  assert.equal(bovas.watch_mode, 'aggregator');
  assert.equal(bovas.watch_query, 'BOVAS scholarship');
  assert.deepEqual(bovas.watch_urls, ['https://agg.example/?s=bovas', 'https://agg2.example/?s=bovas']);
  assert.equal(bovas.watch_enabled, true);
  assert.equal(bovas.watch_url, 'https://agg.example/?s=bovas');
});

test('replace: the file wins; what is missing is retired and kept, and comes back as a draft if it returns', async () => {
  await db.exec(`delete from public.opportunity_checks; delete from public.opportunities`);
  const sb = fakeSupabase(db) as never;
  await importSeed(sb, parseSeed(CSV).rows, { apply: true });
  // Lafarge was published by an executive; it isn't in the new file.
  await db.exec(`update public.opportunities set status = 'approved', summary = 'Our words. Two sentences.', rolling = true where title = 'Lafarge Africa Internship'`);

  const dry = await replaceAll(sb, parseSeed(CSV2).rows, { apply: false });
  assert.deepEqual([dry.inserted, dry.updated, dry.retired], [1, 1, 2]);
  assert.equal((await db.query(`select 1 from public.opportunities where status = 'rejected'`)).rows.length, 0, 'a dry run writes nothing');

  const r = await replaceAll(sb, parseSeed(CSV2).rows, { apply: true });
  assert.equal(r.error, undefined);
  assert.deepEqual([r.inserted, r.updated, r.retired], [1, 1, 2]);
  const all = (await db.query<{ title: string; status: string; reject_reason: string | null; amount: string | null; documents_required: string | null; watch_mode: string; watch_enabled: boolean }>(
    `select title, status, reject_reason, amount, documents_required, watch_mode, watch_enabled from public.opportunities order by title`)).rows;
  assert.equal(all.length, 4, 'nothing is deleted');
  const by = Object.fromEntries(all.map((x) => [x.title, x]));
  assert.equal(by['NLNG Undergraduate Scholarship'].amount, '₦400,000 a year');
  assert.equal(by['NLNG Undergraduate Scholarship'].documents_required, 'CV; transcript');
  assert.equal(by['BOVAS Scholarship'].status, 'suggested');
  assert.equal(by['BOVAS Scholarship'].watch_mode, 'aggregator');
  for (const t of ['Lafarge Africa Internship', 'BOVAS Undergraduate Scholarship']) {
    assert.equal(by[t].status, 'rejected');
    assert.ok(by[t].reject_reason?.startsWith(RETIRED));
    assert.equal(by[t].watch_enabled, false);
  }

  const again = await replaceAll(sb, parseSeed(CSV2).rows, { apply: true });
  assert.deepEqual([again.inserted, again.updated, again.unchanged, again.retired], [0, 0, 2, 0], 'running it twice changes nothing');

  // Lafarge comes back in a later file: revived as a draft.
  const back = await replaceAll(sb, parseSeed(`${CSV2}\n${CSV.split('\n')[2]},official,,,,,,`).rows, { apply: true });
  assert.ok(back.lines.some((l) => l.action === 'revive' && l.title === 'Lafarge Africa Internship'));
  assert.equal((await db.query<{ status: string }>(`select status from public.opportunities where title = 'Lafarge Africa Internship'`)).rows[0].status, 'suggested');
});
