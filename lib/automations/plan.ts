/**
 * What automatic emails exist on which day. Pure: given the date, the programmes, the birthdays and what
 * was already planned, it lists the rows for public.scheduled_messages (unique on kind + ref + offset_days
 * + due_date, so planning the same day again changes nothing). Nothing here sends or reads the clock.
 */
import { isBirthdayOn } from '@/lib/contacts/birthday';
import { CARRY_OVER_DAYS, GS_TIME, HORIZON_DAYS, OFFSETS, priorityOf, RECAP_WAIT_DAYS, SEND_TIME, type Kind } from './config';
import { addDays, atLagos, daysBetween, holidaysIn, lagosDayOf, weekday, type Day } from './dates';
import type { AutoProgramme, BirthdayPerson, ScheduledCampaign } from './types';

export type Planned = {
  kind: Kind;
  ref: string;
  offset_days: number;
  due_date: Day;
  send_at: string;
  priority: number;
  title: string;
  /** Only for a recap given up on: planned straight in as dropped, with the reason. */
  status?: 'dropped';
  error?: string;
};

/** The Lagos day a programme starts, and the day it ends (its start day if it has no end). */
export const startDay = (p: AutoProgramme) => lagosDayOf(p.start);
export const endDay = (p: AutoProgramme) => lagosDayOf(p.end ?? p.start);
export const remindersOn = (p: AutoProgramme) => p.remindersEnabled !== false;
/** A recap needs something to point to: the recording or at least one sermon. */
export const hasRecapContent = (p: AutoProgramme) => !!p.recordingUrl || !!p.sermons?.length;

/** The reminder a programme gets on `day`, if any: its offset (days before it starts). */
export function reminderOffsetOn(p: AutoProgramme, day: Day): number | null {
  if (!remindersOn(p)) return null;
  const n = daysBetween(day, startDay(p));
  return (OFFSETS as readonly number[]).includes(n) ? n : null;
}

const row = (kind: Kind, ref: string, due: Day, time: string, title: string, offset = 0): Planned =>
  ({ kind, ref, offset_days: offset, due_date: due, send_at: atLagos(due, time), priority: priorityOf(kind, offset), title });

export type PlanInput = {
  today: Day;
  programmes: AutoProgramme[];
  birthdays: BirthdayPerson[];
  scheduledCampaigns?: ScheduledCampaign[];
  /** Programme ids that already have a recap row (planned, sent or given up). */
  recapDone?: Set<string>;
  horizon?: number;
  /** Plan the Monday scholarships email (migration 0014 is in). */
  scholarships?: boolean;
};

/**
 * Every row from today to today + horizon. Offsets whose day has passed are never planned (no catch-up),
 * so a programme added ten days before it starts gets its 7, 3, 2 and 0-day reminders only.
 * Recaps are planned for today only: they depend on what has been uploaded by then.
 */
export function planDays({ today, programmes, birthdays, scheduledCampaigns = [], recapDone = new Set(), horizon = HORIZON_DAYS, scholarships = false }: PlanInput): Planned[] {
  const out: Planned[] = [];
  const last = addDays(today, horizon);
  const inRange = (d: Day) => d >= today && d <= last;

  for (const p of programmes) {
    if (!remindersOn(p)) continue;
    const start = startDay(p);
    for (const o of OFFSETS) {
      const due = addDays(start, -o);
      if (inRange(due)) out.push(row('reminder', p.id, due, SEND_TIME, p.title, o));
    }
    // Recap: from the day after it ends, once a recording or sermon is there; after RECAP_WAIT_DAYS, given up.
    const after = daysBetween(endDay(p), today);
    if (after >= 1 && !recapDone.has(p.id)) {
      if (after <= RECAP_WAIT_DAYS && hasRecapContent(p)) out.push(row('recap', p.id, today, SEND_TIME, p.title));
      else if (after > RECAP_WAIT_DAYS) {
        out.push({ ...row('recap', p.id, today, SEND_TIME, p.title), status: 'dropped', error: `No recording or sermon was added within ${RECAP_WAIT_DAYS} days, so no recap was sent.` });
      }
    }
  }

  for (let d = today; d <= last; d = addDays(d, 1)) {
    const [y, m, dd] = d.split('-').map(Number);
    if (dd === 1) out.push(m === 1 ? row('new_year', String(y), d, SEND_TIME, `Happy new year ${y}`) : row('new_month', d.slice(0, 7), d, SEND_TIME, 'Happy new month'));
    for (const h of holidaysIn(y)) if (h.day === d) out.push(row('holiday', `${h.key}-${y}`, d, SEND_TIME, h.name));
    if (weekday(d) === 6) out.push(row('gs_weekly', d, d, GS_TIME, 'Programmes for the next 3 weeks'));
    if (scholarships && weekday(d) === 1) out.push(row('scholarship_digest', d, d, SEND_TIME, 'New scholarships this week'));
    const on = { year: y, month: m, day: dd };
    const today_ = birthdays.filter((b) => isBirthdayOn(b.day, b.month, on));
    for (const b of today_) out.push(row('birthday', b.id, d, SEND_TIME, 'Birthday'));
    // The executives' list: today's birthdays and tomorrow's. Not planned on a day with neither.
    const tomorrow = addDays(d, 1).split('-').map(Number);
    if (today_.length || birthdays.some((b) => isBirthdayOn(b.day, b.month, { year: tomorrow[0], month: tomorrow[1], day: tomorrow[2] }))) {
      out.push(row('birthday_admin_digest', d, d, SEND_TIME, 'Birthdays today and tomorrow'));
    }
  }

  for (const c of scheduledCampaigns) {
    const due = lagosDayOf(c.scheduled_at);
    if (inRange(due)) out.push({ ...row('custom', c.id, due, SEND_TIME, c.subject || 'Untitled message'), send_at: new Date(c.scheduled_at).toISOString() });
  }
  return out;
}

/** May a planned row that is `late` days overdue still go? Greetings and "Send later" wait a little; the rest don't. */
export const stillSendable = (kind: Kind, late: number) => late <= 0 || ((kind === 'new_month' || kind === 'new_year' || kind === 'holiday' || kind === 'scholarship_digest' || kind === 'custom') && late <= CARRY_OVER_DAYS);
