/**
 * The private contact lists (migration 0006): shared shapes and input clean-up. Pure, so the backoffice
 * forms, the import preview (browser) and the server actions all apply the same rules.
 */
import { isEmail } from '@/lib/validate';
import { isBirthday } from './birthday';

/** The seven lists, in the order the migration seeds them. */
export const LIST_SLUGS = [
  'committee-of-presidents', 'committee-of-general-secretaries', 'household-executives', 'jccf-unit-assistants',
  'alumni', 'fathers-of-the-land', 'school-officials',
] as const;
export type ListSlug = (typeof LIST_SLUGS)[number];
export const ALUMNI: ListSlug = 'alumni';
export const PRESIDENTS: ListSlug = 'committee-of-presidents';

export const LIMITS = { name: 120, email: 254, phone: 40, fellowship: 120, notes: 2000, position: 80, session: 20 } as const;

export type ContactList = { id: string; slug: string; name: string; description: string | null; sort_order: number; position_suggestions: string[] };

export type Contact = {
  id: string; full_name: string; email: string | null; phone: string | null; fellowship: string | null;
  birthday_day: number | null; birthday_month: number | null; notes: string | null; unsubscribed_at: string | null;
  title?: string | null; greeting_name?: string | null; deleted_at?: string | null;
  date_of_birth?: string | null;
};

/** The backoffice label and hint for contacts.greeting_name (migration 0012, lib/newsletter/greeting.ts). */
export const GREETING_LABEL = 'Name to greet them by';
export const GREETING_HINT = 'First name for students, e.g. Tolu. For a father or official, leave blank to use their title and surname.';

/** The person columns every contact read uses. */
export const CONTACT_COLUMNS = 'id, full_name, email, phone, fellowship, birthday_day, birthday_month, date_of_birth, notes, unsubscribed_at, title, greeting_name, deleted_at';

const INVISIBLE = /[​-‍⁠﻿]/g;
/** Trim, fold runs of spaces and no-break spaces, drop invisible characters; null when empty. */
export const clean = (v: unknown, max: number): string | null => {
  const s = String(v ?? '').replace(INVISIBLE, '').replace(/[\s ]+/g, ' ').trim().slice(0, max);
  return s || null;
};
/** Lower case, no spaces, no "mailto:" or trailing dot. Empty → null. */
export const cleanEmail = (v: unknown): string | null => {
  const s = String(v ?? '').replace(INVISIBLE, '').replace(/[\s ]/g, '').replace(/^mailto:/i, '').replace(/\.+$/, '').toLowerCase();
  return s || null;
};

export type ContactInput = {
  full_name: string; email: string | null; phone: string | null; fellowship: string | null;
  birthday_day: number | null; birthday_month: number | null; notes: string | null;
  date_of_birth?: string | null;
};

/** Check a person's details. Returns the cleaned values, or a message per field. */
export function checkContact(raw: { full_name?: unknown; email?: unknown; phone?: unknown; fellowship?: unknown; birthday_day?: unknown; birthday_month?: unknown; date_of_birth?: unknown; notes?: unknown }):
  { ok: true; value: ContactInput } | { ok: false; fields: Record<string, string> } {
  const fields: Record<string, string> = {};
  const full_name = clean(raw.full_name, LIMITS.name);
  const email = cleanEmail(raw.email);
  const phone = clean(raw.phone, LIMITS.phone);
  let day = raw.birthday_day === '' || raw.birthday_day == null ? null : Number(raw.birthday_day);
  let month = raw.birthday_month === '' || raw.birthday_month == null ? null : Number(raw.birthday_month);
  const date = raw.date_of_birth == null || raw.date_of_birth === '' ? null : String(raw.date_of_birth);
  if (!full_name) fields.full_name = 'Write their name.';
  if (email && !isEmail(email)) fields.email = 'That isn’t a valid email address.';
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) fields.birthday = 'Choose a valid date.';
  if (date && !fields.birthday) {
    const [year, m, d] = date.split('-').map(Number);
    const check = new Date(Date.UTC(year, m - 1, d));
    if (check.getUTCFullYear() !== year || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) fields.birthday = 'Choose a valid date.';
    else { day = d; month = m; }
  }
  if (!date && (day == null) !== (month == null)) fields.birthday = 'Choose both the day and the month, or neither.';
  else if (!date && day != null && !isBirthday(day, month)) fields.birthday = 'That day doesn’t exist in that month.';
  if (Object.keys(fields).length) return { ok: false, fields };
  return {
    ok: true,
    value: { full_name: full_name!, email, phone, fellowship: clean(raw.fellowship, LIMITS.fellowship), birthday_day: day, birthday_month: month, ...(raw.date_of_birth !== undefined ? { date_of_birth: date } : {}), notes: clean(raw.notes, LIMITS.notes) },
  };
}

/** "2025/26", "2025-2026", "2025 / 2026" → "2025/2026". Anything else is kept as typed. */
export function cleanSession(v: unknown): string | null {
  const s = clean(v, LIMITS.session);
  if (!s) return null;
  const m = /^(\d{4})\s*[/-]\s*(\d{2}|\d{4})$/.exec(s);
  if (!m) return s;
  const end = m[2].length === 2 ? `${m[1].slice(0, 2)}${m[2]}` : m[2];
  return `${m[1]}/${end}`;
}

/** Newest session first: "2025/2026" before "2024/2025"; sessions without a year, then none, last. */
export const sessionKey = (s: string | null) => {
  const y = /(\d{4})/.exec(s ?? '');
  return y ? Number(y[1]) : s ? 0 : -1;
};
