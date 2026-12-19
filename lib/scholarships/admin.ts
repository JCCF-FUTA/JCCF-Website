/**
 * Backoffice rules for scholarships (SCHOLARSHIPS.md): checking the approve / add form, and reading the
 * Sources and Watchlist CSV files. Pure, so it is tested without a server.
 */
import { parseCsv } from '@/lib/content/fellowship-sheet';
import { TYPES, type OpportunityType } from './filter';
import { dedupeKey, sameSite } from './text';
import { deriveAliases, parseLevels, parseOpeningMonths } from './watchlist';

export const LEVELS = ['100L', '200L', '300L', '400L', '500L', 'Any'] as const;
export const FIELDS = [{ value: 'stem', label: 'STEM' }, { value: 'all', label: 'All programmes' }] as const;

export type OpportunityInput = {
  type: string; title: string; sponsor: string; official_url: string; found_at_url: string; deadline: string; rolling: boolean;
  opens_on: string; levels: string[]; fields: string; min_cgpa: string; amount: string; summary: string; eligibility_notes: string;
  key_requirements: string; documents_required: string; how_to_apply: string;
  confirm_same_site: boolean; confirm_past: boolean;
};
export type OpportunityRow = {
  type: OpportunityType; title: string; sponsor: string | null; official_url: string; deadline: string | null; rolling: boolean; opens_on: string | null;
  levels: string[]; fields: 'stem' | 'all' | null; min_cgpa: string | null; amount: string | null; summary: string; eligibility_notes: string | null;
  /** Migration 0018's columns: left out of the write when they aren't in yet (see REQUIREMENT_FIELDS). */
  key_requirements: string | null; documents_required: string | null; how_to_apply: string | null;
};
export const REQUIREMENT_FIELDS = ['key_requirements', 'documents_required', 'how_to_apply'] as const;
export type Checked = { row: OpportunityRow | null; errors: string[]; sameSiteWarning: boolean; pastWarning: boolean };

const isUrl = (s: string) => { try { return /^https?:$/.test(new URL(s).protocol); } catch { return false; } };
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
/** Sentences in our summary: ". ", "! " or "? " (or the end) after a word. */
export const sentenceCount = (s: string) => s.trim().split(/(?<=[.!?])\s+(?=\S)/).filter((x) => /\p{L}/u.test(x)).length;
const opt = (s: string, max: number) => (s.trim() ? s.trim().slice(0, max) : null);

export function formInput(form: FormData): OpportunityInput {
  const g = (k: string) => String(form.get(k) ?? '').trim();
  return {
    type: g('type'), title: g('title'), sponsor: g('sponsor'), official_url: g('official_url'), found_at_url: g('found_at_url'),
    deadline: g('deadline'), rolling: form.get('rolling') === 'on', opens_on: g('opens_on'),
    levels: form.getAll('levels').map(String).filter((l) => (LEVELS as readonly string[]).includes(l)),
    fields: g('fields'), min_cgpa: g('min_cgpa'), amount: g('amount'), summary: g('summary'), eligibility_notes: g('eligibility_notes'),
    key_requirements: g('key_requirements'), documents_required: g('documents_required'), how_to_apply: g('how_to_apply'),
    confirm_same_site: form.get('confirm_same_site') === 'on', confirm_past: form.get('confirm_past') === 'on',
  };
}

/**
 * Approve or add: type, official link, deadline (or "Rolling"), levels and our own 2–3 sentence summary
 * are required. Two warnings must be confirmed: the official link is on the same site as where it was
 * found ("Is this the sponsor's own site?"), and a deadline that has already passed.
 */
export function checkOpportunity(i: OpportunityInput, today: string): Checked {
  const errors: string[] = [];
  if (!(TYPES as string[]).includes(i.type)) errors.push('Choose the type.');
  if (!i.title) errors.push('Give it a title.');
  if (!i.official_url) errors.push('Add the official link: the sponsor’s own page for applying.');
  else if (!isUrl(i.official_url)) errors.push('The official link isn’t a web address (it should start with https://).');
  if (!i.rolling && !i.deadline) errors.push('Add the deadline, or tick “Rolling” if there isn’t one.');
  if (!i.rolling && i.deadline && !isDate(i.deadline)) errors.push('The deadline isn’t a date.');
  if (i.opens_on && !isDate(i.opens_on)) errors.push('The opening date isn’t a date.');
  if (!i.levels.length) errors.push('Tick at least one level (or Any).');
  if (!i.summary) errors.push('Write a short summary in your own words (2 or 3 sentences).');
  else {
    const n = sentenceCount(i.summary);
    if (n < 2 || n > 3) errors.push(`The summary should be 2 or 3 sentences in your own words (it has ${n}).`);
    if (i.summary.length > 700) errors.push('The summary is too long: keep it under 700 characters.');
  }
  if (i.fields && i.fields !== 'stem' && i.fields !== 'all') errors.push('Choose STEM or All programmes for the field.');
  const sameSiteWarning = !!i.official_url && !!i.found_at_url && sameSite(i.official_url, i.found_at_url);
  if (sameSiteWarning && !i.confirm_same_site) errors.push('The official link is on the same website it was found on. Is this the sponsor’s own site? If it is, tick “Yes, this is the sponsor’s own site”.');
  const pastWarning = !i.rolling && isDate(i.deadline) && i.deadline < today;
  if (pastWarning && !i.confirm_past) errors.push('That deadline has already passed, so it won’t show on the site. Tick “Save anyway” to keep it.');
  if (errors.length) return { row: null, errors, sameSiteWarning, pastWarning };
  return {
    row: {
      type: i.type as OpportunityType, title: i.title.slice(0, 200), sponsor: opt(i.sponsor, 200), official_url: i.official_url,
      deadline: i.rolling ? null : i.deadline, rolling: i.rolling, opens_on: i.opens_on || null, levels: i.levels.includes('Any') ? ['Any'] : i.levels,
      fields: (i.fields || null) as 'stem' | 'all' | null, min_cgpa: opt(i.min_cgpa, 120), amount: opt(i.amount, 200),
      summary: i.summary.trim(), eligibility_notes: opt(i.eligibility_notes, 700),
      key_requirements: opt(i.key_requirements ?? '', 900), documents_required: opt(i.documents_required ?? '', 1200), how_to_apply: opt(i.how_to_apply ?? '', 600),
    },
    errors, sameSiteWarning, pastWarning,
  };
}

/** A manually added opportunity's dedupe key: its official link and title. */
export const manualKey = (row: Pick<OpportunityRow, 'title' | 'official_url'>) => dedupeKey(row.title, row.official_url);

// ───── CSV ─────

const WATCH_COLUMNS = ['name', 'fields', 'levels', 'min_cgpa', 'usual_opening', 'amount', 'other_requirements', 'source'] as const;
export type WatchRow = { name: string; fields: string | null; levels: string[]; min_cgpa: string | null; usual_opening: string | null; opening_months: number[]; amount: string | null; other_requirements: string | null; source: string | null; aliases: string[] };

const header = (cells: string[]) => cells.map((c) => c.replace(/^﻿/, '').trim().toLowerCase().replace(/[\s-]+/g, '_'));

/** The watchlist CSV: exactly name, fields, levels, min_cgpa, usual_opening, amount, other_requirements, source. */
export function parseWatchlistCsv(text: string): { rows: WatchRow[]; errors: string[] } {
  const table = parseCsv(text.replace(/^﻿/, '')).filter((r) => r.some((c) => c.trim()));
  if (!table.length) return { rows: [], errors: ['The file is empty.'] };
  const head = header(table[0]);
  const missing = WATCH_COLUMNS.filter((c) => !head.includes(c));
  if (missing.length) return { rows: [], errors: [`The first row must name the columns: ${WATCH_COLUMNS.join(', ')}. Missing: ${missing.join(', ')}.`] };
  const at = (r: string[], c: (typeof WATCH_COLUMNS)[number]) => (r[head.indexOf(c)] ?? '').trim();
  const rows: WatchRow[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  table.slice(1).forEach((r, i) => {
    const name = at(r, 'name');
    if (!name) { errors.push(`Row ${i + 2}: no name, skipped.`); return; }
    if (seen.has(name.toLowerCase())) { errors.push(`Row ${i + 2}: “${name}” is in the file twice; the first is used.`); return; }
    seen.add(name.toLowerCase());
    const usual = at(r, 'usual_opening');
    rows.push({
      name: name.slice(0, 200), fields: at(r, 'fields').slice(0, 200) || null, levels: parseLevels(at(r, 'levels')), min_cgpa: at(r, 'min_cgpa').slice(0, 120) || null,
      usual_opening: usual.slice(0, 60) || null, opening_months: parseOpeningMonths(usual), amount: at(r, 'amount').slice(0, 200) || null,
      other_requirements: at(r, 'other_requirements').slice(0, 500) || null, source: at(r, 'source').slice(0, 200) || null, aliases: deriveAliases(name),
    });
  });
  return { rows, errors };
}

const SOURCE_COLUMNS = ['name', 'url', 'kind', 'active', 'check_every_days', 'notes'] as const;
export type SourceRow = { name: string; url: string; kind: 'rss' | 'page'; active: boolean; check_every_days: number; notes: string | null };
export const SOURCE_CSV_HEADER = SOURCE_COLUMNS;
export const WATCH_CSV_HEADER = WATCH_COLUMNS;

/** The sources CSV: name, url, kind (rss or page), active (yes/no), check_every_days, notes. Only name and url are needed. */
export function parseSourcesCsv(text: string): { rows: SourceRow[]; errors: string[] } {
  const table = parseCsv(text.replace(/^﻿/, '')).filter((r) => r.some((c) => c.trim()));
  if (!table.length) return { rows: [], errors: ['The file is empty.'] };
  const head = header(table[0]);
  if (!head.includes('name') || !head.includes('url')) return { rows: [], errors: [`The first row must name the columns: ${SOURCE_COLUMNS.join(', ')} (name and url are needed).`] };
  const at = (r: string[], c: string) => (head.includes(c) ? (r[head.indexOf(c)] ?? '').trim() : '');
  const rows: SourceRow[] = [];
  const errors: string[] = [];
  table.slice(1).forEach((r, i) => {
    const name = at(r, 'name');
    const url = at(r, 'url');
    if (!name || !isUrl(url)) { errors.push(`Row ${i + 2}: needs a name and a web address; skipped.`); return; }
    const every = Number(at(r, 'check_every_days') || 1);
    rows.push({
      name: name.slice(0, 120), url: url.slice(0, 500), kind: /rss|feed|atom|xml/i.test(at(r, 'kind')) ? 'rss' : 'page',
      active: !/^(no|false|0|off)$/i.test(at(r, 'active')), check_every_days: Number.isInteger(every) && every >= 1 && every <= 30 ? every : 1,
      notes: at(r, 'notes').slice(0, 1000) || null,
    });
  });
  return { rows, errors };
}
