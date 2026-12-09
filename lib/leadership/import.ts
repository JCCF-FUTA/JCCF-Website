/**
 * Leadership spreadsheet import: one row per officer. Pure (no server or browser imports), so the browser,
 * the server action and the tests share exactly the same rules.
 *
 * Columns (any case, spaces or hyphens for underscores):
 *   generation (required) · generation_name · session · office (required) · full_name (required) ·
 *   fellowship · photo_file
 *
 * A row updates the officer with the same generation + office + full name, or adds one. Generations that
 * don't exist are created. Blank cells change nothing. Nothing is ever deleted, and the import never sets
 * or clears "current": that stays a Studio decision.
 */
import { memberKey } from './offices';

export const IMPORT_COLUMNS = ['generation', 'generation_name', 'session', 'office', 'full_name', 'fellowship', 'photo_file'] as const;
export type ImportColumn = (typeof IMPORT_COLUMNS)[number];
export type ImportRow = Partial<Record<ImportColumn, string>>;

export const MAX_IMPORT_ROWS = 2000;

/** The column a heading belongs to, or null. "Full Name", "full-name" and "FULL_NAME" all count. */
export function columnFor(header: string): ImportColumn | null {
  const k = header.trim().toLowerCase().replace(/[\s-]+/g, '_');
  const alias: Record<string, ImportColumn> = { name: 'full_name', fullname: 'full_name', generation_number: 'generation', photo: 'photo_file' };
  const c = (IMPORT_COLUMNS as readonly string[]).includes(k) ? (k as ImportColumn) : alias[k];
  return c ?? null;
}

/** "2026/27", "2026-2027" and "2026 / 2027" → "2026/2027". Null when it isn't a session. */
export function normalizeSession(s: string): string | null {
  const m = s.trim().match(/^(\d{4})\s*[/-]\s*(\d{2}|\d{4})$/);
  if (!m) return null;
  const start = Number(m[1]);
  const end = m[2].length === 2 ? Number(String(start).slice(0, 2) + m[2]) : Number(m[2]);
  return end === start + 1 ? `${start}/${end}` : null;
}

/** A file name as the sheet and the uploads are compared: no folders, any case. */
export const photoKey = (name: string) => name.split(/[\\/]/).pop()!.trim().toLowerCase();

export type ExistingMember = { _key: string; office: string; fullName: string; hasPhoto: boolean };
export type ExistingGeneration = { _id: string; number: number; name?: string | null; session?: string | null; members: ExistingMember[] };

export type RowCheck = {
  /** Spreadsheet row number (the heading is row 1) */
  line: number;
  office: string;
  fullName: string;
  fellowship: string;
  photoFile: string;
  action: 'add' | 'update' | 'error';
  errors: string[];
  notes: string[];
  /** Set on updates: the officer's _key in Sanity */
  key?: string;
};

export type GenerationPreview = {
  number: number;
  exists: boolean;
  /** Values the sheet would set (blank in the sheet → undefined: no change) */
  name?: string;
  session?: string;
  rows: RowCheck[];
};

export type ImportPreview = {
  generations: GenerationPreview[];
  /** Rows with no usable generation number: listed apart, never imported */
  unplaced: RowCheck[];
  ready: number;
  problems: number;
};

/** Check every row against the uploaded photo names and what's already in Sanity. */
export function checkLeadershipRows(rows: ImportRow[], photoNames: string[], existing: ExistingGeneration[]): ImportPreview {
  const photos = new Set(photoNames.map(photoKey));
  const byNumber = new Map(existing.map((g) => [g.number, g]));
  const groups = new Map<number, GenerationPreview>();
  const unplaced: RowCheck[] = [];
  const seen = new Map<string, number>();

  rows.forEach((r, i) => {
    const line = i + 2;
    const v = (c: ImportColumn) => (r[c] ?? '').trim();
    const check: RowCheck = {
      line, office: v('office'), fullName: v('full_name'), fellowship: v('fellowship'), photoFile: v('photo_file'),
      action: 'add', errors: [], notes: [],
    };
    const genText = v('generation').replace(/(st|nd|rd|th)$/i, '');
    const number = /^\d+$/.test(genText) ? Number(genText) : NaN;

    if (!genText) check.errors.push('Generation number is missing.');
    else if (!Number.isInteger(number) || number < 1 || number > 99) check.errors.push(`“${v('generation')}” isn’t a generation number (1 to 99).`);
    if (!check.office) check.errors.push('Office is missing.');
    if (!check.fullName) check.errors.push('Full name is missing.');
    if (check.fullName.length > 120 || check.office.length > 120 || check.fellowship.length > 120) check.errors.push('A cell is longer than 120 characters.');

    const sessionText = v('session');
    const session = sessionText ? normalizeSession(sessionText) : null;
    if (sessionText && !session) check.errors.push(`Session “${sessionText}” should look like 2026/2027.`);
    const genName = v('generation_name');

    if (Number.isNaN(number) || number < 1 || number > 99) {
      check.action = 'error';
      unplaced.push(check);
      return;
    }

    const prior = byNumber.get(number);
    let group = groups.get(number);
    if (!group) {
      group = { number, exists: Boolean(prior), rows: [] };
      groups.set(number, group);
    }
    // One name and one session per generation: the first row that gives one sets it.
    if (genName) {
      if (group.name && group.name !== genName) check.errors.push(`Generation ${number} is already named “${group.name}” above.`);
      else group.name = genName;
    }
    if (session) {
      if (group.session && group.session !== session) check.errors.push(`Generation ${number} already has session ${group.session} above.`);
      else group.session = session;
    }

    const match = check.office && check.fullName
      ? prior?.members.find((m) => memberKey(m.office, m.fullName) === memberKey(check.office, check.fullName))
      : undefined;
    if (match) { check.action = 'update'; check.key = match._key; }

    if (check.photoFile) {
      if (!photos.has(photoKey(check.photoFile))) {
        if (match?.hasPhoto) check.notes.push(`No upload named ${check.photoFile}: keeps the current photo.`);
        else check.errors.push(`No uploaded photo named ${check.photoFile}.`);
      }
    }

    if (check.office && check.fullName) {
      const k = `${number}|${memberKey(check.office, check.fullName)}`;
      const first = seen.get(k);
      if (first) check.errors.push(`Same person and office as row ${first}.`);
      else seen.set(k, line);
    }

    if (check.errors.length) check.action = 'error';
    group.rows.push(check);
  });

  const generations = [...groups.values()].sort((a, b) => b.number - a.number);
  const all = [...generations.flatMap((g) => g.rows), ...unplaced];
  return {
    generations,
    unplaced,
    ready: all.filter((r) => r.action !== 'error').length,
    problems: all.filter((r) => r.action === 'error').length,
  };
}

/** The template: headings and one example row (an example, not a real person). */
export const TEMPLATE_LINES = [
  IMPORT_COLUMNS.join(','),
  '29,,2026/2027,President,Firstname Lastname,SUCF,firstname-lastname.jpg',
];
