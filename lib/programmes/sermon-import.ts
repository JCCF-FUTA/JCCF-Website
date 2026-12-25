/**
 * Importing programmes and sermons from the spreadsheet (Backoffice → Programmes & Sermons → Import).
 * Pure: the browser shows the preview from it, and the server checks everything again before saving.
 *
 * Template columns: programme_type, session, programme_title, start_date, end_date, venue, day_number,
 * sermon_date, minister_name, minister_title, sermon_title, youtube_url, telegram_url, audio_url, notes.
 * One row per sermon; rows with the same programme_title + session are one programme. Re-importing the
 * same file changes nothing: programmes and sermons get fixed ids from their names (see keys below).
 */
import { parseCsv } from '@/lib/content/fellowship-sheet';
import { youtubeIdFrom } from '@/lib/sermons/audio-rules';
import { SESSION_LABEL_EXPECTED } from '@/lib/lists/sessions';
import { dayDate, findType, isDay, normaliseSession, type ProgrammeTypeDef } from './programme-types';

export const IMPORT_COLUMNS = ['programme_type', 'session', 'programme_title', 'start_date', 'end_date', 'venue', 'day_number', 'sermon_date', 'minister_name', 'minister_title', 'sermon_title', 'youtube_url', 'telegram_url', 'audio_url', 'notes'] as const;
export type ImportColumn = (typeof IMPORT_COLUMNS)[number];
export type ImportRow = Record<ImportColumn, string>;

export type RowStatus = 'ok' | 'warning' | 'error' | 'example';
export type RowCheck = { index: number; line: number; status: RowStatus; messages: string[]; programmeKey: string; slotKey: string | null };

/** Header row + data rows (a CSV, or the cells read from an .xlsx) → rows by column name. */
export function rowsFromTable(table: unknown[][]): { rows: ImportRow[]; problem?: string } {
  const clean = table.filter((r) => r.some((c) => String(c ?? '').trim()));
  if (!clean.length) return { rows: [], problem: 'The file is empty.' };
  const head = clean[0].map((h) => String(h ?? '').replace(/^\uFEFF/, '').trim().toLowerCase().replace(/[\s-]+/g, '_'));
  const missing = IMPORT_COLUMNS.filter((c) => !head.includes(c));
  if (missing.length) return { rows: [], problem: `The first row must name the columns: ${IMPORT_COLUMNS.join(', ')}. Missing: ${missing.join(', ')}.` };
  const cell = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? '').trim());
  const rows = clean.slice(1).map((r) => Object.fromEntries(IMPORT_COLUMNS.map((c) => [c, cell(r[head.indexOf(c)])])) as ImportRow);
  return { rows };
}
export const rowsFromCsv = (text: string) => rowsFromTable(parseCsv(text.replace(/^\uFEFF/, '')));

const normName = (s: string) => s.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** FNV-1a, 32-bit, as 8 hex characters: a stable id from text (no crypto needed in the browser). */
export function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

/** The programme a row belongs to: its session and title. */
export const programmeKeyOf = (r: Pick<ImportRow, 'session' | 'programme_title'>) => `${normaliseSession(r.session) ?? r.session.trim()}|${normName(r.programme_title)}`;
/** Its slot: the day for by-day types, else the minister. */
export const slotKeyOf = (type: ProgrammeTypeDef, r: Pick<ImportRow, 'day_number' | 'minister_name'>) =>
  type.sermonModel === 'days' ? `day-${Number(r.day_number)}` : `minister-${hash(normName(r.minister_name))}`;
export const programmeIdFor = (key: string) => `programme-imp-${hash(key)}`;
export const sermonIdFor = (programmeKey: string, slotKey: string) => `sermon-imp-${hash(`${programmeKey}|${slotKey}`)}`;

const TELEGRAM = /^https:\/\/t\.me\/[\w/+-]+$/;
/** The template's sample rows say "Example" in the minister's name, the venue or the sermon title. */
export const isExample = (r: ImportRow) => [r.minister_name, r.venue, r.sermon_title].some((v) => /\bexample\b/i.test(v));

/**
 * Check every row: unknown type, a sermon on a no-sermon day, two ministers on one by-day day, bad dates or
 * links, missing names. Example rows (the template's, with "Example" in the minister's name) are skipped
 * with a warning. `skip`: row indexes the admin chose to leave out.
 */
export function checkRows(rows: ImportRow[], types: ProgrammeTypeDef[], skip: Set<number> = new Set()): RowCheck[] {
  const checks: RowCheck[] = rows.map((r, index) => {
    const messages: string[] = [];
    const key = programmeKeyOf(r);
    if (isExample(r)) return { index, line: index + 2, status: 'example', messages: ['Example row from the template: it will be skipped. Delete it from the file.'], programmeKey: key, slotKey: null };
    const type = findType(r.programme_type, types);
    if (!type) messages.push(`Unknown programme type “${r.programme_type || '(empty)'}”. Use one of: ${types.map((t) => t.name).join(', ')}.`);
    if (!normaliseSession(r.session)) messages.push(`The session label “${r.session || '(empty)'}” is invalid. ${SESSION_LABEL_EXPECTED}`);
    if (!r.programme_title) messages.push('The programme title is empty.');
    const okStart = isDay(r.start_date);
    const okEnd = isDay(r.end_date || r.start_date);
    if (!okStart) messages.push(`The start date “${r.start_date || '(empty)'}” should look like 2024-02-05.`);
    if (r.end_date && !okEnd) messages.push(`The end date “${r.end_date}” should look like 2024-02-11.`);
    const end = r.end_date || r.start_date;
    if (okStart && okEnd && end < r.start_date) messages.push('The end date is before the start date.');
    if (!r.minister_name) messages.push('The minister’s name is empty.');
    if (!r.sermon_title) messages.push('The sermon title is empty.');
    if (r.sermon_date && !isDay(r.sermon_date)) messages.push(`The sermon date “${r.sermon_date}” should look like 2024-02-06.`);
    if (isDay(r.sermon_date) && okStart && okEnd && (r.sermon_date < r.start_date || r.sermon_date > end)) messages.push(`The sermon date ${r.sermon_date} isn’t between the programme’s start and end.`);
    if (r.youtube_url && !youtubeIdFrom(r.youtube_url)) messages.push('The YouTube link doesn’t look right.');
    if (r.telegram_url && !TELEGRAM.test(r.telegram_url)) messages.push('The Telegram link should look like https://t.me/jccffuta/123.');
    if (r.audio_url && !/^https:\/\/\S+$/.test(r.audio_url)) messages.push('The audio link must start with https://');
    let slotKey: string | null = null;
    if (type) {
      if (!type.hasSermons) messages.push(`${type.name} has no sermons: remove this row.`);
      else if (type.sermonModel === 'days') {
        const day = Number(r.day_number);
        if (!Number.isInteger(day) || day < 1 || day > type.days) messages.push(`${type.name} needs a day number from 1 to ${type.days}.`);
        else if (!type.sermonDays.includes(day)) {
          const off = type.offDays.find((o) => o.day === day);
          messages.push(`Day ${day} of ${type.name} is ${off ? off.label.toLowerCase() : 'not a sermon day'}: no sermon that day.`);
        } else {
          slotKey = slotKeyOf(type, r);
          if (okStart && isDay(r.sermon_date) && r.sermon_date !== dayDate(r.start_date, day)) messages.push(`warning: Day ${day} starts on ${dayDate(r.start_date, day)} from the start date, but the sermon date says ${r.sermon_date}.`);
        }
      } else if (r.minister_name) slotKey = slotKeyOf(type, r);
    }
    const errors = messages.filter((m) => !m.startsWith('warning: '));
    return {
      index, line: index + 2, programmeKey: key, slotKey,
      status: skip.has(index) ? 'warning' : errors.length ? 'error' : messages.length ? 'warning' : 'ok',
      messages: skip.has(index) ? ['Skipped: it won’t be imported.', ...messages] : messages.map((m) => m.replace(/^warning: /, '')),
    };
  });
  // Two sermons in one slot (two ministers on one PPW/TW day, or the same minister twice).
  const seen = new Map<string, number>();
  for (const c of checks) {
    if (c.status === 'example' || skip.has(c.index) || !c.slotKey) continue;
    const k = `${c.programmeKey}|${c.slotKey}`;
    const first = seen.get(k);
    if (first === undefined) { seen.set(k, c.index); continue; }
    const type = findType(rows[c.index].programme_type, types);
    const msg = type?.sermonModel === 'days' ? `Two ministers on day ${rows[c.index].day_number} (rows ${checks[first].line} and ${c.line}): ${type.name} has one minister a day.` : `The same minister twice (rows ${checks[first].line} and ${c.line}).`;
    for (const i of [first, c.index]) { checks[i].status = 'error'; if (!checks[i].messages.includes(msg)) checks[i].messages.push(msg); }
  }
  // The rows of one programme should agree on its type, dates and venue: the first row wins.
  const firstOf = new Map<string, ImportRow>();
  for (const c of checks) {
    if (c.status === 'example' || skip.has(c.index)) continue;
    const r = rows[c.index];
    const f = firstOf.get(c.programmeKey);
    if (!f) { firstOf.set(c.programmeKey, r); continue; }
    const diff = (['programme_type', 'start_date', 'end_date', 'venue'] as const).filter((k) => normName(f[k]) !== normName(r[k]));
    if (diff.length) { c.messages.push(`Its ${diff.join(', ').replace(/_/g, ' ')} differ from the first row of “${r.programme_title}”: the first row’s are used.`); if (c.status === 'ok') c.status = 'warning'; }
  }
  return checks;
}

export type PlannedSermon = { id: string; slotKey: string; day: number | null; date: string; ministerName: string; ministerTitle: string; title: string; youtubeId: string | null; telegramUrl: string | null; audioUrl: string | null; notes: string | null };
export type PlannedProgramme = { key: string; id: string; title: string; session: string; type: ProgrammeTypeDef; start: string; end: string; venue: string | null; sermons: PlannedSermon[] };

/** The programmes and sermons to save: rows that passed (ok or warning, not skipped, not examples). */
export function planImport(rows: ImportRow[], checks: RowCheck[], types: ProgrammeTypeDef[], skip: Set<number> = new Set()): PlannedProgramme[] {
  const out = new Map<string, PlannedProgramme>();
  for (const c of checks) {
    if (skip.has(c.index) || (c.status !== 'ok' && c.status !== 'warning') || !c.slotKey) continue;
    const r = rows[c.index];
    const type = findType(r.programme_type, types)!;
    let p = out.get(c.programmeKey);
    if (!p) {
      p = { key: c.programmeKey, id: programmeIdFor(c.programmeKey), title: r.programme_title, session: normaliseSession(r.session)!, type, start: r.start_date, end: r.end_date || r.start_date, venue: r.venue || null, sermons: [] };
      out.set(c.programmeKey, p);
    }
    const day = type.sermonModel === 'days' ? Number(r.day_number) : null;
    p.sermons.push({
      id: sermonIdFor(c.programmeKey, c.slotKey), slotKey: c.slotKey, day, date: (isDay(r.sermon_date) ? r.sermon_date : day ? dayDate(p.start, day) : p.end),
      ministerName: r.minister_name, ministerTitle: r.minister_title, title: r.sermon_title, youtubeId: r.youtube_url ? youtubeIdFrom(r.youtube_url) : null,
      telegramUrl: r.telegram_url || null, audioUrl: r.audio_url || null, notes: r.notes || null,
    });
  }
  return [...out.values()];
}

export function summarise(checks: RowCheck[]) {
  const n = (s: RowStatus) => checks.filter((c) => c.status === s).length;
  return { ok: n('ok'), warning: n('warning'), error: n('error'), example: n('example') };
}
