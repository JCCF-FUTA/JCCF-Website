/**
 * The fellowship spreadsheet format, shared by:
 *  - the local sheet the site reads today (content/fellowships.csv, see lib/content/fellowships-local.ts)
 *  - the Sanity Studio bulk import (sanity/tools/FellowshipImport.tsx)
 * One format, so the same file can be uploaded to Sanity later without retyping anything.
 * Pure functions only: safe on the server and in the browser.
 */

export const COLUMNS = [
  'name', 'short_name', 'description', 'history', 'meetings', 'venue', 'president_name',
  'contact_phone', 'email', 'whatsapp_link', 'instagram', 'facebook', 'youtube', 'tiktok', 'x', 'telegram',
  'website', 'logo_url', 'status', 'notes',
] as const;
export type Col = (typeof COLUMNS)[number];
export type SheetRow = Partial<Record<Col, string>>;

export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
export type SheetDay = (typeof DAYS)[number];
export type SheetMeeting = { day: SheetDay; time?: string; label?: string };

/** Columns that must hold a full https:// link */
const LINK_COLUMNS = ['whatsapp_link', 'instagram', 'facebook', 'youtube', 'tiktok', 'x', 'telegram', 'website'] as const;

export const slugify = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);

export const isUrl = (s: string) => /^https?:\/\/\S+$/i.test(s);
/** A logo can be a full link, or a file in /public, e.g. /fellowships/mfmcf.webp */
export const isLogoRef = (s: string) => isUrl(s) || /^\/\S+\.(png|jpe?g|webp|avif|svg)$/i.test(s);

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  text = text.replace(/^﻿/, ''); // Excel's UTF-8 byte-order mark
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

const dayOf = (word: string): SheetDay | undefined => {
  const w = word.toLowerCase().replace(/[.:]$/, '');
  if (w.length < 3) return undefined;
  return DAYS.find((d) => d.toLowerCase().startsWith(w.replace(/s$/, '').slice(0, 3)));
};

/** "6pm", "6:30 pm", "18:30" → "6:00 PM", "6:30 PM", "6:30 PM" */
function formatTime(t: string, fallbackMeridiem?: string): string | undefined {
  const m = t.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
  if (!m) return undefined;
  let h = Number(m[1]);
  const min = m[2] ?? '00';
  let mer = m[3]?.toUpperCase() ?? fallbackMeridiem;
  if (!mer) { if (h < 13 && h !== 0) return undefined; mer = h >= 12 ? 'PM' : 'AM'; }
  if (h > 12) h -= 12;
  if (h === 0) h = 12;
  if (h > 12 || Number(min) > 59) return undefined;
  return `${h}:${min} ${mer}`;
}

const TIME = String.raw`(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)(?:\s*(?:[–—-]|to)\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)?))?(?=\s|$|,)`;
/** A time straight after the day ("Tue 6pm Bible Study") … */
const TIME_FIRST = new RegExp(`^${TIME}`, 'i');
/** … or after the meeting's name ("Tue Bible Study 6pm"); then it needs am/pm or a colon to count. */
const TIME_LATER = new RegExp(`(?:^|\\s)${TIME}`, 'i');

/**
 * The `meetings` cell: one meeting per part, separated by ";" (or "·").
 * Each part is "<day> [<time>[–<end time>]] [<what it is>]", e.g.
 *   "Sunday 8:00 AM Service; Tuesday 6:00 PM Bible Study; Friday 6:00 PM"
 * Days and times can be short: "Sun 8am", "Tue 6:30–8pm".
 */
export function parseMeetings(raw: string): { meetings: SheetMeeting[]; bad: string[] } {
  const meetings: SheetMeeting[] = [];
  const bad: string[] = [];
  for (const part of raw.split(/[;·\n]/).map((p) => p.trim()).filter(Boolean)) {
    const [first, ...restWords] = part.split(/\s+/);
    const day = dayOf(first);
    if (!day) { bad.push(part); continue; }
    let rest = restWords.join(' ');
    let time: string | undefined;
    let tm = rest.match(TIME_FIRST);
    let before = '';
    if (!tm) {
      const later = rest.match(TIME_LATER);
      if (later && /am|pm|:/i.test(later[0])) {
        tm = later;
        before = rest.slice(0, later.index);
        rest = rest.slice(later.index);
        tm = rest.match(new RegExp(`^\\s*${TIME}`, 'i'));
      }
    }
    if (tm) {
      const endMer = tm[2]?.match(/(am|pm)\s*$/i)?.[1]?.toUpperCase();
      const start = formatTime(tm[1], tm[1].match(/am|pm/i) ? undefined : endMer);
      const end = tm[2] ? formatTime(tm[2], start?.slice(-2)) : undefined;
      if (!start || (tm[2] && !end)) { bad.push(part); continue; }
      // "6:30 PM–8:00 PM" reads better as "6:30–8:00 PM" when both are the same half of the day
      time = end ? (start.slice(-2) === end.slice(-2) ? `${start.slice(0, -3)}–${end}` : `${start}–${end}`) : start;
      rest = rest.slice(tm[0].length);
    }
    const label = `${before} ${rest}`.replace(/^[\s,–—:-]+|[\s,–—:-]+$/g, '').replace(/\s+/g, ' ') || undefined;
    meetings.push({ day, ...(time && { time }), ...(label && { label }) });
  }
  // week order, Sunday first; the sort is stable so same-day meetings keep the sheet's order
  meetings.sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day));
  return { meetings, bad };
}

/** "a / b", "a, b" or "a; b" → ["a", "b"] */
export const splitPhones = (raw: string) => raw.split(/[/,;]/).map((p) => p.trim()).filter(Boolean);

/** Header row → column keys; then each data row → { row number, values } (row 2 = first data row). */
export function tableToRows(table: string[][]): { header: string[]; rows: { row: number; values: SheetRow }[] } {
  const header = (table[0] ?? []).map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'));
  const rows = table.slice(1).map((cells, i) => {
    const values: SheetRow = {};
    header.forEach((h, j) => { if ((COLUMNS as readonly string[]).includes(h)) values[h as Col] = (cells[j] ?? '').trim(); });
    return { row: i + 2, values };
  });
  return { header, rows };
}

/** Fellowship fields from one row, in the Sanity document's field names. Empty cells are left out. */
export type SheetFellowship = {
  name: string;
  shortName?: string;
  description?: string;
  history?: string;
  meetings: SheetMeeting[];
  venue?: string;
  presidentName?: string;
  phone?: string;
  email?: string;
  whatsapp?: string;
  instagram?: string;
  facebook?: string;
  youtube?: string;
  tiktok?: string;
  x?: string;
  telegram?: string;
  website?: string;
  status: 'active' | 'inactive';
};

/** Check one row. Invalid cells are reported in `errors` and left out of `doc`. */
export function validateRow(values: SheetRow): { doc: SheetFellowship; errors: string[] } {
  const errors: string[] = [];
  const name = values.name ?? '';
  if (!name) errors.push('Name is empty.');
  const { meetings, bad } = parseMeetings(values.meetings ?? '');
  if (bad.length) errors.push(`Can't read meeting "${bad.join('", "')}". Write it like "Tuesday 6:00 PM Bible Study".`);

  const links: Partial<Record<(typeof LINK_COLUMNS)[number], string>> = {};
  for (const k of LINK_COLUMNS) {
    const v = values[k];
    if (!v) continue;
    if (isUrl(v)) links[k] = v;
    else errors.push(`${k} must be a full link starting with https://`);
  }
  if (values.logo_url && !isLogoRef(values.logo_url)) errors.push('logo_url must be a full https:// link or a /public path like /fellowships/mfmcf-logo.webp');
  const rawStatus = (values.status || 'active').toLowerCase();
  if (!['active', 'inactive'].includes(rawStatus)) errors.push('status must be active or inactive.');
  // One or more numbers: "+234 706 120 0910 / +234 808 041 9205" (also "," or ";" between them)
  const phones = splitPhones(values.contact_phone ?? '');
  const badPhones = phones.filter((p) => !/^\+?[\d\s()-]{7,20}$/.test(p));
  if (badPhones.length) errors.push(`contact_phone looks wrong: ${badPhones.join(', ')}`);
  const phone = phones.filter((p) => !badPhones.includes(p)).join(' / ') || undefined;
  let email = values.email || undefined;
  if (email && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email)) { errors.push('email looks wrong.'); email = undefined; }

  const doc: SheetFellowship = {
    name,
    shortName: values.short_name || undefined,
    description: values.description || undefined,
    history: values.history || undefined,
    meetings,
    venue: values.venue || undefined,
    presidentName: values.president_name || undefined,
    phone,
    email,
    whatsapp: links.whatsapp_link,
    instagram: links.instagram,
    facebook: links.facebook,
    youtube: links.youtube,
    tiktok: links.tiktok,
    x: links.x,
    telegram: links.telegram,
    website: links.website,
    status: rawStatus === 'inactive' ? 'inactive' : 'active',
  };
  (Object.keys(doc) as (keyof SheetFellowship)[]).forEach((k) => doc[k] === undefined && delete doc[k]);
  return { doc, errors };
}
