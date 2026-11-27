import 'server-only';
import fs from 'node:fs';
import path from 'node:path';
import { FELLOWSHIPS as REGISTERED } from './seed';
import { parseCsv, slugify, tableToRows, validateRow } from './fellowship-sheet';
import type { Fellowship, Meeting } from '../types';

/**
 * The local fellowship "database": content/fellowships.csv, one row per fellowship.
 * Used while Sanity is not connected. The same file can later be uploaded at /studio/import.
 *
 * - Rows are matched to the registered fellowships (lib/content/seed.ts) by short_name, then name.
 *   A row that matches none is added as a new fellowship.
 * - A row with meetings or a venue filled in counts as confirmed: its schedule replaces the
 *   placeholder one and the "not yet confirmed" note disappears. Empty cells never wipe anything.
 * - A bad cell (e.g. an unknown day) is skipped with a warning in the dev/build terminal; the rest
 *   of the row still loads.
 */
const SHEET = path.join(process.cwd(), 'content', 'fellowships.csv');
const PUBLIC_DIR = path.join(process.cwd(), 'public');

let memo: { mtime: number; list: Fellowship[] } | null = null;

export function localFellowships(): Fellowship[] {
  let mtime: number;
  try {
    mtime = fs.statSync(SHEET).mtimeMs;
  } catch {
    return REGISTERED; // no sheet: placeholders only
  }
  if (memo?.mtime === mtime) return memo.list;
  memo = { mtime, list: load() };
  return memo.list;
}

function load(): Fellowship[] {
  const { rows } = tableToRows(parseCsv(fs.readFileSync(SHEET, 'utf8')));
  const list = REGISTERED.map((f) => ({ ...f }));
  const warnings: string[] = [];
  const canCheckFiles = fs.existsSync(PUBLIC_DIR); // /public isn't bundled into serverless functions

  for (const { row, values } of rows) {
    const { doc, errors } = validateRow(values);
    if (!doc.name) continue; // blank row
    errors.forEach((e) => warnings.push(`row ${row} (${doc.shortName ?? doc.name}): ${e}`));

    const key = (s?: string) => s?.trim().toLowerCase();
    let f = list.find((x) => (doc.shortName && key(x.shortName) === key(doc.shortName)) || key(x.name) === key(doc.name));
    if (!f) {
      f = { slug: slugify(doc.shortName || doc.name), name: doc.name, type: 'fellowship', meetings: [], meetingDays: [], status: 'active' };
      list.push(f);
    }

    const { meetings, venue, ...rest } = doc;
    Object.assign(f, rest);
    if (meetings.length || venue) {
      f.meetings = meetings as Meeting[];
      f.venue = venue;
      f.placeholder = false;
    }

    const logo = values.logo_url;
    if (logo) {
      if (!logo.startsWith('/')) {
        warnings.push(`row ${row} (${f.shortName ?? f.name}): put the logo file in public/fellowships/ and write its path, e.g. /fellowships/${f.slug}.webp`);
      } else if (canCheckFiles && !fs.existsSync(path.join(PUBLIC_DIR, logo))) {
        warnings.push(`row ${row} (${f.shortName ?? f.name}): logo file not found: public${logo}`);
      } else {
        f.logo = { url: logo, alt: `${f.name} logo` };
      }
    }
  }

  if (warnings.length) console.warn(`[content/fellowships.csv] ${warnings.length} problem(s):\n  ${warnings.join('\n  ')}`);
  return list.sort((a, b) => a.name.localeCompare(b.name));
}
