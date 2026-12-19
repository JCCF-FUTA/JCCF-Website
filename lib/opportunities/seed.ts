/**
 * The opportunities seed file (data/opportunities-seed.csv) mapped onto public.opportunities. Pure.
 *
 * Columns: type, title, sponsor, official_link, reference_link, deadline, rolling, opens_on, usual_window,
 * levels, field_of_study, min_cgpa, amount, summary, eligibility_notes, open_to_futa, status_15_dec_2026, checked
 * Optional (19 Dec 2026 file, migration 0018): watch_mode, watch_query, watch_urls (separated by |),
 * documents_required, how_to_apply, key_requirements, requirements_source.
 *
 * Every row goes in as a draft (status 'suggested': not on the site). Rows not open to FUTA students are
 * reference only: never watched. The summaries are already in our own words.
 */
import { parseCsv } from '@/lib/content/fellowship-sheet';
import { dedupeKey } from '@/lib/scholarships/text';
import { parseLevels } from '@/lib/scholarships/watchlist';

export const SEED_COLUMNS = ['type', 'title', 'sponsor', 'official_link', 'reference_link', 'deadline', 'rolling', 'opens_on', 'usual_window', 'levels', 'field_of_study', 'min_cgpa', 'amount', 'summary', 'eligibility_notes', 'open_to_futa', 'status_15_dec_2026', 'checked'] as const;

export type SeedRow = {
  type: 'scholarship' | 'internship' | 'fellowship' | 'grant';
  title: string; sponsor: string | null; official_url: string | null; reference_link: string | null;
  deadline: string | null; rolling: boolean; opens_on: string | null; usual_window: string | null; levels: string[];
  fields: 'stem' | 'all' | null; field_of_study: string | null; min_cgpa: string | null; amount: string | null;
  summary: string | null; eligibility_notes: string | null; open_to_futa: 'Yes' | 'No' | 'Maybe' | null; checked_note: string | null;
  watch_enabled: boolean; watch_url: string | null; dedupe_key: string;
  /** Migration 0018 (left out when the file doesn't have these columns) */
  documents_required?: string | null; how_to_apply?: string | null; key_requirements?: string | null; requirements_source?: string | null;
  watch_mode?: 'official' | 'aggregator'; watch_query?: string | null; watch_urls?: string[];
};

/** The 0018 columns, set only when the file has them. */
export const EXTRA_COLUMNS = ['watch_mode', 'watch_query', 'watch_urls', 'documents_required', 'how_to_apply', 'key_requirements', 'requirements_source'] as const;
export const EXTRA_FIELDS = ['documents_required', 'how_to_apply', 'key_requirements', 'requirements_source', 'watch_mode', 'watch_query', 'watch_urls'] as const;

const url = (s: string) => (/^https?:\/\/\S+$/.test(s.trim()) ? s.trim().slice(0, 500) : null);
const date = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s.trim()) ? s.trim() : null);
const text = (s: string, max: number) => (s.trim() ? s.trim().slice(0, max) : null);

/** "All programmes", "All SIWES courses" → all; "STEM", "Engineering and science" → stem; anything else isn't guessed. */
export function fieldsOf(field: string): 'stem' | 'all' | null {
  const f = field.trim().toLowerCase();
  if (/^(all|any)\b/.test(f) && !/\(/.test(f)) return 'all';
  if (/^(stem|engineering( and science)?|science( and engineering)?|stem and health.*)$/.test(f) || f.startsWith('stem ')) return 'stem';
  return null;
}

export function mapSeedRow(r: Record<string, string>): { row: SeedRow | null; problem?: string } {
  const g = (k: string) => (r[k] ?? '').trim();
  const type = g('type').toLowerCase();
  if (!['scholarship', 'internship', 'fellowship', 'grant'].includes(type)) return { row: null, problem: `unknown type “${g('type')}”` };
  const title = g('title');
  if (!title) return { row: null, problem: 'no title' };
  const official = url(g('official_link'));
  const open = (['Yes', 'No', 'Maybe'] as const).find((x) => x.toLowerCase() === g('open_to_futa').toLowerCase()) ?? null;
  const note = [g('checked'), g('status_15_dec_2026') ? `Status on 15 Dec 2026: ${g('status_15_dec_2026')}` : ''].filter(Boolean).join(' · ');
  const has = (k: string) => Object.hasOwn(r, k);
  const aggregator = /^aggregator$/i.test(g('watch_mode'));
  const watchUrls = g('watch_urls').split('|').map((u) => url(u)).filter((u): u is string => !!u).slice(0, 5);
  return {
    row: {
      type: type as SeedRow['type'], title: title.slice(0, 200), sponsor: text(g('sponsor'), 200), official_url: official, reference_link: url(g('reference_link')),
      deadline: date(g('deadline')), rolling: /^yes$/i.test(g('rolling')), opens_on: date(g('opens_on')), usual_window: text(g('usual_window'), 120),
      levels: parseLevels(g('levels')), fields: fieldsOf(g('field_of_study')), field_of_study: text(g('field_of_study'), 200),
      min_cgpa: text(g('min_cgpa'), 120), amount: text(g('amount'), 200), summary: text(g('summary'), 700), eligibility_notes: text(g('eligibility_notes'), 700),
      open_to_futa: open, checked_note: note ? note.slice(0, 300) : null,
      // Not for FUTA students: reference only, never watched. No official link: nothing to watch yet,
      // unless the file says to watch it through opportunity sites (aggregator).
      watch_enabled: open !== 'No' && (!!official || (aggregator && watchUrls.length > 0)),
      watch_url: open === 'No' ? null : aggregator ? (watchUrls[0] ?? null) : official,
      dedupe_key: dedupeKey(title, official ?? url(g('reference_link'))),
      ...(has('watch_mode') ? {
        watch_mode: aggregator ? 'aggregator' as const : 'official' as const, watch_query: text(g('watch_query'), 120), watch_urls: watchUrls,
      } : {}),
      ...(has('documents_required') ? {
        documents_required: text(g('documents_required'), 1200), how_to_apply: text(g('how_to_apply'), 600),
        key_requirements: text(g('key_requirements'), 900), requirements_source: text(g('requirements_source'), 300),
      } : {}),
    },
  };
}

export function parseSeed(csv: string): { rows: SeedRow[]; problems: string[] } {
  const table = parseCsv(csv.replace(/^﻿/, '')).filter((r) => r.some((c) => c.trim()));
  if (!table.length) return { rows: [], problems: ['The file is empty.'] };
  const head = table[0].map((h) => h.trim().toLowerCase());
  const missing = SEED_COLUMNS.filter((c) => !head.includes(c));
  if (missing.length) return { rows: [], problems: [`Missing columns: ${missing.join(', ')}.`] };
  const rows: SeedRow[] = [];
  const problems: string[] = [];
  table.slice(1).forEach((cells, i) => {
    const rec = Object.fromEntries(head.map((h, j) => [h, cells[j] ?? '']));
    const { row, problem } = mapSeedRow(rec);
    if (row) rows.push(row); else problems.push(`Row ${i + 2}: ${problem}, skipped.`);
  });
  return { rows, problems };
}

/** The import's match: same type, same title (any case, spaces trimmed). */
export const seedKey = (type: string, title: string) => `${type.toLowerCase()}|${title.trim().toLowerCase()}`;

/** The fields the import sets on a draft that's already there (status and approval are never touched). */
export const SEED_FIELDS = ['sponsor', 'official_url', 'reference_link', 'deadline', 'rolling', 'opens_on', 'usual_window', 'levels', 'fields', 'field_of_study', 'min_cgpa', 'amount', 'summary', 'eligibility_notes', 'open_to_futa', 'checked_note', 'watch_enabled', 'watch_url'] as const;

/** What would change on an existing draft; empty when the file and the database agree. */
export function seedChanges(existing: Record<string, unknown>, row: SeedRow): Partial<SeedRow> {
  const out: Record<string, unknown> = {};
  const norm = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : Array.isArray(v) ? JSON.stringify([...v].sort()) : v == null ? null : typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v) ? v.slice(0, 10) : v);
  for (const k of SEED_FIELDS) if (norm(existing[k]) !== norm(row[k])) out[k] = row[k];
  return out as Partial<SeedRow>;
}
