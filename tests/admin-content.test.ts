import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bodyToText, textToBody } from '@/lib/admin-content/body-text';
import { fieldForHeader, SPECS } from '@/lib/admin-content/specs';
import { convert, imageUrl, KEEP, parseWhen, toRaw } from '@/lib/admin-content/values';

// The backoffice's add/edit/import engine: bodies as text, typed values → Sanity, and back.

let n = 0;
const key = () => `k${++n}`;

const SAMPLE = `## What happened

The **Household** gathered for *three days* at [GSF](https://maps.google.com/?q=GSF).

> Unity is not uniformity.

- Prayer
- Teaching
1. Day one
2. Day two

[scripture: Ephesians 4:13] Till we all come in the unity of the faith,
and of the knowledge of the Son of God.

[quote: Pastor A. B.] Keep the fire burning.

[youtube: https://youtu.be/dQw4w9WgXcQ | Day two recording]

[image: image-abc123-1600x900-jpg | The choir on day two | Choir]`;

test('a body written as text becomes Portable Text, and comes back the same', () => {
  const body = textToBody(SAMPLE, key);
  assert.deepEqual(body.map((b) => [b._type, (b as { style?: string }).style ?? (b as { listItem?: string }).listItem ?? '']), [
    ['block', 'h2'], ['block', 'normal'], ['block', 'blockquote'], ['block', 'normal'], ['block', 'normal'], ['block', 'normal'], ['block', 'normal'],
    ['scripture', ''], ['pullQuote', ''], ['youtube', ''], ['image', ''],
  ]);
  const p = body[1] as { children: { text: string; marks: string[] }[]; markDefs: { _key: string; href: string }[] };
  assert.deepEqual(p.children.map((c) => [c.text, c.marks.length ? c.marks[0].replace(/^k\d+$/, 'link') : '']), [
    ['The ', ''], ['Household', 'strong'], [' gathered for ', ''], ['three days', 'em'], [' at ', ''], ['GSF', 'link'], ['.', ''],
  ]);
  assert.equal(p.markDefs[0].href, 'https://maps.google.com/?q=GSF');
  assert.deepEqual(body.slice(3, 7).map((b) => (b as { listItem?: string }).listItem), ['bullet', 'bullet', 'number', 'number']);
  assert.equal((body[7] as { verse?: string }).verse, 'Till we all come in the unity of the faith, and of the knowledge of the Son of God.');
  assert.deepEqual(body[10], { _type: 'image', _key: (body[10] as { _key: string })._key, asset: { _type: 'reference', _ref: 'image-abc123-1600x900-jpg' }, alt: 'The choir on day two', caption: 'Choir' });

  const back = bodyToText(body);
  assert.deepEqual(back.unsupported, []);
  // The verse that ran over two lines comes back on one; everything else exactly as written.
  assert.equal(back.text, SAMPLE.replace(',\nand of', ', and of'));
  assert.deepEqual(textToBody(back.text, () => 'x').map((b) => b._type), body.map((b) => b._type));
});

test('a body with something the text form can’t hold is left for the Studio', () => {
  const r = bodyToText([{ _type: 'block', _key: 'a', style: 'h4', markDefs: [], children: [{ _type: 'span', _key: 's', text: 'Small', marks: [] }] }, { _type: 'table', _key: 'b' }]);
  assert.deepEqual(r.unsupported.sort(), ['a “h4” heading', 'a “table” block']);
  const spec = SPECS.blog;
  const { raw, studioOnly } = toRaw(spec, { title: 'T', body: [{ _type: 'table', _key: 'b' }] }, 'form');
  assert.equal(raw.body, KEEP);
  assert.deepEqual(studioOnly.body, ['a “table” block']);
  // Saving the form leaves that body alone.
  const c = convert(spec, { ...raw, title: 'T', category: 'news', date: '2026-12-08 09:00', excerpt: 'E' }, { mode: 'form', isNew: false });
  assert.ok(!('body' in c.set) && !c.unset.includes('body'));
});

test('times are Nigerian time, typed the ways people type them', () => {
  assert.deepEqual(parseWhen('2026-12-08 18:00'), { iso: '2026-12-08T18:00:00+01:00', dateOnly: false });
  assert.deepEqual(parseWhen('8/12/2026 6:00 PM'), { iso: '2026-12-08T18:00:00+01:00', dateOnly: false });
  assert.deepEqual(parseWhen('2026-12-08T17:00:00Z'), { iso: '2026-12-08T18:00:00+01:00', dateOnly: false });
  assert.deepEqual(parseWhen('2026-12-08'), { iso: '2026-12-08T00:00:00+01:00', dateOnly: true });
  assert.equal(parseWhen('31/02/2026 6pm'), null);
  assert.equal(parseWhen('next friday'), null);
});

test('a programme from the form: checks, address from the title, people, lists; empty fields are cleared', () => {
  const spec = SPECS.programmes;
  const ok = convert(spec, {
    title: 'Teaching Week 2027', kind: 'Teaching Week', series: 'Teaching Week', start: '2027-06-08T18:00', end: '2027-06-14T20:00', allDay: '',
    slug: '', venue: '', ministers: 'Pastor A. B. Name | Guest minister\nBro. C. D.', telegramAlbumLinks: 'https://t.me/jccffuta/12',
    relatedVideoIds: 'https://youtu.be/dQw4w9WgXcQ', recordingUrl: '', photos: JSON.stringify([{ ref: 'image-abc-1200x800-jpg', alt: 'Opening prayer' }]),
  }, { mode: 'form', isNew: true, key });
  assert.deepEqual(ok.errors, []);
  assert.equal(ok.set.series, 'teaching-week');
  assert.deepEqual(ok.set.slug, { _type: 'slug', current: 'teaching-week-2027' });
  assert.equal(ok.set.start, '2027-06-08T18:00:00+01:00');
  assert.equal(ok.set.allDay, false);
  assert.deepEqual((ok.set.ministers as object[]).map((m) => ({ ...m, _key: 'k' })), [
    { _type: 'minister', _key: 'k', name: 'Pastor A. B. Name', role: 'Guest minister' }, { _type: 'minister', _key: 'k', name: 'Bro. C. D.' },
  ]);
  assert.deepEqual(ok.set.relatedVideoIds, ['dQw4w9WgXcQ']);
  assert.equal((ok.set.photos as { alt: string }[])[0].alt, 'Opening prayer');
  assert.ok(ok.unset.includes('venue') && ok.unset.includes('recordingUrl'));

  const bad = convert(spec, { title: '', kind: 'X', start: '2027-06-08', end: '2027-06-01T10:00', series: 'Crusade', mapUrl: 'maps', photos: JSON.stringify([{ ref: 'image-abc-1200x800-jpg', alt: ' ' }]) }, { mode: 'form', isNew: true });
  assert.deepEqual([...bad.errors].sort(), [
    'Add the title.', 'Map link must be a full link starting with https://', 'Photos: one photo needs a description.',
    'Series: “Crusade” isn’t one of Teaching Week, Prayer and Prophetic Week, Workers’ Retreat, Freshers’ Summit, Handover Service, Other programmes.',
    'Starts: add the time, or tick “time not announced”.', 'Web address can’t be empty: add a title.',
  ].sort());

  // Time not announced: dates only, the end runs to the end of the day.
  const allDay = convert(spec, { title: 'PPW', kind: 'PPW', start: '2027-02-01', end: '2027-02-07', allDay: 'on' }, { mode: 'form', isNew: true });
  assert.deepEqual([allDay.set.start, allDay.set.end, allDay.errors], ['2027-02-01T00:00:00+01:00', '2027-02-07T23:59:00+01:00', []]);
});

test('reminder settings: on and the four committees by default, even for programmes made before them', () => {
  const spec = SPECS.programmes;
  // A programme saved before the reminder fields existed shows them at their defaults, so saving keeps them.
  const { raw } = toRaw(spec, { title: 'PPW', kind: 'PPW', start: '2027-01-25T00:00:00+01:00' }, 'form');
  assert.equal(raw.remindersEnabled, 'on');
  assert.equal(raw.reminderLists, 'committee-of-presidents,committee-of-general-secretaries,household-executives,jccf-unit-assistants');
  const base = { title: 'PPW', kind: 'PPW', start: '2027-01-25T18:00', slug: 'ppw' };
  const saved = convert(spec, { ...base, remindersEnabled: 'on', reminderLists: 'alumni,committee-of-presidents', reminderNote: 'Come with a friend.', meetingPoints: 'South Gate\nNorth Gate', livestreamUrl: 'https://youtube.com/live/x' }, { mode: 'form', isNew: true });
  assert.deepEqual(saved.errors, []);
  assert.deepEqual([saved.set.remindersEnabled, saved.set.reminderLists, saved.set.reminderNote, saved.set.meetingPoints], [true, ['alumni', 'committee-of-presidents'], 'Come with a friend.', ['South Gate', 'North Gate']]);
  // Nothing ticked: no lists (subscribers only). Unticked: no reminders.
  const none = convert(spec, { ...base, remindersEnabled: '', reminderLists: '' }, { mode: 'form', isNew: true });
  assert.deepEqual([none.set.remindersEnabled, none.set.reminderLists], [false, []]);
  // A spreadsheet can name lists by title.
  const sheet = convert(spec, { ...base, start: '2027-01-25 18:00', reminderLists: 'Alumni | School Officials' }, { mode: 'sheet', isNew: true });
  assert.deepEqual(sheet.set.reminderLists, ['alumni', 'school-officials']);
  assert.match(convert(spec, { ...base, reminderLists: 'Choir' }, { mode: 'form', isNew: true }).errors.join(), /isn’t one of/);
});

test('editing ministers keeps the photos of people still listed', () => {
  const existing = { ministers: [{ _type: 'minister', _key: 'm1', name: 'Pastor A', role: 'Host', photo: { asset: { _ref: 'image-x-1x1-jpg' } } }] };
  const c = convert(SPECS.programmes, { title: 'X', kind: 'X', start: '2027-01-01 10:00', ministers: 'pastor a | Guest\nNew Person' }, { mode: 'form', isNew: false, existing, key });
  const [a, b] = c.set.ministers as Record<string, unknown>[];
  assert.deepEqual(a, { _type: 'minister', _key: 'm1', name: 'pastor a', role: 'Guest', photo: { asset: { _ref: 'image-x-1x1-jpg' } } });
  assert.equal(b.name, 'New Person');
  assert.ok(!('photo' in b));
});

test('a spreadsheet row: headers by name or label, blank cells leave things as they are, yes/no, Nigerian dates', () => {
  const spec = SPECS.leaders;
  assert.equal(fieldForHeader(spec, 'Office')?.name, 'office');
  assert.equal(fieldForHeader(spec, 'short charge or quote (president)')?.name, 'quote');
  assert.equal(fieldForHeader(spec, 'photo'), null); // pictures can't go in a cell
  const upd = convert(spec, { name: 'Ada Obi', office: '', group: 'Unit coordinator', order: '3' }, { mode: 'sheet', isNew: false });
  assert.deepEqual(upd, { set: { name: 'Ada Obi', group: 'unit', order: 3 }, unset: [], errors: [] });
  const add = convert(spec, { name: 'Ada Obi', office: '' }, { mode: 'sheet', isNew: true });
  assert.deepEqual(add.errors, ['Add the office.']);

  const sermon = convert(SPECS.sermons, { title: 'The Kingdom', date: '6/12/2026', youtubeId: 'https://youtu.be/dQw4w9WgXcQ', durationSec: '52:10', audioSizeMb: '31.5' }, { mode: 'sheet', isNew: true });
  assert.deepEqual(sermon.errors, []);
  assert.deepEqual([sermon.set.date, sermon.set.youtubeId, sermon.set.durationSec, (sermon.set.slug as { current: string }).current], ['2026-12-06', 'dQw4w9WgXcQ', 3130, 'the-kingdom']);
  // An existing sermon keeps its address when the sheet has no slug.
  assert.ok(!('slug' in convert(SPECS.sermons, { title: 'Renamed', slug: '' }, { mode: 'sheet', isNew: false }).set));
});

test('export: the same values as cells, and back in unchanged', () => {
  const doc = { title: 'Teaching Week', kind: 'Teaching Week', slug: { current: 'tw' }, start: '2027-06-08T17:00:00Z', allDay: false, ministers: [{ name: 'A', role: 'B' }], telegramAlbumLinks: ['https://t.me/a/1', 'https://t.me/a/2'], relatedVideoIds: ['dQw4w9WgXcQ'] };
  const { raw } = toRaw(SPECS.programmes, doc, 'sheet');
  assert.equal(raw.start, '2027-06-08 18:00');
  assert.equal(raw.allDay, 'no');
  assert.equal(raw.telegramAlbumLinks, 'https://t.me/a/1 | https://t.me/a/2');
  assert.equal(raw.ministers, 'A | B');
  assert.ok(!('photos' in raw) && !('flyer' in raw));
  const back = convert(SPECS.programmes, raw, { mode: 'sheet', isNew: false });
  assert.deepEqual(back.errors, []);
  assert.equal(back.set.start, '2027-06-08T18:00:00+01:00');
  assert.deepEqual(back.set.telegramAlbumLinks, doc.telegramAlbumLinks);
  assert.equal(imageUrl('image-abc123-1600x900-jpg', 'proj', 'production'), 'https://cdn.sanity.io/images/proj/production/abc123-1600x900.jpg');
  assert.equal(imageUrl('nope', 'proj', 'production'), null);
});
