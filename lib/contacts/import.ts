/**
 * Spreadsheet import for the contact lists: the columns, how each row is checked, and how a row is
 * matched to someone already in contacts. Pure, so the browser preview and the server (which checks
 * everything again before writing) apply exactly the same rules.
 */
import { isEmail } from '@/lib/validate';
import { isBirthday, parseBirthdayCell, parseDay, parseMonth } from './birthday';
import { checkContact, clean, cleanEmail, cleanSession, LIMITS, type ContactInput } from './fields';

export const IMPORT_COLUMNS = ['full_name', 'email', 'phone', 'list', 'position', 'fellowship', 'session', 'birthday_day', 'birthday_month'] as const;
export type ImportField = (typeof IMPORT_COLUMNS)[number] | 'birthday';
export type ImportValues = Partial<Record<ImportField, string>>;
export const MAX_IMPORT_ROWS = 2000;

/** Other headings people write, mapped to ours (compared in lower case, spaces and dashes as "_"). */
const ALIASES: Record<string, ImportField> = {
  name: 'full_name', full_name: 'full_name', fullname: 'full_name',
  email: 'email', e_mail: 'email', email_address: 'email',
  phone: 'phone', phone_number: 'phone', telephone: 'phone', mobile: 'phone',
  list: 'list', position: 'position', office: 'position', role: 'position', fellowship: 'fellowship', session: 'session',
  birthday_day: 'birthday_day', day: 'birthday_day', birthday_month: 'birthday_month', month: 'birthday_month',
  birthday: 'birthday', date_of_birth: 'birthday', dob: 'birthday', birth_date: 'birthday',
};
export const headerField = (h: string): ImportField | null => ALIASES[h.trim().toLowerCase().replace(/[\s-]+/g, '_')] ?? null;

/** Template: the headings and one made-up example row. */
export const TEMPLATE_ROWS = [
  [...IMPORT_COLUMNS],
  ['Ada Example', 'ada@example.com', '+234 801 234 5678', 'committee-of-presidents', 'President', 'SUCF', '2025/2026', '14', 'Mar'],
];

/** A sheet (rows of cells, first row the headings) → one object per row, keyed by our field names. */
export function readTable(table: string[][]): { rows: { row: number; values: ImportValues }[]; missing: string[]; tooMany: boolean } {
  const fields = (table[0] ?? []).map((h) => headerField(String(h ?? '')));
  const missing = fields.includes('full_name') ? [] : ['full_name'];
  const body = table.slice(1).filter((cells) => cells.some((c) => String(c ?? '').trim()));
  const rows = body.slice(0, MAX_IMPORT_ROWS).map((cells, i) => {
    const values: ImportValues = {};
    fields.forEach((f, j) => { if (f && !values[f]) values[f] = String(cells[j] ?? '').trim(); });
    return { row: i + 2, values };
  });
  return { rows, missing, tooMany: body.length > MAX_IMPORT_ROWS };
}

export type ListRef = { id: string; slug: string; name: string };

/** A list by its slug or its name, any case ("Alumni", "alumni", "School officials"). */
export function findList(raw: string | undefined, lists: ListRef[]): ListRef | null {
  const s = (raw ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!s) return null;
  const slug = s.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return lists.find((l) => l.slug === slug || l.name.toLowerCase() === s) ?? null;
}

export type CheckedRow = {
  errors: string[];
  contact?: ContactInput;
  list?: ListRef;
  position: string | null;
  session: string | null;
};

/** Check one row. Blocking problems: no name, a bad email, an unknown list, a birthday that can't be read. */
export function checkRow(v: ImportValues, lists: ListRef[], defaultList: ListRef | null): CheckedRow {
  const errors: string[] = [];
  const email = cleanEmail(v.email);
  if (!clean(v.full_name, LIMITS.name)) errors.push('No name');
  if (email && !isEmail(email)) errors.push('Not a valid email');

  const list = v.list?.trim() ? findList(v.list, lists) : defaultList;
  if (!list) errors.push(v.list?.trim() ? `No list called “${v.list.trim().slice(0, 40)}”` : 'No list given');

  let day: number | null = null;
  let month: number | null = null;
  const hasParts = !!(v.birthday_day?.trim() || v.birthday_month?.trim());
  if (hasParts) {
    day = parseDay(v.birthday_day);
    month = parseMonth(v.birthday_month);
    if (!isBirthday(day, month)) errors.push('Birthday isn’t a real day and month');
  } else if (v.birthday?.trim()) {
    const b = parseBirthdayCell(v.birthday);
    if (b) ({ day, month } = b);
    else errors.push('Birthday can’t be read (try 14 March or 14/03)');
  }

  const checked = checkContact({ full_name: v.full_name, email, phone: v.phone, fellowship: v.fellowship, birthday_day: day, birthday_month: month });
  return {
    errors,
    contact: !errors.length && checked.ok ? checked.value : undefined,
    list: list ?? undefined,
    position: clean(v.position, LIMITS.position),
    session: cleanSession(v.session),
  };
}

/** Phone digits for matching: "+234 801 234 5678" and "0801 234 5678" are the same number. */
export const phoneKey = (p: string | null | undefined) => {
  const d = (p ?? '').replace(/\D/g, '');
  return d.startsWith('234') && d.length === 13 ? `0${d.slice(3)}` : d;
};
export const nameKey = (n: string | null | undefined) => (n ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

/** How a row finds its person: by email, else by name and phone (both needed). null: always someone new. */
export function matchKey(c: { email?: string | null; full_name?: string | null; phone?: string | null }) {
  if (c.email) return `e:${c.email.toLowerCase()}`;
  const p = phoneKey(c.phone);
  return p ? `n:${nameKey(c.full_name)}|${p}` : null;
}

/**
 * A row with no email and no phone can't be matched for sure. If someone in contacts has the same full
 * name (any case, extra spaces ignored) it may be them: the preview marks it a possible duplicate.
 */
export function possibleDuplicateKey(v: { email?: string | null; phone?: string | null; full_name?: string | null }) {
  if ((v.email ?? '').trim() || phoneKey(v.phone)) return null;
  const n = nameKey(v.full_name);
  return n ? `p:${n}` : null;
}

/** What the preview looks up for a row: its match key, else its possible-duplicate key. */
export const lookupKey = (v: ImportValues, contact: CheckedRow['contact']) => (contact ? matchKey(contact) : null) ?? possibleDuplicateKey(v);

export type Found = { id: string; name: string } | null;
type Looked = { skip: boolean; match: Found; dupe: Found };

/**
 * Apply a lookup result to a preview row. A row first marked as a possible duplicate starts skipped;
 * "Import anyway" un-skips it, and later lookups (after an edit, or a new default list) keep that choice.
 */
export function withLookup<R extends Looked>(row: R, key: string | null, found: Found): R {
  if (key?.startsWith('p:')) return { ...row, match: null, dupe: found, skip: found && !row.dupe ? true : row.skip };
  return { ...row, match: found, dupe: null };
}
