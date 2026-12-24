import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, atLagos, easterSunday, holidaysIn } from '@/lib/automations/dates';
import { calendarUrl, mapsUrl } from '@/lib/automations/links';
import { planDays, stillSendable } from '@/lib/automations/plan';
import { BIRTHDAY_MESSAGES, birthdayIndex, gsOpening, GS_OPENINGS, reminderCopy } from '@/lib/automations/copy';
import { greetingAudience, gsAudience, mergePeople, reminderAudience, type ContactRow, type SubscriberRow } from '@/lib/automations/people';
import type { AutoProgramme } from '@/lib/automations/types';

// Step 6: what gets planned on which day, and for whom.

const prog = (over: Partial<AutoProgramme> = {}): AutoProgramme => ({
  id: 'p1', slug: 'love-feast', title: 'Love Feast', start: '2027-05-01T16:00:00.000Z', end: '2027-05-01T19:00:00.000Z', venue: 'Main Auditorium', ...over,
});
const reminders = (rows: ReturnType<typeof planDays>) => rows.filter((r) => r.kind === 'reminder').map((r) => [r.offset_days, r.due_date]);

test('Easter by the Gregorian algorithm, 2027–2030, and the holidays that follow it', () => {
  assert.deepEqual([2027, 2028, 2029, 2030].map(easterSunday), ['2027-03-28', '2028-04-16', '2029-04-01', '2030-04-21']);
  const h = Object.fromEntries(holidaysIn(2027).map((x) => [x.key, x.day]));
  assert.deepEqual(h, { 'good-friday': '2027-03-26', easter: '2027-03-28', ascension: '2027-05-06', pentecost: '2027-05-16', independence: '2027-10-01', christmas: '2027-12-25', 'boxing-day': '2027-12-26' });
});

test('reminders: 50, 40, 30, 21, 14, 7, 3, 2 and 0 days before, at 7 AM Lagos', () => {
  const rows = planDays({ today: '2027-03-01', programmes: [prog()], birthdays: [], horizon: 80 });
  assert.deepEqual(reminders(rows), [[50, '2027-03-12'], [40, '2027-03-22'], [30, '2027-04-01'], [21, '2027-04-10'], [14, '2027-04-17'], [7, '2027-04-24'], [3, '2027-04-28'], [2, '2027-04-29'], [0, '2027-05-01']]);
  assert.equal(rows.find((r) => r.offset_days === 0)!.send_at, '2027-05-01T06:00:00.000Z');
  assert.equal(rows.find((r) => r.offset_days === 0)!.priority, 1, 'the day-of email goes first');
  assert.equal(rows.find((r) => r.offset_days === 14)!.priority, 3);
});

test('a programme added late gets only the reminders still ahead (no catch-up); reminders can be switched off', () => {
  const late = planDays({ today: '2027-04-21', programmes: [prog()], birthdays: [] });
  assert.deepEqual(reminders(late).map(([o]) => o), [7, 3, 2, 0]);
  assert.deepEqual(reminders(planDays({ today: '2027-04-21', programmes: [prog({ remindersEnabled: false })], birthdays: [] })), []);
  // Within the 30-day plan, nothing further out.
  assert.deepEqual(reminders(planDays({ today: '2027-03-01', programmes: [prog()], birthdays: [] })).map(([o]) => o), [50, 40], 'the 30-day one (1 April) is 31 days out');
});

test('recap: once there is a recording or sermon, for 14 days; then given up, once', () => {
  const ended = prog({ start: '2027-05-01T16:00:00Z', end: '2027-05-01T19:00:00Z' });
  const kinds = (today: string, p: AutoProgramme, done = new Set<string>()) => planDays({ today, programmes: [p], birthdays: [], recapDone: done }).filter((r) => r.kind === 'recap');
  assert.equal(kinds('2027-05-03', ended).length, 0, 'nothing uploaded yet');
  assert.equal(kinds('2027-05-03', { ...ended, recordingUrl: 'https://youtu.be/x' }).length, 1);
  assert.equal(kinds('2027-05-03', { ...ended, sermons: [{ title: 'S', slug: 's' }] })[0].status, undefined);
  assert.equal(kinds('2027-05-03', { ...ended, recordingUrl: 'https://youtu.be/x' }, new Set(['p1'])).length, 0, 'already sent');
  const gaveUp = kinds('2027-05-16', ended);
  assert.equal(gaveUp.length, 1);
  assert.equal(gaveUp[0].status, 'dropped');
  assert.match(gaveUp[0].error!, /14 days/);
});

test('greetings: new month on the 1st, new year instead on 1 January; holidays; GS email on Saturdays at 3 PM', () => {
  const rows = planDays({ today: '2026-12-20', programmes: [], birthdays: [], horizon: 20 });
  const by = (k: string) => rows.filter((r) => r.kind === k).map((r) => r.due_date);
  assert.deepEqual(by('new_year'), ['2027-01-01']);
  assert.deepEqual(by('new_month'), [], 'no new-month email on 1 January');
  assert.deepEqual(by('holiday'), ['2026-12-25', '2026-12-26']);
  assert.deepEqual(by('gs_weekly'), ['2026-12-26', '2027-01-02', '2027-01-09']);
  assert.equal(rows.find((r) => r.kind === 'gs_weekly')!.send_at, atLagos('2026-12-26', '15:00'));
  assert.deepEqual(planDays({ today: '2027-01-31', programmes: [], birthdays: [], horizon: 1 }).filter((r) => r.kind === 'new_month').map((r) => r.ref), ['2027-02']);
});

test('29 February birthdays are kept on 28 February in other years; the executives’ list includes tomorrow', () => {
  const b = [{ id: 'c1', day: 29, month: 2 }];
  const on = (today: string) => planDays({ today, programmes: [], birthdays: b, horizon: 0 }).map((r) => r.kind).filter((k) => k.startsWith('birthday')).sort();
  assert.deepEqual(on('2027-02-28'), ['birthday', 'birthday_admin_digest']);
  assert.deepEqual(on('2027-02-27'), ['birthday_admin_digest'], 'tomorrow’s birthday');
  assert.deepEqual(on('2028-02-28'), ['birthday_admin_digest']);
  assert.deepEqual(on('2028-02-29'), ['birthday', 'birthday_admin_digest']);
  assert.deepEqual(on('2027-03-05'), [], 'no birthdays today or tomorrow: no digest');
});

test('birthday messages: at least 8, each with a verse, never the same two years running', () => {
  assert.ok(BIRTHDAY_MESSAGES.length >= 8);
  assert.ok(BIRTHDAY_MESSAGES.every((m) => m.verse.text && m.verse.ref));
  for (const id of ['a', 'contact-2', crypto.randomUUID()]) for (let y = 2026; y < 2040; y++) assert.notEqual(birthdayIndex(id, y), birthdayIndex(id, y + 1));
});

test('every reminder offset has its own subject', () => {
  const subjects = [50, 40, 30, 21, 14, 7, 3, 2, 0].map((o) => reminderCopy(o, 'Love Feast', '2027-05-01').subject);
  assert.equal(new Set(subjects).size, subjects.length);
});

test('Google Calendar link: the TEMPLATE page with UTC times; all-day when the time isn’t announced', () => {
  const u = new URL(calendarUrl(prog()));
  assert.equal(`${u.origin}${u.pathname}`, 'https://calendar.google.com/calendar/render');
  assert.equal(u.searchParams.get('action'), 'TEMPLATE');
  assert.equal(u.searchParams.get('dates'), '20270501T160000Z/20270501T190000Z');
  assert.equal(u.searchParams.get('location'), 'Main Auditorium, FUTA, Akure');
  assert.match(u.searchParams.get('details')!, /\/programmes\/love-feast/);
  const allDay = new URL(calendarUrl(prog({ start: '2027-05-01T00:00:00+01:00', end: null, allDay: true })));
  assert.equal(allDay.searchParams.get('dates'), '20270501/20270502');
});

test('Google Maps link: a search for "<place>, FUTA, Akure"', () => {
  assert.equal(mapsUrl('South Gate'), 'https://www.google.com/maps/search/?api=1&query=South%20Gate%2C%20FUTA%2C%20Akure');
  assert.equal(new URL(mapsUrl('Main Auditorium')).searchParams.get('query'), 'Main Auditorium, FUTA, Akure');
  assert.equal(new URL(mapsUrl('Oba Ile, Akure')).searchParams.get('query'), 'Oba Ile, Akure');
});

test('GS opening: every version says "JCCF is all of us" and names the fellowship', () => {
  for (let w = 0; w < GS_OPENINGS.length * 2; w++) {
    const s = gsOpening('Deeper Life Campus Fellowship', w);
    assert.match(s, /JCCF is all of us/);
    assert.match(s, /Deeper Life Campus Fellowship/);
  }
});

test('late items: greetings and "Send later" wait up to 3 days; reminders never', () => {
  assert.equal(stillSendable('new_month', 2), true);
  assert.equal(stillSendable('new_month', 4), false);
  assert.equal(stillSendable('reminder', 1), false);
  assert.equal(stillSendable('reminder', 0), true);
});

// ───────── Who gets what ─────────

const sub = (email: string, over: Partial<SubscriberRow> = {}): SubscriberRow => ({ id: Math.floor(Math.random() * 1e6), email, status: 'active', on_newsletter: true, first_name: null, name: null, unsubscribe_token: crypto.randomUUID(), ...over });
const contact = (id: string, email: string | null, over: Partial<ContactRow> = {}): ContactRow => ({ id, full_name: `Person ${id}`, title: null, greeting_name: null, email, phone: null, fellowship: 'ECWA Campus Fellowship', birthday_day: null, birthday_month: null, unsubscribed_at: null, ...over });

test('preferences: all, fewer (7, 0 and the recap) and none; unsubscribed and bounced get nothing; one email each', () => {
  const people = mergePeople(
    [sub('all@x.com'), sub('fewer@x.com', { reminder_pref: 'fewer' }), sub('none@x.com', { reminder_pref: 'none' }), sub('gone@x.com', { status: 'unsubscribed' }), sub('bounced@x.com', { status: 'bounced' }), sub('both@x.com')],
    [contact('c1', 'cop@x.com'), contact('c2', 'GONE@x.com'), contact('c3', 'both@x.com', { reminder_pref: 'fewer' }), contact('c4', 'left@x.com', { unsubscribed_at: '2026-01-01' }), contact('c5', null), contact('c6', 'alumni@x.com')],
    [
      { contact_id: 'c1', slug: 'committee-of-presidents', listName: 'COP', position: 'President', is_current: true },
      { contact_id: 'c2', slug: 'committee-of-presidents', listName: 'COP', position: 'President', is_current: true },
      { contact_id: 'c4', slug: 'committee-of-presidents', listName: 'COP', position: null, is_current: true },
      { contact_id: 'c5', slug: 'committee-of-presidents', listName: 'COP', position: null, is_current: true },
      { contact_id: 'c6', slug: 'alumni', listName: 'Alumni', position: null, is_current: true },
      { contact_id: 'c6', slug: 'committee-of-presidents', listName: 'COP', position: null, is_current: false },
    ],
  );
  const emails = (o: number | 'recap') => reminderAudience(people.values(), prog(), o).map((p) => p.email).sort();
  assert.deepEqual(emails(14), ['all@x.com', 'cop@x.com']);
  assert.deepEqual(emails(7), ['all@x.com', 'both@x.com', 'cop@x.com', 'fewer@x.com']);
  assert.deepEqual(emails('recap'), ['all@x.com', 'both@x.com', 'cop@x.com', 'fewer@x.com']);
  assert.deepEqual(reminderAudience(people.values(), prog({ reminderLists: ['alumni'] }), 14).map((p) => p.email).sort(), ['all@x.com', 'alumni@x.com'], 'the programme’s own lists; past members of others don’t count');
  assert.ok(!people.has('gone@x.com'), 'unsubscribed as a subscriber: nothing, even on a list');
  assert.ok(!people.has('left@x.com'));
});

test('greetings: subscribers unless turned off; list members only when turned on. GS email: current General Secretaries', () => {
  const people = mergePeople(
    [sub('s@x.com'), sub('off@x.com', { greetings_opt_in: false }), sub('letter@x.com', { on_newsletter: false })],
    [contact('c1', 'member@x.com'), contact('c2', 'optin@x.com', { greetings_opt_in: true }), contact('g1', 'gs@x.com')],
    [
      { contact_id: 'c1', slug: 'alumni', listName: 'Alumni', position: null, is_current: true },
      { contact_id: 'c2', slug: 'alumni', listName: 'Alumni', position: null, is_current: true },
      { contact_id: 'g1', slug: 'committee-of-general-secretaries', listName: 'COGS', position: 'General Secretary', is_current: true },
    ],
  );
  assert.deepEqual(greetingAudience(people.values()).map((p) => p.email).sort(), ['optin@x.com', 's@x.com']);
  assert.deepEqual(gsAudience(people.values()).map((p) => [p.email, p.fellowship]), [['gs@x.com', 'ECWA Campus Fellowship']]);
});

test('planning dates stay on Lagos days', () => {
  assert.equal(addDays('2027-02-28', 1), '2027-03-01');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
});
