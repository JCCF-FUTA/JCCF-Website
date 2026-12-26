import 'server-only';
import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { executiveAccounts } from '@/lib/email';
import { isBirthdayOn } from '@/lib/contacts/birthday';
import { brevoSend, MAX_VERSIONS_PER_CALL, type Version } from '@/lib/newsletter/brevo-send';
import { subscribersByEmail } from '@/lib/newsletter/by-email';
import { sendingAllowance, type Allowance } from '@/lib/newsletter/allowance';
import { greetingName, hasGreetingName, tidyFirstName } from '@/lib/newsletter/greeting';
import { EMAIL_FRIEND } from '@/lib/email-templates/merge-tags';
import { processNewsletterQueue, type QueueRun } from '@/lib/newsletter/queue';
import { sendNotification } from '@/lib/notify';
import { SITE } from '@/lib/site';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { allocate, combineDaily, groupCarriesOver, priorityOfGroup, type DueMessage } from './compose';
import { BACKUP_RESERVE, CARRIES_OVER, COMBINED_KINDS, DRAFT_ALERT_DAYS, GS_WINDOW_DAYS, HORIZON_DAYS, KIND_LABEL, KIND_SWITCH, type Kind, type Settings } from './config';
import { birthdayMessage, GS_CLOSING, gsOpening, gsSubject, HOLIDAY_COPY, NEW_MONTH_DEFAULT, NEW_YEAR_COPY, recapCopy, reminderCopy } from './copy';
import { addDays, atLagos, daysBetween, lagosDayOf, longDay, monthName, type Day } from './dates';
import { greetingAudience, gsAudience, loadPeople, programmeLists, reminderAudience, scholarshipAudience, type ContactRow, type Membership, type Person } from './people';
import { digestIsEmpty, digestSubject, loadDigest, type DigestContent } from '@/lib/scholarships/digest';
import { hasRecapContent, planDays, reminderOffsetOn, startDay, stillSendable, type Planned } from './plan';
import { programmesFrom } from './programmes';
import { loadSettings } from './settings';
import { renderBirthday, renderDaily, renderDigest, renderGsWeekly, renderScholarshipDigest, type DigestPerson, type GsAnnouncement, type Section } from './templates';
import { finishRun, startRun } from './runs';
import type { AutoProgramme, BirthdayPerson } from './types';
import { withoutDeleted } from '@/lib/soft-delete';
import { emailTemplateText, fillEmailTemplate } from '@/lib/email-templates/variables';

/**
 * THE daily dispatcher (AUTOMATIONS.md), run by /api/cron/daily between 6 and 7 AM Lagos, and by
 * `npm run dispatch -- --date=… --dry` to see what a day would send.
 *
 * 1. Plan today … today + 30 (scheduled_messages; unique rows, so running twice plans nothing new).
 * 2. Take what is due today, check it still applies, and work out who gets it (people.ts).
 * 3. Combine each person's reminders, recaps and greetings into one email (compose.ts).
 * 4. Share out the day's allowance by priority; send with Brevo's scheduledAt for the exact time.
 * 5. Record what went, what was dropped and why; tell the executives about anything dropped.
 * 6. Then the newsletter queue gets what's left.
 * Test mode: nothing goes to members; one copy of each email goes to the executives, marked [TEST].
 */

export type Outcome = { id: number | null; kind: Kind; title: string; status: string; audience: number; sent: number; dropped: number; note?: string };
export type EnvelopeReport = { label: string; subject: string; people: number; granted: number; priority: number; sendAt: string };
export type DispatchReport = {
  day: Day; dry: boolean; test: boolean; paused: boolean; ready: boolean;
  allowance: Pick<Allowance, 'cap' | 'limit' | 'used' | 'left' | 'brevoLeft'> | null;
  planned: number; outcomes: Outcome[]; envelopes: EnvelopeReport[]; alerts: string[]; errors: string[];
  newsletter?: QueueRun;
};

export type Row = DueMessage & { status: string };
type Tally = { audience: number; sent: number; dropped: number; failed: number; carried: number; error?: string };
type Envelope = {
  label: string;
  messages: Row[];
  people: Person[];
  priority: number;
  carries: boolean;
  sendAt: string;
  audienceText: string;
  render: (testNote?: string) => Promise<{ html: string; text: string }>;
  subject: string;
  /** Per-person subject (birthday: their name), if any. */
  subjectFor?: (p: Person) => string;
};

const MANAGE = (token: string) => `${SITE.url}/unsubscribe?t=${token}`;
const PROGRAMME_KINDS: Kind[] = ['reminder', 'recap'];
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** Test mode sends one copy of each email to the executives; at most this many different emails a day. */
const TEST_COPIES_MAX = 12;

/**
 * `date`: run as if it were that Lagos day (with `dry`, for the simulation). `programmes`: use these
 * instead of reading Sanity (tests).
 */
export async function runDaily({ now = new Date(), date, dry: dryRun = false, db: given, programmes, previewTo }: { now?: Date; date?: Day; dry?: boolean; db?: SupabaseClient; programmes?: AutoProgramme[]; previewTo?: string[] } = {}): Promise<DispatchReport> {
  // "Send me a test now": a dry run that does send, a [TEST] copy of each email, to these addresses only.
  const dry = dryRun || !!previewTo;
  const db = given ?? supabaseAdmin();
  const today = date ?? lagosDayOf(now);
  const clock = date ? new Date(atLagos(today, '06:00')) : now;
  const report: DispatchReport = { day: today, dry, test: true, paused: false, ready: false, allowance: null, planned: 0, outcomes: [], envelopes: [], alerts: [], errors: [] };
  if (!db) { report.errors.push('Supabase isn’t connected.'); return report; }

  const settings = await loadSettings(db);
  report.ready = settings.ready;
  report.test = settings.test_mode;
  report.paused = settings.paused_all;
  if (!settings.ready) { report.errors.push(`Automatic emails are off until migration 0012 is run (${settings.error}).`); return report; }

  // One run at a time (the lock frees itself after 15 minutes if a run died).
  if (!dry) {
    const stale = new Date(clock.getTime() - 15 * 60_000).toISOString();
    const { data: lock } = await db.from('automation_settings').update({ run_started_at: new Date().toISOString() })
      .eq('id', true).or(`run_started_at.is.null,run_started_at.lt.${stale}`).select('id');
    if (!lock?.length) { report.errors.push('Another run is still going; this one did nothing.'); return report; }
  }
  try {
    await dispatchDay(db, settings, today, clock, dry, report, programmes, previewTo);
  } catch (e) {
    report.errors.push(e instanceof Error ? e.message : String(e));
  } finally {
    if (!dry) await db.from('automation_settings').update({ run_started_at: null }).eq('id', true);
  }
  return report;
}

type PlanStep = { programmes: AutoProgramme[]; programmesOk: boolean; fresh: Planned[]; added: number };

/**
 * Step 1, planning: today … today + 30 into scheduled_messages (unique rows: planning twice adds nothing).
 * Used by the daily job and by "Plan now" (planOnly). Reads Sanity and the database; never sends.
 */
async function planStep(db: SupabaseClient, today: Day, dry: boolean, report: Pick<DispatchReport, 'planned' | 'alerts' | 'errors'>, birthdays: BirthdayPerson[], scholarships: boolean, given?: AutoProgramme[]): Promise<PlanStep> {
  let programmes: AutoProgramme[] = [];
  let programmesOk = true;
  try { programmes = given ?? await programmesFrom(today); } catch (e) {
    programmesOk = false;
    report.errors.push(`Programmes couldn’t be read from Sanity, so no reminders or recaps were planned or sent: ${e instanceof Error ? e.message : e}`);
  }
  const { data: sched, error: schedError } = await db.from('campaigns').select('id, subject, scheduled_at').eq('status', 'scheduled').not('scheduled_at', 'is', null);
  if (schedError) report.errors.push(`“Send later” messages couldn’t be read: ${schedError.message}`);
  const { data: recaps, error: recapError } = await db.from('scheduled_messages').select('ref').eq('kind', 'recap');
  if (recapError) throw new Error(`The plan couldn’t be read: ${recapError.message}`);
  const recapDone = new Set((recaps ?? []).map((r) => String(r.ref)));

  const fresh = planDays({ today, programmes: programmesOk ? programmes : [], birthdays, scheduledCampaigns: (sched ?? []) as { id: string; subject: string; scheduled_at: string }[], recapDone, scholarships });
  report.planned = fresh.length;
  let added = 0;
  if (!dry) {
    for (let i = 0; i < fresh.length; i += 500) {
      const { data, error } = await db.from('scheduled_messages').upsert(fresh.slice(i, i + 500).map(dbRow), { onConflict: 'kind,ref,offset_days,due_date', ignoreDuplicates: true }).select('id');
      if (error) throw new Error(`Couldn’t save the plan: ${error.message}`);
      added += (data ?? []).length;
    }
    if (programmesOk) await skipStale(db, today, fresh);
  }
  for (const r of fresh.filter((x) => x.status === 'dropped')) report.alerts.push(`No recap for “${r.title}”: ${r.error}`);
  return { programmes, programmesOk, fresh, added };
}

export type PlanReport = { day: Day; ready: boolean; planned: number; added: number; inPlan: number; alerts: string[]; errors: string[] };

/**
 * "Plan now": the planning step only. Never sends, never touches the day's allowance, and needs no lock
 * (saving the plan twice changes nothing). Logged in dispatcher_runs as kind 'plan'.
 */
export async function planOnly({ db: given, now = new Date(), programmes, startedBy }: { db?: SupabaseClient; now?: Date; programmes?: AutoProgramme[]; startedBy?: string } = {}): Promise<PlanReport> {
  const db = given ?? supabaseAdmin();
  const today = lagosDayOf(now);
  const report: PlanReport = { day: today, ready: false, planned: 0, added: 0, inPlan: 0, alerts: [], errors: [] };
  if (!db) { report.errors.push('Supabase isn’t connected.'); return report; }
  const settings = await loadSettings(db);
  report.ready = settings.ready;
  if (!settings.ready) { report.errors.push(`Automatic emails are off until migration 0012 is run (${settings.error}).`); return report; }
  const run = await startRun(db, 'plan', startedBy);
  try {
    const birthdays = await birthdayPeople(db);
    const step = await planStep(db, today, false, report, birthdays, settings.scholarships, programmes);
    report.added = step.added;
    const { count } = await db.from('scheduled_messages').select('id', { count: 'exact', head: true }).in('status', ['planned', 'ready']).gte('due_date', today).lte('due_date', addDays(today, HORIZON_DAYS));
    report.inPlan = count ?? 0;
  } catch (e) {
    report.errors.push(e instanceof Error ? e.message : String(e));
  }
  await finishRun(db, run, { planned: report.inPlan, sent: 0, dropped: 0, error: report.errors.join(' ') || null, details: { added: report.added, notes: report.alerts.length } });
  return report;
}

/** Contacts with a birthday (for planning only: no names or addresses). */
async function birthdayPeople(db: SupabaseClient): Promise<BirthdayPerson[]> {
  const { data: lists, error: listError } = await db.from('contact_lists').select('id').in('slug', ['household-executives', 'committee-of-presidents']);
  if (listError) throw new Error(`Birthday lists couldn’t be read: ${listError.message}`);
  const ids = ((lists ?? []) as { id: string }[]).map((l) => l.id);
  if (!ids.length) return [];
  const { data: members, error: memberError } = await db.from('contact_list_members').select('contact_id').in('list_id', ids).eq('is_current', true).is('deleted_at', null);
  if (memberError) throw new Error(`Birthday list members couldn’t be read: ${memberError.message}`);
  const eligible = new Set(((members ?? []) as { contact_id: string }[]).map((m) => m.contact_id));
  const out: BirthdayPerson[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('contacts').select('id, birthday_day, birthday_month, date_of_birth').is('deleted_at', null).or('date_of_birth.not.is.null,birthday_day.not.is.null').order('id').range(from, from + 999);
    if (error) throw new Error(`Birthdays couldn’t be read: ${error.message}`);
    const rows = (data ?? []) as { id: string; birthday_day: number | null; birthday_month: number | null; date_of_birth: string | null }[];
    for (const c of rows) {
      const day = c.date_of_birth ? Number(c.date_of_birth.slice(8, 10)) : c.birthday_day;
      const month = c.date_of_birth ? Number(c.date_of_birth.slice(5, 7)) : c.birthday_month;
      if (eligible.has(c.id) && day && month) out.push({ id: c.id, day, month });
    }
    if (rows.length < 1000) {
      const { data: leaders } = await db.from('leader_birthday_details').select('leader_id,date_of_birth').not('date_of_birth', 'is', null).not('email', 'is', null);
      for (const leader of (leaders ?? []) as { leader_id: string; date_of_birth: string | null }[]) if (leader.date_of_birth) out.push({ id: `leader:${leader.leader_id}`, day: Number(leader.date_of_birth.slice(8, 10)), month: Number(leader.date_of_birth.slice(5, 7)) });
      return out;
    }
  }
}

async function dispatchDay(db: SupabaseClient, settings: Settings & { scholarships: boolean }, today: Day, clock: Date, dry: boolean, report: DispatchReport, given?: AutoProgramme[], previewTo?: string[]) {
  // ───── What exists, and 1. Plan ─────
  const { people, contacts, members, listNames } = await loadPeople(db);
  const { data: templateRows } = await db.from('email_templates').select('key,subject,body,active').in('key', ['holiday_christmas', 'holiday_boxingday', 'holiday_newyear', 'birthday_greeting']);
  const emailTemplates = new Map(((templateRows ?? []) as { key: string; subject: string; body: unknown; active: boolean }[]).map((t) => [t.key, t]));
  const { data: leaderBirthdayRows } = await db.from('leader_birthday_details').select('leader_id,full_name,email,date_of_birth');
  for (const leader of (leaderBirthdayRows ?? []) as { leader_id: string; full_name: string; email: string | null; date_of_birth: string | null }[]) {
    if (!leader.email) continue;
    const leaderId = `leader:${leader.leader_id}`;
    const month = leader.date_of_birth ? Number(leader.date_of_birth.slice(5, 7)) : null;
    const day = leader.date_of_birth ? Number(leader.date_of_birth.slice(8, 10)) : null;
    if (month && day) contacts.push({ id: leaderId, full_name: leader.full_name, email: leader.email, title: 'Adviser or patron', greeting_name: null, phone: null, fellowship: null, birthday_day: day, birthday_month: month, unsubscribed_at: null, birthday_email: true });
    const email = leader.email.toLowerCase();
    const was = people.get(email);
    people.set(email, { email, name: leader.full_name, greet: { first_name: leader.full_name.split(/\s+/)[0], full_name: leader.full_name }, subscriberId: was?.subscriberId ?? null, token: was?.token ?? null, newsletter: was?.newsletter ?? false, contactId: month && day ? leaderId : was?.contactId ?? null, lists: was?.lists ?? [], fellowship: null, reminderPref: was?.reminderPref ?? 'all', greetings: was?.greetings ?? false, birthdayEmail: month && day ? true : was?.birthdayEmail ?? false, scholarships: was?.scholarships ?? false });
  }
  const executiveEmailsForHoliday = new Set((await executiveAccounts()).valid.map((email) => email.toLowerCase()));
  for (const email of executiveEmailsForHoliday) {
    const normalized = email.toLowerCase();
    if (people.has(normalized)) continue;
    people.set(normalized, { email: normalized, name: null, greet: { first_name: null, full_name: null }, subscriberId: null, token: null, newsletter: false, contactId: null, lists: [], fellowship: null, reminderPref: 'all', greetings: false, birthdayEmail: false, scholarships: false });
  }
  const birthdayIds = new Set(members.filter((m) => m.is_current && (m.slug === 'household-executives' || m.slug === 'committee-of-presidents')).map((m) => m.contact_id));
  const birthdays = contacts.filter((c) => (birthdayIds.has(c.id) || c.id.startsWith('leader:')) && (c.date_of_birth || (c.birthday_day && c.birthday_month))).map((c) => ({
    id: c.id,
    day: c.date_of_birth ? Number(c.date_of_birth.slice(8, 10)) : c.birthday_day!,
    month: c.date_of_birth ? Number(c.date_of_birth.slice(5, 7)) : c.birthday_month!,
  }));
  const { programmes, programmesOk, fresh } = await planStep(db, today, dry, report, birthdays, settings.scholarships, given);
  const byId = new Map(programmes.map((p) => [p.id, p]));

  // ───── 2. What's due ─────
  const due = await dueRows(db, today, dry ? fresh : null);
  const tallies = new Map<number, Tally>();
  const tally = (id: number) => tallies.get(id) ?? tallies.set(id, { audience: 0, sent: 0, dropped: 0, failed: 0, carried: 0 }).get(id)!;
  const done = new Set<number>();
  const finish = async (m: Row, status: string, note?: string, extra: Record<string, unknown> = {}) => {
    done.add(m.id);
    const t = tally(m.id);
    report.outcomes.push({ id: m.id > 0 ? m.id : null, kind: m.kind, title: m.title ?? KIND_LABEL[m.kind], status, audience: t.audience, sent: t.sent, dropped: t.dropped, note });
    if (!dry && m.id > 0) {
      await db.from('scheduled_messages').update({
        status, error: note ?? null, audience_size: t.audience, sent_count: t.sent, dropped_count: t.dropped,
        test: settings.test_mode, updated_at: new Date().toISOString(), ...(status === 'sent' ? { sent_at: new Date().toISOString() } : {}), ...extra,
      }).eq('id', m.id);
    }
  };

  const live: Row[] = [];
  for (const m of due) {
    if (m.kind === 'custom') continue; // "Send later" messages go with the newsletter queue below.
    const late = daysBetween(m.due_date, today);
    if (!stillSendable(m.kind, late)) {
      const why = CARRIES_OVER(m.kind) ? 'it couldn’t go out within 3 days of' : 'the daily job didn’t run on';
      await finish(m, 'dropped', `Not sent: ${why} ${longDay(m.due_date)}, and this was tied to that day.`);
      report.alerts.push(`Dropped: ${KIND_LABEL[m.kind]} “${m.title}” for ${longDay(m.due_date)} (${why} that day).`);
      continue;
    }
    if (settings.paused_all) { await finish(m, 'skipped', 'All automatic emails were paused.'); continue; }
    const sw = KIND_SWITCH[m.kind];
    if (sw && !settings[sw]) { await finish(m, 'skipped', 'This kind of email is switched off in Automations.'); continue; }
    if (PROGRAMME_KINDS.includes(m.kind) && !programmesOk) { await finish(m, 'failed', 'Programmes couldn’t be read from Sanity that morning.'); continue; }
    const p = byId.get(m.ref);
    if (m.kind === 'reminder' && (!p || reminderOffsetOn(p, m.due_date) !== m.offset_days)) { await finish(m, 'skipped', 'The programme was moved, removed or had its reminders switched off.'); continue; }
    if (m.kind === 'recap' && (!p || !hasRecapContent(p))) { await finish(m, 'skipped', 'The recording and sermons were removed from the programme.'); continue; }
    live.push(m);
  }

  // Who already has which message (a second run today, or yesterday's part of a greeting).
  const had = await deliveredSets(db, live.map((m) => m.id).filter((id) => id > 0));
  const notYet = (m: Row, list: Person[]) => list.filter((x) => !had.get(m.id)?.has(x.email));

  // ───── 3. Envelopes ─────
  const envelopes: Envelope[] = [];
  const everyone = [...people.values()];
  const holidaySlugs = new Set(['committee-of-presidents', 'committee-of-general-secretaries', 'household-executives', 'jccf-unit-assistants']);
  const holidayAudience = everyone.filter((p) => p.newsletter || p.lists.some((slug) => holidaySlugs.has(slug)) || executiveEmailsForHoliday.has(p.email));
  const describeLists = (slugs: string[]) => slugs.map((s) => listNames.get(s) ?? s).join(', ');

  // Combined daily email.
  const items: { message: Row; people: Person[] }[] = [];
  const describe = new Map<number, string>();
  for (const m of live.filter((x) => COMBINED_KINDS.includes(x.kind))) {
    let audience: Person[];
    if (m.kind === 'reminder' || m.kind === 'recap') {
      const p = byId.get(m.ref)!;
      audience = reminderAudience(everyone, p, m.kind === 'recap' ? 'recap' : m.offset_days);
      describe.set(m.id, `subscribers and ${describeLists(programmeLists(p))}`);
    } else {
      audience = m.ref.startsWith('boxing-day-') ? everyone.filter((p) => p.newsletter) : holidayAudience;
      describe.set(m.id, m.ref.startsWith('boxing-day-') ? 'active newsletter subscribers' : 'subscribers, executives, and holiday contact lists');
    }
    tally(m.id).audience = audience.length;
    items.push({ message: m, people: notYet(m, audience) });
  }
  for (const g of combineDaily(items)) {
    const msgs = g.messages as Row[];
    const sections = msgs.map((m) => sectionFor(m, byId, programmes, settings, today, emailTemplates)).filter(Boolean) as Section[];
    const subject = subjectFor(msgs[0], byId, today, emailTemplates);
    const dynamicGreetingTemplate = msgs[0].kind === 'new_year' ? emailTemplates.get('holiday_newyear') : msgs[0].ref.startsWith('boxing-day-') ? emailTemplates.get('holiday_boxingday') : msgs[0].ref.startsWith('christmas-') ? emailTemplates.get('holiday_christmas') : null;
    const others = msgs.slice(1).map((m) => m.title ?? KIND_LABEL[m.kind]);
    const preheader = others.length ? `Also in this email: ${others.join(', ')}.` : sections[0]?.kind === 'reminder' ? sections[0].line : '';
    envelopes.push({
      label: msgs.map((m) => KIND_LABEL[m.kind]).join(' + '), messages: msgs, people: g.people, priority: priorityOfGroup(g), carries: groupCarriesOver(g),
      sendAt: earliest(msgs), audienceText: [...new Set(msgs.map((m) => describe.get(m.id)!))].join('; '), subject,
      ...(dynamicGreetingTemplate?.active ? { subjectFor: (p: Person) => fillEmailTemplate(dynamicGreetingTemplate.subject, { first_name: tidyFirstName(p.greet.first_name) ?? EMAIL_FRIEND, year: Number(msgs[0].ref) }) } : {}),
      render: (testNote) => renderDaily({ sections, preheader, testNote }),
    });
  }

  // Birthdays: one email each.
  const year = Number(today.slice(0, 4));
  for (const m of live.filter((x) => x.kind === 'birthday')) {
    const c = contacts.find((x) => x.id === m.ref);
    const [y, mo, d] = m.due_date.split('-').map(Number);
    if (!c || !isBirthdayOn(c.birthday_day, c.birthday_month, { year: y, month: mo, day: d })) { await finish(m, 'skipped', 'The birthday was changed or the person was removed.'); continue; }
    const person = c.email ? people.get(c.email.toLowerCase()) : undefined;
    if (!c.email) { await finish(m, 'skipped', 'No email address (they’re in the executives’ birthday list instead).'); continue; }
    if (!person || person.contactId !== c.id) { await finish(m, 'skipped', 'They unsubscribed from JCCF emails.'); continue; }
    if (!person.birthdayEmail) { await finish(m, 'skipped', 'They turned birthday emails off.'); continue; }
    tally(m.id).audience = 1;
    const msg = birthdayMessage(c.id, year);
    const birthdayTemplate = emailTemplates.get('birthday_greeting');
    const birthdayBody = birthdayTemplate ? emailTemplateText(birthdayTemplate.body) : '';
    const firstName = tidyFirstName(person.greet.first_name) ?? EMAIL_FRIEND;
    const birthdayLine = birthdayTemplate?.active && birthdayBody ? fillEmailTemplate(birthdayBody, { first_name: firstName }) : msg.line;
    envelopes.push({
      label: KIND_LABEL.birthday, messages: [m], people: notYet(m, [person]), priority: m.priority, carries: false, sendAt: m.send_at,
      audienceText: 'the person whose birthday it is', subject: m.subject_override ?? (birthdayTemplate?.active ? fillEmailTemplate(birthdayTemplate.subject, { first_name: firstName }) : 'Happy birthday from JCCF FUTA'),
      subjectFor: (p) => m.subject_override ?? (birthdayTemplate?.active ? fillEmailTemplate(birthdayTemplate.subject, { first_name: tidyFirstName(p.greet.first_name) ?? EMAIL_FRIEND }) : hasGreetingName(p.greet) ? `Happy birthday, ${greetingName(p.greet)}` : 'Happy birthday from JCCF FUTA'),
      render: (testNote) => renderBirthday({ line: m.body_override ?? birthdayLine, verse: msg.verse, testNote }),
    });
  }

  // Saturday GS email: one per fellowship (its name is in the subject and the opening).
  for (const m of live.filter((x) => x.kind === 'gs_weekly')) {
    const gs = gsAudience(everyone);
    tally(m.id).audience = gs.length;
    const upcoming = programmes.filter((p) => startDay(p) >= today && startDay(p) <= addDays(today, GS_WINDOW_DAYS));
    const announcements = await gsAnnouncements(db, today);
    const week = Math.floor(daysBetween('2026-01-03', today) / 7);
    const byFellowship = new Map<string, Person[]>();
    for (const p of notYet(m, gs)) byFellowship.set(p.fellowship?.trim() || 'your fellowship', [...(byFellowship.get(p.fellowship?.trim() || 'your fellowship') ?? []), p]);
    for (const [f, list] of byFellowship) {
      envelopes.push({
        label: KIND_LABEL.gs_weekly, messages: [m], people: list, priority: m.priority, carries: false, sendAt: m.send_at,
        audienceText: 'current members of the Committee of General Secretaries', subject: m.subject_override ?? gsSubject(f),
        render: (testNote) => renderGsWeekly({ opening: gsOpening(f, week), programmes: upcoming, announcements, note: m.body_override ?? settings.gs_weekly_note, closing: GS_CLOSING, testNote }),
      });
    }
    if (!gs.length) await finish(m, 'skipped', 'Nobody on the Committee of General Secretaries list has an email address.');
  }

  // Monday scholarships email: the same email for everyone who asked for it; none when there's nothing new
  // and nothing closing. When the day's limit is reached, the rest get it the next day (up to 3 days).
  for (const m of live.filter((x) => x.kind === 'scholarship_digest')) {
    let content: DigestContent;
    try { content = await loadDigest(db, today); } catch (e) { await finish(m, 'failed', e instanceof Error ? e.message : String(e)); continue; }
    if (digestIsEmpty(content)) { await finish(m, 'skipped', 'Nothing new and nothing closing this week, so no email went.'); continue; }
    const audience = scholarshipAudience(everyone);
    tally(m.id).audience = audience.length;
    if (!audience.length) { await finish(m, 'skipped', 'Nobody has asked for the scholarships email yet.'); continue; }
    envelopes.push({
      label: KIND_LABEL.scholarship_digest, messages: [m], people: notYet(m, audience), priority: m.priority, carries: true, sendAt: m.send_at,
      audienceText: 'everyone who asked for new scholarships every Monday', subject: m.subject_override ?? digestSubject(content),
      render: (testNote) => renderScholarshipDigest({ content, intro: m.body_override, testNote }),
    });
  }

  // ───── 4. Allowance and sending ─────
  const execs = (await executiveAccounts()).valid;
  const allowance = await sendingAllowance(db);
  report.allowance = allowance;
  const copiesTo = previewTo ?? execs;
  const testing = settings.test_mode || !!previewTo;
  const counts = envelopes.map((e) => ({ priority: e.priority, count: testing ? (e.people.length ? copiesTo.length : 0) : e.people.length }));
  // A dry run of another day assumes nothing has been sent that day yet.
  const left = dry && today !== lagosDayOf() ? allowance.cap : allowance.left;
  if (testing) counts.forEach((c, i) => { if (i >= TEST_COPIES_MAX) c.count = 0; });
  const granted = allocate(counts, left, BACKUP_RESERVE);
  const order = envelopes.map((_, i) => i).sort((a, b) => envelopes[a].priority - envelopes[b].priority || a - b);

  for (const i of order) {
    const env = envelopes[i];
    const take = testing ? (counts[i].count && granted[i] >= counts[i].count ? env.people.length : 0) : granted[i];
    report.envelopes.push({ label: env.label, subject: env.subject, people: env.people.length, granted: take, priority: env.priority, sendAt: env.sendAt });
    if (!env.people.length) continue;
    const going = env.people.slice(0, take);
    const left = env.people.slice(take);
    let sentPeople: Person[] = [];
    let error: string | undefined;
    if (!dry && going.length) {
      if (settings.test_mode) {
        const res = await sendTestCopy(db, env, execs, allowance);
        sentPeople = res.ok ? going : [];
        error = res.error;
      } else {
        const res = await sendEnvelope(db, env, going, allowance, clock);
        sentPeople = res.sent;
        error = res.error;
      }
    } else if (previewTo && going.length) {
      const res = await sendTestCopy(db, env, previewTo, allowance);
      if (!res.ok) report.errors.push(`The test copy of “${env.subject}” didn’t go: ${res.error}`);
    } else if (dry) sentPeople = going;
    if (settings.test_mode) {
      if (error) for (const m of env.messages) { tally(m.id).failed += 1; tally(m.id).error = error; }
      if (error) report.alerts.push(`The test copy of “${env.subject}” didn’t go: ${error}`);
      continue;
    }
    for (const m of env.messages) {
      const t = tally(m.id);
      t.sent += sentPeople.length;
      const missed = env.people.length - sentPeople.length;
      if (CARRIES_OVER(m.kind)) t.carried += missed; else t.dropped += missed;
      if (error && going.length > sentPeople.length) { t.failed += going.length - sentPeople.length; t.error = error; }
    }
    if (left.length && !settings.test_mode) report.alerts.push(`${env.carries ? 'Waiting for tomorrow' : 'Not sent'} (daily limit reached): ${env.label} to ${plural(left.length, 'person', 'people')}.`);
    if (error) report.alerts.push(`Brevo refused part of “${env.subject}”: ${error}`);
  }

  // ───── 5. Record ─────
  for (const m of live) {
    if (done.has(m.id)) continue;
    if (m.kind === 'birthday_admin_digest') continue;
    const t = tally(m.id);
    if (settings.test_mode) {
      await finish(m, t.audience ? 'sent' : 'skipped', t.audience ? `Test mode: only the executives got a copy. It would have gone to ${plural(t.audience, 'person', 'people')}.` : 'Nobody to send it to.');
    } else if (!t.audience) {
      await finish(m, 'skipped', 'Nobody to send it to: no one on the chosen lists has an email address, or they all opted out.');
    } else if (t.carried && !t.failed) {
      done.add(m.id);
      report.outcomes.push({ id: m.id > 0 ? m.id : null, kind: m.kind, title: m.title ?? KIND_LABEL[m.kind], status: 'planned', audience: t.audience, sent: t.sent, dropped: 0, note: `${t.carried} waiting for tomorrow (daily limit).` });
      if (!dry) await db.from('scheduled_messages').update({ audience_size: t.audience, sent_count: (await sentSoFar(db, m.id)), error: `${t.carried} waiting for tomorrow: today’s limit was reached.`, updated_at: new Date().toISOString() }).eq('id', m.id);
    } else if (t.failed && !t.sent) {
      await finish(m, CARRIES_OVER(m.kind) ? 'planned' : 'failed', `Brevo didn’t accept it: ${t.error}`);
    } else if (t.dropped && !t.sent) {
      await finish(m, 'dropped', `Not sent: today’s limit of emails was reached before it.`);
      report.alerts.push(`Dropped: ${KIND_LABEL[m.kind]} “${m.title}” (daily limit reached; ${plural(t.dropped, 'person', 'people')}).`);
    } else {
      const refused = Math.min(t.failed, t.dropped);
      const limited = t.dropped - refused;
      const notes = [
        refused ? `${plural(refused, 'person', 'people')} didn’t get it: Brevo refused part of the send (${t.error}).` : '',
        limited ? `${plural(limited, 'person', 'people')} didn’t get it: today’s limit was reached.` : '',
      ].filter(Boolean);
      await finish(m, 'sent', notes.length ? notes.join(' ') : undefined);
    }
  }

  // Birthday digest for the executives (Resend first; it doesn't use the newsletter allowance unless it falls back).
  for (const m of live.filter((x) => x.kind === 'birthday_admin_digest')) {
    const todayList = digestPeople(contacts, members, today);
    const tomorrowList = digestPeople(contacts, members, addDays(today, 1));
    tally(m.id).audience = execs.length;
    if (!todayList.length && !tomorrowList.length) { await finish(m, 'skipped', 'No birthdays today or tomorrow.'); continue; }
    if (dry) { await finish(m, 'sent', `Would go to ${plural(execs.length, 'executive')}.`); continue; }
    const { html } = await renderDigest({ day: today, today: todayList, tomorrow: tomorrowList });
    const text = [`Birthdays, ${longDay(today)}`, '', ...(todayList.length ? todayList.map(digestLine) : ['No birthdays today.']), ...(tomorrowList.length ? ['', 'Tomorrow', ...tomorrowList.map(digestLine)] : []), '', `All birthdays: ${SITE.url}/backoffice/birthdays`].join('\n');
    const res = await sendNotification({ kind: 'birthday_admin_digest', to: execs, subject: `Birthdays today: ${todayList.length ? todayList.map((p) => p.name).slice(0, 3).join(', ') + (todayList.length > 3 ? ` and ${todayList.length - 3} more` : '') : 'none (tomorrow’s inside)'}`, text, html });
    tally(m.id).sent = res.ok ? execs.length : 0;
    await finish(m, res.ok ? 'sent' : 'failed', res.ok ? `Sent by ${res.provider === 'brevo' ? 'Brevo (backup)' : 'Resend'}.` : res.error);
  }

  // The new-month (or new-year) email, three days ahead: ask the executives to check it.
  for (const r of fresh.filter((x) => (x.kind === 'new_month' || x.kind === 'new_year') && x.due_date === addDays(today, DRAFT_ALERT_DAYS))) {
    const kind = `draft:${r.kind}:${r.ref}`;
    if (dry) { report.alerts.push(`(Would remind the executives to check the ${KIND_LABEL[r.kind]} for ${longDay(r.due_date)}.)`); continue; }
    const { count } = await db.from('notification_log').select('id', { count: 'exact', head: true }).eq('kind', kind).eq('status', 'sent');
    if (count) continue;
    await sendNotification({ kind, to: execs, subject: `Check the ${KIND_LABEL[r.kind].toLowerCase()} for ${longDay(r.due_date)}`, text: `The ${KIND_LABEL[r.kind].toLowerCase()} goes out on ${longDay(r.due_date)} at 7 AM.\n\nPreview it, or change the message, at ${SITE.url}/backoffice/automations\n${settings.test_mode ? '\nTest mode is on, so only the executives will get it.\n' : ''}` });
  }

  // ───── 6. Newsletters and "Send later" ─────
  if (!dry && process.env.BREVO_API_KEY) {
    report.newsletter = await processNewsletterQueue({ maxBatches: 8, reserve: BACKUP_RESERVE });
    for (const m of due.filter((x) => x.kind === 'custom')) {
      const { data: c } = await db.from('campaigns').select('status').eq('id', m.ref).maybeSingle();
      const st = (c as { status?: string } | null)?.status;
      if (st === 'sending' || st === 'sent') await finish(m, 'sent', 'Started with the newsletter queue.');
      else if (st && st !== 'scheduled') await finish(m, 'skipped', 'It was taken off the schedule.');
    }
  }

  // ───── Tell the executives about anything dropped or failed ─────
  if (!dry && report.alerts.length) {
    await sendNotification({ kind: 'automation_alert', to: execs, subject: `Automatic emails: ${plural(report.alerts.length, 'thing')} to know (${longDay(today)})`, text: `${report.alerts.map((a) => `• ${a}`).join('\n')}\n\nDetails: ${SITE.url}/backoffice/automations\n` });
  }
}

/** The database row for a planned message. */
// Every row has every column: in a bulk insert PostgREST sets a column some rows lack to NULL (not its default).
const dbRow = (r: Planned) => ({ kind: r.kind, ref: r.ref, offset_days: r.offset_days, due_date: r.due_date, send_at: r.send_at, priority: r.priority, title: r.title.slice(0, 200), status: r.status ?? 'planned', error: r.error ?? null });

/** Future rows no longer in the plan (a programme moved, a birthday changed): skipped with the reason. */
async function skipStale(db: SupabaseClient, today: Day, fresh: Planned[]) {
  const keep = new Set(fresh.map((r) => `${r.kind}|${r.ref}|${r.offset_days}|${r.due_date}`));
  const { data } = await db.from('scheduled_messages').select('id, kind, ref, offset_days, due_date').eq('status', 'planned').gt('due_date', today).in('kind', ['reminder', 'birthday', 'birthday_admin_digest', 'custom']);
  const gone = ((data ?? []) as { id: number; kind: string; ref: string; offset_days: number; due_date: string | Date }[])
    .filter((r) => !keep.has(`${r.kind}|${r.ref}|${r.offset_days}|${dayStr(r.due_date)}`)).map((r) => r.id);
  if (gone.length) await db.from('scheduled_messages').update({ status: 'skipped', error: 'No longer applies: the programme, birthday or schedule changed.', updated_at: new Date().toISOString() }).in('id', gone);
}

const dayStr = (v: string | Date) => (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10);
const earliest = (ms: { send_at: string }[]) => ms.map((m) => m.send_at).sort()[0];

/** Due rows: planned and due today or earlier. A dry run of another day uses that day's fresh plan as well. */
async function dueRows(db: SupabaseClient, today: Day, fresh: Planned[] | null): Promise<Row[]> {
  const { data, error } = await db.from('scheduled_messages').select('id, kind, ref, offset_days, due_date, send_at, priority, title, subject_override, body_override, status')
    .in('status', ['planned', 'ready']).lte('due_date', today).order('priority').order('id');
  if (error) throw new Error(error.message);
  const rows = ((data ?? []) as (Row & { due_date: string | Date; send_at: string | Date })[]).map((r) => ({ ...r, due_date: dayStr(r.due_date), send_at: new Date(r.send_at).toISOString() }));
  if (!fresh) return rows;
  const have = new Set(rows.map((r) => `${r.kind}|${r.ref}|${r.offset_days}|${r.due_date}`));
  let temp = -1;
  for (const r of fresh) {
    if (r.due_date !== today || r.status || have.has(`${r.kind}|${r.ref}|${r.offset_days}|${r.due_date}`)) continue;
    rows.push({ id: temp--, kind: r.kind, ref: r.ref, offset_days: r.offset_days, due_date: r.due_date, send_at: r.send_at, priority: r.priority, title: r.title, subject_override: null, body_override: null, status: 'planned' });
  }
  return rows;
}

async function deliveredSets(db: SupabaseClient, ids: number[]) {
  const out = new Map<number, Set<string>>();
  for (let i = 0; i < ids.length; i += 50) {
    for (let from = 0; ; from += 1000) {
      const { data } = await db.from('scheduled_deliveries').select('message_id, email').in('message_id', ids.slice(i, i + 50)).order('message_id').range(from, from + 999);
      for (const r of (data ?? []) as { message_id: number; email: string }[]) {
        const s = out.get(r.message_id) ?? new Set<string>();
        s.add(String(r.email).toLowerCase());
        out.set(r.message_id, s);
      }
      if (!data || data.length < 1000) break;
    }
  }
  return out;
}

async function sentSoFar(db: SupabaseClient, id: number) {
  const { count } = await db.from('scheduled_deliveries').select('message_id', { count: 'exact', head: true }).eq('message_id', id);
  return count ?? 0;
}

export function sectionFor(m: Row, byId: Map<string, AutoProgramme>, programmes: AutoProgramme[], settings: Settings, today: Day, emailTemplates?: Map<string, { subject: string; body: unknown; active: boolean }>): Section | null {
  const p = byId.get(m.ref);
  switch (m.kind) {
    case 'reminder': {
      if (!p) return null;
      const c = reminderCopy(m.offset_days, p.title, startDay(p));
      return { kind: 'reminder', p, offset: m.offset_days, countdown: c.countdown, unit: c.unit, line: m.body_override ?? c.line };
    }
    case 'recap': return p ? { kind: 'recap', p, line: m.body_override ?? recapCopy(p.title).line } : null;
    case 'new_month': {
      const month = monthName(m.due_date);
      return { kind: 'greeting', title: `Happy new month`, line: m.body_override ?? (settings.new_month_message.trim() || NEW_MONTH_DEFAULT(month)), programmes: monthProgrammes(programmes, m.due_date, today) };
    }
    case 'new_year': {
      const c = NEW_YEAR_COPY(Number(m.ref));
      const t = emailTemplates?.get('holiday_newyear');
      const templateBody = t ? emailTemplateText(t.body) : '';
      const templateLine = t?.active && templateBody ? fillEmailTemplate(templateBody, { first_name: '{{first_name}}', year: Number(m.ref) - 1 }) : null;
      return { kind: 'greeting', title: `Happy new year`, line: m.body_override ?? templateLine ?? c.line, verse: c.verse, programmes: monthProgrammes(programmes, m.due_date, today) };
    }
    case 'holiday': {
      const c = HOLIDAY_COPY[m.ref.replace(/-\d{4}$/, '')];
      const templateKey = m.ref.startsWith('boxing-day-') ? 'holiday_boxingday' : m.ref.startsWith('christmas-') ? 'holiday_christmas' : '';
      const t = templateKey ? emailTemplates?.get(templateKey) : null;
      const templateBody = t ? emailTemplateText(t.body) : '';
      const templateLine = t?.active && templateBody ? fillEmailTemplate(templateBody, { first_name: '{{first_name}}' }) : null;
      return c ? { kind: 'greeting', title: m.title ?? 'Greetings', line: m.body_override ?? templateLine ?? c.line, verse: c.verse, programmes: [] } : null;
    }
    default: return null;
  }
}

export function subjectFor(m: Row, byId: Map<string, AutoProgramme>, today: Day, emailTemplates?: Map<string, { subject: string; body: unknown; active: boolean }>): string {
  if (m.subject_override) return m.subject_override;
  const p = byId.get(m.ref);
  switch (m.kind) {
    case 'reminder': return p ? reminderCopy(m.offset_days, p.title, startDay(p)).subject : 'Programme reminder';
    case 'recap': return p ? recapCopy(p.title).subject : 'Programme recap';
    case 'new_month': return `Happy new month: ${monthName(m.due_date)} at JCCF FUTA`;
    case 'new_year': { const t = emailTemplates?.get('holiday_newyear'); return t?.active ? fillEmailTemplate(t.subject, { first_name: EMAIL_FRIEND, year: Number(m.ref) }) : NEW_YEAR_COPY(Number(m.ref)).subject; }
    case 'holiday': { const key = m.ref.startsWith('boxing-day-') ? 'holiday_boxingday' : m.ref.startsWith('christmas-') ? 'holiday_christmas' : ''; const t = key ? emailTemplates?.get(key) : null; return t?.active ? t.subject : HOLIDAY_COPY[m.ref.replace(/-\d{4}$/, '')]?.subject ?? (m.title ?? 'Greetings from JCCF FUTA'); }
    default: return m.title ?? `JCCF FUTA, ${longDay(today)}`;
  }
}

/** Programmes from `from` to the end of that month. */
function monthProgrammes(programmes: AutoProgramme[], from: Day, today: Day) {
  const month = from.slice(0, 7);
  return programmes.filter((p) => startDay(p) >= (from > today ? from : today) && startDay(p).slice(0, 7) === month);
}

export async function gsAnnouncements(db: SupabaseClient, today: Day): Promise<GsAnnouncement[]> {
  const { data } = await withoutDeleted((alive) => {
    const q = db.from('announcements').select('title, body, starts_on').eq('include_in_gs_email', true).gte('ends_on', today).lte('starts_on', addDays(today, 7));
    return (alive ? q.is('deleted_at', null) : q).order('starts_on');
  });
  return ((data ?? []) as GsAnnouncement[]).map((a) => ({ title: a.title, body: a.body ?? '' }));
}

/** Today's (or tomorrow's) birthdays for the executives: everyone, with or without an email. */
export function digestPeople(contacts: ContactRow[], members: Membership[], day: Day): DigestPerson[] {
  const [year, month, d] = day.split('-').map(Number);
  const eligible = new Set(members.filter((m) => m.is_current && (m.slug === 'household-executives' || m.slug === 'committee-of-presidents')).map((m) => m.contact_id));
  return contacts.filter((c) => eligible.has(c.id) && isBirthdayOn(c.birthday_day, c.birthday_month, { year, month, day: d })).map((c) => ({
    name: c.full_name,
    lists: members.filter((x) => x.contact_id === c.id && x.is_current).map((x) => (x.position ? `${x.position}, ${x.listName}` : x.listName)).join('; '),
    fellowship: c.fellowship ?? '',
    phone: c.phone ?? '',
    email: !!c.email,
  }));
}
const digestLine = (p: DigestPerson) => `• ${p.name}${p.email ? '' : ' (no email)'}${[p.lists, p.fellowship, p.phone].filter(Boolean).length ? ` · ${[p.lists, p.fellowship, p.phone].filter(Boolean).join(' · ')}` : ''}`;

/** Give each person a subscriber row (on_newsletter = false) so they have an unsubscribe link. */
async function ensureTokens(db: SupabaseClient, list: Person[]) {
  const missing = list.filter((p) => !p.token);
  for (let i = 0; i < missing.length; i += 500) {
    const chunk = missing.slice(i, i + 500);
    await db.from('newsletter_subscribers').upsert(chunk.map((p) => ({ email: p.email, name: p.name, source: 'letter', on_newsletter: false, consent_note: 'On a JCCF contact list (automatic emails).' })), { onConflict: 'email', ignoreDuplicates: true });
    const rows = await subscribersByEmail<{ id: number; email: string; unsubscribe_token: string; status: string }>(db, chunk.map((p) => p.email), 'id, email, unsubscribe_token, status');
    for (const r of rows) {
      const p = chunk.find((x) => x.email === String(r.email).toLowerCase());
      if (p && r.status === 'active') { p.subscriberId = r.id; p.token = r.unsubscribe_token; }
    }
  }
  return list.filter((p) => p.token);
}

const mergeValuesFor = (p: Person, manageUrl: string) => {
  const firstName = tidyFirstName(p.greet.first_name) ?? EMAIL_FRIEND;
  return {
    greeting: `Dear ${firstName},`,
    manage_url: manageUrl,
    unsubscribe_url: `${manageUrl}#everything`,
    first_name: firstName,
    full_name: p.name ?? '',
    fellowship_name: p.fellowship?.trim() || 'your fellowship',
  };
};

const versionFor = (env: Envelope, p: Person, token: string): Version => ({
  email: p.email,
  name: p.name,
  recipientId: p.contactId ?? (p.subscriberId ? String(p.subscriberId) : undefined),
  params: mergeValuesFor(p, MANAGE(token)),
  ...(env.subjectFor ? { subject: env.subjectFor(p) } : {}),
});

/** Send one envelope to real people: claim them, take from the allowance, send, record. */
async function sendEnvelope(db: SupabaseClient, env: Envelope, going: Person[], allowance: Allowance, clock: Date): Promise<{ sent: Person[]; error?: string }> {
  const holidayMessages = env.messages.filter((m) => m.kind === 'holiday');
  const ready = await ensureTokens(db, going);
  const writeHolidayLog = async (list: Person[], status: 'sent' | 'failed' | 'skipped') => {
    for (const holiday of holidayMessages) if (list.length) await db.from('holiday_sends').upsert(list.map((p) => ({
      send_key: holiday.ref, recipient_hash: createHash('sha256').update(p.email.toLowerCase()).digest('hex'), status,
      sent_at: status === 'sent' ? new Date().toISOString() : null,
    })), { onConflict: 'send_key,recipient_hash' });
  };
  const readyEmails = new Set(ready.map((p) => p.email.toLowerCase()));
  await writeHolidayLog(going.filter((p) => !readyEmails.has(p.email.toLowerCase())), 'skipped');
  if (!ready.length) return { sent: [] };
  const { html, text } = await env.render();
  const later = Date.parse(env.sendAt) > clock.getTime() + 120_000 ? env.sendAt : undefined;
  const { data: camp, error: cErr } = await db.from('campaigns').insert({
    template: 'automatic', subject: env.subject, preheader: '', status: 'sending', html_snapshot: html, text_snapshot: text,
    total_recipients: ready.length, scheduled_at: env.sendAt, sent_started_at: new Date().toISOString(), created_by: 'automatic',
    content: { kind: env.messages.map((m) => m.kind), messages: env.messages.map((m) => m.id) }, audience: {},
  }).select('id').single();
  if (cErr || !camp) return { sent: [], error: cErr?.message ?? 'Couldn’t record the email.' };
  const campaignId = (camp as { id: string }).id;
  const cap = env.priority <= 1 ? allowance.limit : Math.max(0, allowance.limit - BACKUP_RESERVE);
  const sent: Person[] = [];
  let error: string | undefined;

  for (let i = 0; i < ready.length; i += MAX_VERSIONS_PER_CALL) {
    // Claim first: a second run can't send these people the same message.
    const chunk = ready.slice(i, i + MAX_VERSIONS_PER_CALL);
    const claims = env.messages.flatMap((m) => chunk.map((p) => ({ message_id: m.id, email: p.email, campaign_id: campaignId })));
    const { data: claimed } = await db.from('scheduled_deliveries').upsert(claims, { onConflict: 'message_id,email', ignoreDuplicates: true }).select('email');
    const mine = new Set(((claimed ?? []) as { email: string }[]).map((r) => String(r.email).toLowerCase()));
    const batch = chunk.filter((p) => mine.has(p.email));
    if (!batch.length) continue;
    const { data: room } = await db.rpc('newsletter_use_budget', { p_cap: cap, p_n: batch.length });
    // Give the people in this batch back (by campaign, then re-claim those already sent: no addresses in a URL).
    const unclaim = async () => {
      await db.from('scheduled_deliveries').delete().eq('campaign_id', campaignId);
      if (sent.length) await db.from('scheduled_deliveries').upsert(env.messages.flatMap((m) => sent.map((p) => ({ message_id: m.id, email: p.email, campaign_id: campaignId }))), { onConflict: 'message_id,email', ignoreDuplicates: true });
    };
    if (room !== true) { await unclaim(); error = 'Today’s limit was reached.'; break; }
    const res = await brevoSend({
      subject: env.subject, html, text, versions: batch.map((p) => versionFor(env, p, p.token!)),
      tags: ['automatic', ...new Set(env.messages.map((m) => `auto:${m.kind}`))], scheduledAt: later,
      templateKey: env.messages.map((m) => `${m.kind}:${m.ref}`).join(','),
    });
    if (!res.ok) {
      await unclaim();
      await db.rpc('newsletter_release_budget', { p_n: batch.length });
      error = res.error;
      break;
    }
    const ids = res.messageIds.length === batch.length ? res.messageIds : batch.map(() => null);
    await db.from('campaign_recipients').insert(batch.map((p, k) => ({
      campaign_id: campaignId, email: p.email, name: p.name, subscriber_id: p.subscriberId, reason: p.newsletter ? 'subscribed' : 'imported',
      status: 'sent', brevo_message_id: ids[k], sent_at: later ?? new Date().toISOString(),
    })));
    sent.push(...batch);
  }
  await db.from('campaigns').update({ status: sent.length ? 'sent' : 'failed', total_recipients: sent.length, sent_finished_at: new Date().toISOString(), last_error: error ?? null }).eq('id', campaignId);
  if (holidayMessages.length) {
    const sentSet = new Set(sent.map((p) => p.email.toLowerCase()));
    const failed = error && !/limit was reached/i.test(error);
    await writeHolidayLog(ready.filter((p) => sentSet.has(p.email.toLowerCase())), 'sent');
    await writeHolidayLog(ready.filter((p) => !sentSet.has(p.email.toLowerCase())), failed ? 'failed' : 'skipped');
  }
  return { sent, error };
}

/** Test mode: one copy to each executive, marked [TEST], saying who it would have gone to. */
async function sendTestCopy(db: SupabaseClient, env: Envelope, execs: string[], allowance: Allowance): Promise<{ ok: boolean; error?: string }> {
  if (!execs.length) return { ok: false, error: 'No executives to send the test copy to.' };
  const n = env.people.length;
  const { html, text } = await env.render(`It would have gone to ${plural(n, 'person', 'people')} (${env.audienceText}). Only the executives got this copy.`);
  const { data: room } = await db.rpc('newsletter_use_budget', { p_cap: Math.max(0, allowance.limit - BACKUP_RESERVE), p_n: execs.length });
  if (room !== true) return { ok: false, error: 'Today’s limit was reached.' };
  const sample = env.people[0];
  const params = mergeValuesFor(sample, `${SITE.url}/unsubscribe?t=test`);
  const res = await brevoSend({
    subject: `[TEST] ${env.subjectFor ? env.subjectFor(sample) : env.subject}`, html, text, tags: ['automatic', 'test'],
    templateKey: env.messages.map((m) => `${m.kind}:${m.ref}`).join(','),
    versions: execs.map((email) => ({
      email,
      params,
    })),
  });
  if (!res.ok) { await db.rpc('newsletter_release_budget', { p_n: execs.length }); return { ok: false, error: res.error }; }
  return { ok: true };
}
