import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { sendingAllowance } from '@/lib/newsletter/allowance';
import { allocate, combineDaily, groupCarriesOver, priorityOfGroup, type DueMessage } from './compose';
import { BACKUP_RESERVE, CARRY_OVER_DAYS, COMBINED_KINDS, KIND_LABEL, KIND_SWITCH, type Kind } from './config';
import { addDays, lagosDayOf, type Day } from './dates';
import { birthdayRecipient, greetingAudience, gsAudience, loadPeople, reminderAudience, scholarshipAudience, type Person } from './people';
import { hasRecapContent, reminderOffsetOn } from './plan';
import { programmesFrom } from './programmes';
import { loadSettings } from './settings';
import type { AutoProgramme } from './types';

/**
 * "Sending room": the next 14 days of PLANNED emails against the daily limit, worked out with the same
 * rules as the dispatcher (who gets what, one combined email per person, priorities, the backup reserve,
 * greetings waiting up to 3 days). Counts the real volume, as if test mode were off. The executives'
 * birthday list goes by Resend and isn't counted. Read-only.
 */
export type Part = { label: string; people: number; priority: number; carries: boolean };
export type ForecastDay = {
  day: Day;
  /** Emails wanted that day (including greetings carried over from earlier days). */
  emails: number;
  /** Already sent today (today only). */
  used: number;
  /** Room that day: the limit, less what's already gone today. */
  room: number;
  parts: Part[];
  /** In plain words: what moves to the next day, and what is dropped. */
  moves: string[];
  drops: string[];
};
export type Forecast = { days: ForecastDay[]; limit: number; cap: number; brevoLeft: number | null; test: boolean; paused: boolean; notes: string[] };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const dayStr = (v: string | Date) => (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10);
const shortDay = (d: Day) => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));

type Row = DueMessage & { status: string };
type Waiting = { label: string; people: number; since: Day };

export async function forecast(db: SupabaseClient, { days = 14, now = new Date(), programmes: given }: { days?: number; now?: Date; programmes?: AutoProgramme[] } = {}): Promise<Forecast> {
  const today = lagosDayOf(now);
  const last = addDays(today, days - 1);
  const notes: string[] = [];
  const settings = await loadSettings(db);
  const allowance = await sendingAllowance(db);
  const out: Forecast = { days: [], limit: allowance.limit, cap: allowance.cap, brevoLeft: allowance.brevoLeft, test: settings.test_mode, paused: settings.paused_all, notes };

  const { data, error } = await db.from('scheduled_messages').select('id, kind, ref, offset_days, due_date, send_at, priority, title, subject_override, body_override, status')
    .in('status', ['planned', 'ready']).gte('due_date', today).lte('due_date', last).order('due_date').order('priority').order('id');
  if (error) notes.push(`The plan couldn’t be read: ${error.message}`);
  const rows = ((data ?? []) as (Row & { due_date: string | Date })[]).map((r) => ({ ...r, due_date: dayStr(r.due_date) }));

  let programmes: AutoProgramme[] = [];
  if (rows.some((r) => r.kind === 'reminder' || r.kind === 'recap')) {
    try { programmes = given ?? await programmesFrom(today); } catch (e) { notes.push(`Programmes couldn’t be read from Sanity, so reminders aren’t counted: ${e instanceof Error ? e.message : e}`); }
  }
  const byId = new Map(programmes.map((p) => [p.id, p]));
  const { people, contacts } = rows.length ? await loadPeople(db) : { people: new Map<string, Person>(), contacts: [] };
  const everyone = [...people.values()];
  const subscribers = everyone.filter((p) => p.newsletter).length;

  // "Send later" messages: their own recipient count if known, else everyone on the newsletter.
  const customIds = rows.filter((r) => r.kind === 'custom').map((r) => r.ref);
  const { data: camps } = customIds.length ? await db.from('campaigns').select('id, total_recipients').in('id', customIds) : { data: [] };
  const campSize = new Map(((camps ?? []) as { id: string; total_recipients: number | null }[]).map((c) => [c.id, c.total_recipients || subscribers]));

  let waiting: Waiting[] = [];
  for (let d = today; d <= last; d = addDays(d, 1)) {
    const used = d === today ? allowance.used : 0;
    const room = Math.max(0, allowance.limit - used);
    const due = settings.paused_all ? [] : rows.filter((r) => r.due_date === d && applies(r, settings, byId, d));
    const parts: (Part & { since?: Day })[] = [];

    // The combined daily email: one per person.
    const items = due.filter((m) => COMBINED_KINDS.includes(m.kind)).map((m) => {
      const p = byId.get(m.ref);
      const list = m.kind === 'reminder' || m.kind === 'recap' ? (p ? reminderAudience(everyone, p, m.kind === 'recap' ? 'recap' : m.offset_days) : []) : greetingAudience(everyone);
      return { message: m as DueMessage, people: list };
    });
    for (const g of combineDaily(items)) parts.push({ label: g.messages.map((m) => KIND_LABEL[m.kind]).join(' + '), people: g.people.length, priority: priorityOfGroup(g), carries: groupCarriesOver(g) });
    for (const m of due.filter((x) => x.kind === 'birthday')) {
      const c = contacts.find((x) => x.id === m.ref);
      if (c && birthdayRecipient(people, c)) parts.push({ label: KIND_LABEL.birthday, people: 1, priority: m.priority, carries: false });
    }
    for (const m of due.filter((x) => x.kind === 'gs_weekly')) parts.push({ label: KIND_LABEL.gs_weekly, people: gsAudience(everyone).length, priority: m.priority, carries: false });
    // The Monday scholarships email, if it has something in it on the day (assumed it will).
    for (const m of due.filter((x) => x.kind === 'scholarship_digest')) parts.push({ label: KIND_LABEL.scholarship_digest, people: scholarshipAudience(everyone).length, priority: m.priority, carries: true });
    for (const m of due.filter((x) => x.kind === 'custom')) parts.push({ label: `${KIND_LABEL.custom}: ${m.title ?? 'Untitled'}`, people: campSize.get(m.ref) ?? subscribers, priority: m.priority, carries: true });
    // Greetings that didn't fit on an earlier day go first among the greetings.
    for (const w of waiting) parts.push({ label: `${w.label} (from ${shortDay(w.since)})`, people: w.people, priority: 5, carries: true, since: w.since });

    const wanted = parts.filter((p) => p.people > 0);
    const granted = allocate(wanted.map((p) => ({ priority: p.priority, count: p.people })), room, BACKUP_RESERVE);
    const moves: string[] = [];
    const drops: string[] = [];
    const next: Waiting[] = [];
    wanted.forEach((p, i) => {
      const left = p.people - granted[i];
      if (left <= 0) return;
      const since = p.since ?? d;
      if (p.carries && daysBetweenDays(since, addDays(d, 1)) <= CARRY_OVER_DAYS) {
        next.push({ label: base(p.label), people: left, since });
        moves.push(`${plural(left, 'person gets', 'people get')} “${base(p.label)}” the next day instead.`);
      } else {
        drops.push(`${plural(left, 'person', 'people')} won’t get “${base(p.label)}”${p.carries ? ' (it has already waited 3 days)' : ''}.`);
      }
    });
    waiting = next;
    out.days.push({ day: d, emails: wanted.reduce((n, p) => n + p.people, 0), used, room, parts: wanted, moves, drops });
  }
  return out;
}

/** A part's label without the "(from Tue 15 Dec)" of a carried-over greeting. */
const base = (label: string) => label.replace(/ \(from .*\)$/, '');
const daysBetweenDays = (a: Day, b: Day) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** Will this planned row still go? The same checks the dispatcher makes on the day. */
function applies(m: Row, settings: Awaited<ReturnType<typeof loadSettings>>, byId: Map<string, AutoProgramme>, day: Day): boolean {
  if (m.kind === 'birthday_admin_digest') return false; // Resend, not the newsletter allowance
  const sw = KIND_SWITCH[m.kind as Kind];
  if (sw && !settings[sw]) return false;
  const p = byId.get(m.ref);
  if (m.kind === 'reminder') return !!p && reminderOffsetOn(p, day) === m.offset_days;
  if (m.kind === 'recap') return !!p && hasRecapContent(p);
  return true;
}
