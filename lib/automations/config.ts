/**
 * The automatic emails' fixed rules (AUTOMATIONS.md). Pure: safe to import anywhere, tests included.
 */

export const KINDS = ['reminder', 'recap', 'birthday', 'birthday_admin_digest', 'new_month', 'new_year', 'holiday', 'gs_weekly', 'scholarship_digest', 'custom'] as const;
export type Kind = (typeof KINDS)[number];

export const KIND_LABEL: Record<Kind, string> = {
  reminder: 'Programme reminder',
  recap: 'Programme recap',
  birthday: 'Birthday email',
  birthday_admin_digest: 'Birthdays for the executives',
  new_month: 'New-month greeting',
  new_year: 'New-year greeting',
  holiday: 'Holiday greeting',
  gs_weekly: 'Saturday email to General Secretaries',
  scholarship_digest: 'Monday scholarships email',
  custom: '“Send later” message',
};

/** Reminder offsets in days before a programme. People who chose "fewer" get only FEWER_OFFSETS and the recap. */
export const OFFSETS = [50, 40, 30, 21, 14, 7, 3, 2, 0] as const;
export const FEWER_OFFSETS: readonly number[] = [7, 0];

/** Lagos times. Reminders, birthdays and greetings at 7 AM; the Saturday GS email at 3 PM. */
export const SEND_TIME = '07:00';
export const GS_TIME = '15:00';

/** Days to plan ahead (the "Upcoming 30 days" list). */
export const HORIZON_DAYS = 30;
/** After a programme ends, how many days we wait for a recording or sermon before giving up on the recap. */
export const RECAP_WAIT_DAYS = 14;
/** Greetings that couldn't go (daily limit, or the job didn't run) wait at most this many days. */
export const CARRY_OVER_DAYS = 3;
/** Kept free each day for alerts that fall back to Brevo (priority 2). */
export const BACKUP_RESERVE = 10;
/** Days before the 1st when the executives are sent the new-month draft to check. */
export const DRAFT_ALERT_DAYS = 3;
/** The Saturday email lists this many days of programmes. */
export const GS_WINDOW_DAYS = 21;

/** Sections of the one combined email a person gets per day, in this order. */
export const COMBINED_KINDS: readonly Kind[] = ['reminder', 'recap', 'new_month', 'new_year', 'holiday'];
export const GREETING_KINDS: readonly Kind[] = ['new_month', 'new_year', 'holiday'];
/** These wait for the next day when they don't fit. Everything else is tied to its date and is dropped. */
export const CARRIES_OVER = (k: Kind) => GREETING_KINDS.includes(k) || k === 'scholarship_digest' || k === 'custom';

/** Which on/off switch in the settings governs each kind. */
export const KIND_SWITCH: Record<Kind, keyof SwitchSettings | null> = {
  reminder: 'reminders_on', recap: 'recaps_on', birthday: 'birthdays_on', birthday_admin_digest: 'birthday_digest_on',
  new_month: 'new_month_on', new_year: 'new_year_on', holiday: 'holidays_on', gs_weekly: 'gs_weekly_on', scholarship_digest: 'scholarships_on', custom: null,
};

export type SwitchSettings = {
  reminders_on: boolean; recaps_on: boolean; birthdays_on: boolean; birthday_digest_on: boolean;
  new_month_on: boolean; new_year_on: boolean; holidays_on: boolean; gs_weekly_on: boolean; scholarships_on: boolean;
};
export type Settings = SwitchSettings & {
  paused_all: boolean; test_mode: boolean; gs_weekly_note: string; new_month_message: string;
};
export const DEFAULT_SETTINGS: Settings = {
  paused_all: false, test_mode: true, reminders_on: true, recaps_on: true, birthdays_on: true, birthday_digest_on: true,
  new_month_on: true, new_year_on: true, holidays_on: true, gs_weekly_on: true, scholarships_on: true, gs_weekly_note: '', new_month_message: '',
};

/**
 * Who goes first when the day's allowance runs short (1 = first):
 * 1 the day-of email, and reminders 2–3 days before (there's no later one to make up for them)
 * 2 alerts that fell back to Brevo (a reserve, see BACKUP_RESERVE)
 * 3 other reminders, recaps and birthdays
 * 4 the Saturday GS email
 * 5 greetings
 * 6 the Monday scholarships email (waits for the next day when the limit is reached)
 * 7 "Send later" messages and newsletters
 */
export function priorityOf(kind: Kind, offset = 0): number {
  switch (kind) {
    case 'reminder': return offset <= 3 ? 1 : 3;
    case 'birthday_admin_digest': return 2;
    case 'recap':
    case 'birthday': return 3;
    case 'gs_weekly': return 4;
    case 'new_month':
    case 'new_year':
    case 'holiday': return 5;
    case 'scholarship_digest': return 6;
    default: return 7;
  }
}
