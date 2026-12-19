import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { inboxLabel, locate, SECTIONS } from '@/app/backoffice/sections';
import { SETTINGS } from '@/lib/admin-content/settings-specs';
import { SPECS } from '@/lib/admin-content/specs';
import { applyChanges, convert, toRaw } from '@/lib/admin-content/values';
import { recordPublish, undoable, undoPublish, type Version } from '@/lib/admin-content/versions';
import { as, deniedAs, freshDb, makeExecutive } from './helpers/db';
import { fakeSupabase } from './helpers/fake-supabase';

// Part 3 (backoffice sections) and Part 4 (Settings: every field, draft/publish, history and undo).

let db: Awaited<ReturnType<typeof freshDb>>;
let exec: string;
before(async () => {
  db = await freshDb();
  exec = await makeExecutive(db, 'exec@example.com');
});

test('sections: every page lands in the right section and tab; old addresses still belong somewhere', () => {
  const at = (p: string) => { const h = locate(p); return h && `${h.section.label} › ${h.tab.label}`; };
  assert.equal(at('/backoffice'), 'Home › Home');
  assert.equal(at('/backoffice/programmes/import'), 'Content › Programmes & sermons');
  assert.equal(at('/backoffice/programmes/programme-abc'), 'Content › Programmes & sermons');
  assert.equal(at('/backoffice/sermons/new'), 'Content › Programmes & sermons');
  assert.equal(at('/backoffice/automations'), 'Messages › Automatic & sending');
  assert.equal(at('/backoffice/sending'), 'Messages › Automatic & sending');
  assert.equal(at('/backoffice/newsletters/new'), 'Messages › Messages');
  assert.equal(at('/backoffice/lists/12'), 'People › Lists');
  assert.equal(at('/backoffice/messages/5'), 'Inbox › Contact messages');
  assert.equal(at('/backoffice/prayer'), 'Inbox › Prayer requests');
  assert.equal(at('/backoffice/leadership'), 'People › Lists');
  assert.equal(at('/backoffice/birthdays'), 'People › Birthdays');
  assert.equal(at('/backoffice/scholarships'), 'Content › Opportunities');
  assert.equal(at('/backoffice/fellowships'), 'Content › Fellowships');
  assert.equal(at('/backoffice/settings'), 'Settings › Settings');
  assert.equal(at('/backoffice/settings/units/unit-1'), 'Settings › Settings');
  assert.equal(at('/backoffice/settings/new-generation'), 'Settings › Settings');
  assert.equal(at('/backoffice/content'), 'Settings › Settings');
  assert.equal(at('/backoffice/settingsx'), null, 'a look-alike address is no section');
  for (const s of SECTIONS) assert.equal(locate(s.href)?.section.key, s.key, `${s.label}'s menu link opens its own section`);
  assert.deepEqual(SECTIONS.filter((s) => s.bar).map((s) => s.label), ['Home', 'Inbox', 'Content', 'Messages'], 'the phone bar holds four, plus More');
  assert.equal(inboxLabel(2, 1), '2 unread messages · 1 prayer request');
  assert.equal(inboxLabel(0, 0), 'Nothing waiting');
  assert.deepEqual(SECTIONS.map((s) => s.label), ['Home', 'Inbox', 'Content', 'Messages', 'People', 'Settings']);
});

test('website settings: live times, numbers, social links and the featured programme go in and come back out the same', () => {
  const spec = SETTINGS.site;
  const raw = {
    isLive: 'on', liveTitle: 'Sunday Service', liveVideoId: 'https://youtu.be/dQw4w9WgXcQ',
    liveWindows: JSON.stringify([{ _key: 'w1', day: 'Sunday', start: '4:00 PM', end: '20:00' }, { _key: 'blank', day: '', start: '', end: '' }]),
    featuredProgramme: 'programme-123', pinnedVideoId: '', stats: JSON.stringify([{ value: '60', suffix: '+', label: 'Fellowships', note: '' }]),
    instagramPosts: '[]', whatsappChannel: 'https://whatsapp.com/channel/x', email: 'jccf@example.org', phone: '', address: '', mapUrl: '',
    'socials.instagram': 'https://instagram.com/jccf', 'socials.facebook': '', 'socials.telegram': '', 'socials.youtube': 'https://youtube.com/@jccf', 'socials.whatsapp': '',
  };
  const { set, unset, errors } = convert(spec, raw, { mode: 'form', isNew: false, existing: null, key: () => 'k' });
  assert.deepEqual(errors, []);
  assert.deepEqual(set.liveWindows, [{ _type: 'liveWindow', _key: 'w1', day: 'Sunday', start: '16:00', end: '20:00' }], 'a blank item is left out; 4:00 PM is 16:00');
  assert.deepEqual(set.featuredProgramme, { _type: 'reference', _ref: 'programme-123' });
  assert.deepEqual(set.stats, [{ _type: 'stat', _key: 'k', value: 60, suffix: '+', label: 'Fellowships' }]);
  assert.equal(set.liveVideoId, 'dQw4w9WgXcQ');
  assert.ok(unset.includes('socials.facebook') && unset.includes('instagramPosts'));

  const doc = applyChanges({ _id: 'siteSettings', socials: { facebook: 'https://fb.com/old', youtube: 'https://youtube.com/@jccf' } }, set, unset);
  assert.deepEqual(doc.socials, { youtube: 'https://youtube.com/@jccf', instagram: 'https://instagram.com/jccf' }, 'dotted names reach inside socials; cleared ones go');
  const back = toRaw(spec, doc, 'form').raw;
  assert.equal(back['socials.instagram'], 'https://instagram.com/jccf');
  assert.equal(back.featuredProgramme, 'programme-123');
  assert.deepEqual(JSON.parse(back.liveWindows), [{ _key: 'w1', day: 'Sunday', start: '16:00', end: '20:00' }]);
});

test('settings checks: account number, times, simple text, numbers per line, and a required item field', () => {
  const give = convert(SETTINGS.give, { accountNumber: '022295327', bankName: 'Wema Bank', accountName: 'JCCF' }, { mode: 'form', isNew: false, existing: null });
  assert.match(give.errors.join(' '), /Account number: a Nigerian account number has 10 digits/);
  const step = JSON.stringify([{ title: 'Write the letter', body: '## A heading', illustration: 'letter', documents: '' }]);
  const join = convert(SETTINGS.join, { intro: 'How to join.', steps: step, faq: JSON.stringify([{ question: 'When?', answer: '' }]) }, { mode: 'form', isNew: false, existing: null });
  assert.match(join.errors.join(' '), /Steps, step 1: What happens: only paragraphs/);
  assert.match(join.errors.join(' '), /Questions, question 1: Add the answer/);
  const lw = convert(SETTINGS.site, { liveWindows: JSON.stringify([{ day: 'Sunday', start: '25:00', end: '20:00' }]) }, { mode: 'form', isNew: false, existing: null });
  assert.match(lw.errors.join(' '), /time 1: From: write the time like 16:00/);
  const types = SPECS['programme-types'];
  const t = convert(types, { name: 'Teaching Week', slug: '', sermonModel: 'days', sermonDays: '7\n1\n2\n3\n4', offDays: JSON.stringify([{ day: '5', label: 'Choir concert' }]) }, { mode: 'form', isNew: true, existing: null, key: () => 'k' });
  assert.deepEqual(t.errors, []);
  assert.deepEqual(t.set.sermonDays, [1, 2, 3, 4, 7]);
  assert.deepEqual(t.set.offDays, [{ _type: 'offDay', _key: 'k', day: 5, label: 'Choir concert' }]);
  assert.match(convert(types, { name: 'X', sermonModel: 'days', sermonDays: 'Monday' }, { mode: 'form', isNew: true, existing: null }).errors.join(' '), /one whole number per line/);
});

test('history table: executives read, add and mark undone; nobody deletes; the public sees nothing', async () => {
  const add = `insert into public.content_versions (doc_id, doc_type, label, before, after, actor) values ('giveSettings', 'giveSettings', 'Give page', null, '{}', 'exec@example.com')`;
  await as(db, 'authenticated', (tx) => tx.query(add), exec); // an executive may add
  assert.equal((await db.query(`select 1 from public.content_versions`)).rows.length, 1);
  await as(db, 'authenticated', (tx) => tx.query(`update public.content_versions set undone_at = now() where doc_id = 'giveSettings'`), exec);
  assert.match(await deniedAs(db, 'authenticated', `update public.content_versions set label = 'x'`) ?? 'allowed', /permission denied/, 'only the undone columns can change');
  assert.match(await deniedAs(db, 'authenticated', `delete from public.content_versions`) ?? 'allowed', /permission denied/);
  assert.match(await deniedAs(db, 'anon', `select * from public.content_versions`) ?? 'allowed', /permission denied/);
  const stranger = crypto.randomUUID();
  const seen = await as(db, 'authenticated', (tx) => tx.query(`select id from public.content_versions`), stranger);
  assert.equal(seen.rows.length, 0, 'a signed-in non-executive sees no history');
});

test('publish, then undo: the page goes back as it was; only the newest publish of a page can be undone', async () => {
  await db.query(`delete from public.content_versions`);
  const sb = fakeSupabase(db) as unknown as SupabaseClient;
  const who = { sb, email: 'exec@example.com' };
  const store = new Map<string, Record<string, unknown>>([['giveSettings', { _id: 'giveSettings', _type: 'giveSettings', bankName: 'Wema Bank', _rev: 'r1' }]]);
  const client = {
    getDocument: async (id: string) => store.get(id),
    createOrReplace: async (d: Record<string, unknown> & { _id: string }) => { store.set(d._id, d); return d; },
  } as never;

  const v1 = { _id: 'giveSettings', _type: 'giveSettings', bankName: 'GTBank' };
  assert.equal(await recordPublish(who, { docId: 'giveSettings', docType: 'giveSettings', label: 'Give page', before: store.get('giveSettings')!, after: v1 }), null);
  store.set('giveSettings', v1);
  await new Promise((r) => setTimeout(r, 5));
  await recordPublish(who, { docId: 'giveSettings', docType: 'giveSettings', label: 'Give page', before: v1, after: { ...v1, bankName: 'Access' } });
  store.set('giveSettings', { ...v1, bankName: 'Access' });

  const list = (await sb.from('content_versions').select('*').order('created_at', { ascending: false })).data as Version[];
  assert.equal(list.length, 2);
  assert.deepEqual([...undoable(list)], [list[0].id], 'only the newest');
  assert.equal(list[1].before?._rev, undefined, 'Sanity’s bookkeeping isn’t copied');
  const older = await undoPublish(who, client, list[1].id);
  assert.deepEqual(older, { ok: false, error: 'Something newer was published since. Undo that first.' });

  const r = await undoPublish(who, client, list[0].id);
  assert.deepEqual(r, { ok: true, label: 'Give page' });
  assert.equal(store.get('giveSettings')!.bankName, 'GTBank');
  assert.deepEqual(await undoPublish(who, client, list[0].id), { ok: false, error: 'That publish was already undone.' });
  const audit = await db.query<{ summary: string; area: string }>(`select summary, area from public.audit_log where area = 'content' order by created_at`);
  assert.deepEqual(audit.rows.map((a) => a.summary.replace(/ \(from .*\)$/, '')), ['Published Give page', 'Published Give page', 'Undid the publish of Give page']);
});
