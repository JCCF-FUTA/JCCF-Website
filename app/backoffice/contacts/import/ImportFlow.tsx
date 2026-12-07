'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { cn } from '@/lib/cn';
import { csvRow } from '@/lib/csv';
import { parseCsv } from '@/lib/content/fellowship-sheet';
import { Icon } from '@/components/ui/Icon';
import { formatBirthday } from '@/lib/contacts/birthday';
import { checkRow, findList, headerField, IMPORT_COLUMNS, lookupKey, matchKey, readTable, TEMPLATE_ROWS, withLookup, type CheckedRow, type Found, type ImportField, type ImportValues, type ListRef } from '@/lib/contacts/import';
import { StatusPill } from '../../ui';
import { field } from '../Fields';
import type { ImportResult } from '@/lib/contacts/import-run';
import { commitImport, findMatches } from './actions';

/** match: the person this row updates. dupe: no email or phone, but someone in contacts has this name. */
type Row = { row: number; values: ImportValues; skip: boolean; match: Found; dupe: Found };
const PAGE = 100;
const MAX_BYTES = 5 * 1024 * 1024;

/** Cells from Excel: dates as YYYY-MM-DD, a phone saved as a number gets its leading 0 back. */
function cellText(v: unknown, f: ImportField | null) {
  if (v == null) return '';
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? '' : v.toISOString().slice(0, 10);
  if (typeof v === 'number' && f === 'phone' && /^[789]\d{9}$/.test(String(v))) return `0${v}`;
  return String(v);
}

async function readFile(file: File): Promise<string[][]> {
  if (/\.csv$/i.test(file.name)) return parseCsv(await file.text());
  const { readSheet } = await import('read-excel-file/browser');
  const data = (await readSheet(file)) as unknown[][];
  const fields = (data[0] ?? []).map((h) => headerField(String(h ?? '')));
  return data.map((cells, i) => cells.map((c, j) => (i === 0 ? String(c ?? '') : cellText(c, fields[j] ?? null))));
}

function downloadTemplate() {
  const url = URL.createObjectURL(new Blob(['﻿' + TEMPLATE_ROWS.map((r) => csvRow(r)).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: 'jccf-contacts-template.csv' });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const LABELS: Record<ImportField, string> = {
  full_name: 'Full name', email: 'Email', phone: 'Phone', list: 'List', position: 'Position', fellowship: 'Fellowship',
  session: 'Session', birthday_day: 'Birthday day', birthday_month: 'Birthday month', birthday: 'Birthday (date)',
};

/** Upload → preview (fix or skip rows) → confirm → summary. */
export function ImportFlow({ lists }: { lists: ListRef[] }) {
  const [filename, setFilename] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [readError, setReadError] = useState('');
  const [defaultList, setDefaultList] = useState('');
  const [mode, setMode] = useState<'update' | 'skip'>('update');
  const [consent, setConsent] = useState(false);
  const [onlyProblems, setOnlyProblems] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [editing, setEditing] = useState<number | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [reading, setReading] = useState(false);
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  const fallback = useMemo(() => (defaultList ? findList(defaultList, lists) : null), [defaultList, lists]);
  const checked = useMemo(() => (rows ?? []).map((r) => checkRow(r.values, lists, fallback)), [rows, lists, fallback]);
  const status = (i: number): 'error' | 'skip' | 'dupe' | 'update' | 'new' => {
    const r = rows![i];
    if (r.skip) return r.dupe ? 'dupe' : 'skip';
    if (checked[i].errors.length) return 'error';
    if (r.match) return mode === 'skip' ? 'skip' : 'update';
    return 'new';
  };
  // Rows for the same person (same email, or same name and phone) become one person on import.
  const sameAs = useMemo(() => {
    const first = new Map<string, number>();
    return checked.map((c, i) => {
      const k = c.contact ? matchKey(c.contact) : null;
      if (!k) return null;
      if (!first.has(k)) { first.set(k, rows![i].row); return null; }
      return first.get(k)!;
    });
  }, [checked, rows]);
  const counts = useMemo(() => {
    const c = { new: 0, update: 0, error: 0, skip: 0, dupe: 0, matched: 0 };
    (rows ?? []).forEach((r, i) => { c[status(i)]++; if (r.match && !r.skip) c.matched++; });
    return c;
  }, [rows, checked, mode]);

  /** Look up who each row would update, or may duplicate (all rows, or the given ones after an edit). */
  async function match(list: Row[], only?: number[]) {
    const idx = only ?? list.map((_, i) => i);
    const keys = idx.map((i) => lookupKey(list[i].values, checkRow(list[i].values, lists, fallback).contact));
    const res = await findMatches(keys);
    if (!res.ok) { setReadError(res.error); return list; }
    const next = [...list];
    idx.forEach((i, j) => { next[i] = withLookup(next[i], keys[j], res.matches[j]); });
    return next;
  }

  async function onFile(file: File | undefined) {
    setReadError(''); setRows(null); setResult(null); setConsent(false); setEditing(null); setShown(PAGE);
    if (!file) return;
    setFilename(file.name);
    if (!/\.(xlsx|csv)$/i.test(file.name)) { setReadError('Choose an .xlsx or .csv file.'); return; }
    if (file.size > MAX_BYTES) { setReadError('That file is over 5 MB. Split it into smaller files.'); return; }
    setReading(true);
    try {
      const { rows: read, missing, tooMany } = readTable(await readFile(file));
      if (missing.length) { setReadError('The first row needs a “full_name” column. Download the template to see the headings.'); return; }
      if (!read.length) { setReadError('The file has headings but no people.'); return; }
      if (tooMany) setReadError(`Only the first ${read.length} rows are shown. Import the rest as a second file.`);
      setRows(await match(read.map((r) => ({ ...r, skip: false, match: null, dupe: null }))));
    } catch {
      setReadError('That file couldn’t be read. Save it as .xlsx or .csv (UTF-8) and try again.');
    } finally {
      setReading(false);
    }
  }

  // A different "rows without a list" choice can change which rows are valid, so matches are refreshed.
  useEffect(() => { if (rows) void match(rows).then(setRows); }, [fallback]);

  async function saveEdit(i: number, values: ImportValues) {
    const next = rows!.map((r, j) => (j === i ? { ...r, values, skip: false } : r));
    setEditing(null);
    setRows(await match(next, [i]));
  }

  const blocking = counts.error;
  const toImport = counts.new + counts.update;
  function onImport() {
    if (!rows || blocking || !consent || !toImport) return;
    start(async () => {
      const res = await commitImport({ filename, mode, consent, defaultList: fallback?.slug ?? null, rows: rows.map(({ row, values, skip }) => ({ row, values, skip })) });
      setResult(res);
      if (res.ok) { setRows(null); if (fileRef.current) fileRef.current.value = ''; window.scrollTo({ top: 0 }); }
    });
  }

  if (result?.ok) {
    return (
      <section aria-labelledby="done-title" className="flex flex-col gap-4 rounded-2xl border border-outline-variant bg-surface p-5 medium:p-6">
        <h2 id="done-title" className="flex items-center gap-2 text-title-lg font-semibold"><Icon name="check_circle" size={24} className="text-[#0b5a28]" /> Import finished</h2>
        <dl className="grid grid-cols-3 gap-4">
          {([['Created', result.created], ['Updated', result.updated], ['Skipped', result.skipped]] as const).map(([k, v]) => (
            <div key={k} className="flex flex-col rounded-xl bg-surface-container p-4">
              <dt className="text-body-md text-on-surface-variant">{k}</dt>
              <dd className="text-headline-sm font-semibold tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="text-body-md">
          {result.entries} list {result.entries === 1 ? 'entry' : 'entries'} added{result.already ? `; ${result.already} ${result.already === 1 ? 'was' : 'were'} already there` : ''}.
          {' '}Created and updated count people; skipped counts rows.
        </p>
        {result.problems.length > 0 && (
          <ul className="flex flex-col gap-1 rounded-xl bg-tertiary-container p-4 text-body-md text-on-tertiary-container">
            {result.problems.map((p, i) => <li key={i}>{p.row ? `Row ${p.row}: ` : ''}{p.reason}</li>)}
          </ul>
        )}
        <div className="flex flex-wrap gap-2">
          <Link href="/backoffice/contacts" className="state-layer inline-flex h-11 items-center gap-1.5 rounded-full bg-primary px-5 text-label-lg font-semibold text-on-primary">See the lists</Link>
          <button type="button" onClick={() => setResult(null)} className="state-layer inline-flex h-11 items-center rounded-full px-4 text-label-lg font-semibold text-primary">Import another file</button>
        </div>
      </section>
    );
  }

  const visible = (rows ?? []).map((r, i) => ({ r, i })).filter(({ i }) => !onlyProblems || status(i) === 'error');

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="file-title" className="flex flex-col gap-4 rounded-2xl border border-outline-variant bg-surface p-5 medium:p-6">
        <h2 id="file-title" className="text-title-md font-semibold">1. Choose the file</h2>
        <p className="text-body-md text-on-surface-variant">
          An .xlsx or .csv file with a heading row. Columns (any order, any case): {IMPORT_COLUMNS.join(', ')}. Instead of birthday_day and birthday_month you can use one
          “birthday” column with a date; the year is thrown away. Months can be 3, March or Mar. “list” is the list’s name, e.g. Alumni or School Officials.
          People already in contacts are found by email, or by name and phone when there’s no email. A row with neither is marked
          a possible duplicate when someone in contacts has the same name.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={downloadTemplate} className="state-layer inline-flex h-11 items-center gap-1.5 rounded-full border border-outline-variant bg-surface px-5 text-label-lg font-semibold">
            <Icon name="download" size={20} /> Download the template
          </button>
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="text-label-lg font-semibold">Spreadsheet</span>
          <input ref={fileRef} type="file" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" onChange={(e) => onFile(e.target.files?.[0])}
            className="text-body-md file:mr-3 file:h-10 file:rounded-full file:border-0 file:bg-primary-container file:px-4 file:font-semibold file:text-on-primary-container" />
        </label>
        {reading && <p role="status" className="flex items-center gap-2 text-body-md"><Icon name="progress_activity" size={20} className="animate-spin" /> Reading the file…</p>}
        {readError && <p role="alert" className="text-body-md text-error">{readError}</p>}
        {result && !result.ok && <p role="alert" className="text-body-md text-error">{result.error}</p>}
      </section>

      {rows && (
        <section aria-labelledby="check-title" className="flex flex-col gap-4 rounded-2xl border border-outline-variant bg-surface p-5 medium:p-6">
          <h2 id="check-title" className="text-title-md font-semibold">2. Check the rows</h2>
          <p className="flex flex-wrap gap-2 text-body-md" aria-live="polite">
            <StatusPill tone="ok">{counts.new} new</StatusPill>
            <StatusPill tone="neutral">{counts.update} will update</StatusPill>
            <StatusPill tone="warn">{counts.error} with problems</StatusPill>
            <StatusPill tone="off">{counts.skip} skipped</StatusPill>
            {counts.dupe > 0 && <StatusPill tone="warn">{counts.dupe} possible {counts.dupe === 1 ? 'duplicate' : 'duplicates'}, skipped</StatusPill>}
          </p>
          {rows.some((r) => r.dupe) && (
            <p className="text-body-md text-on-surface-variant">
              A possible duplicate has no email and no phone, and someone in contacts already has that name. It’s skipped unless you choose “Import anyway”, which adds a new person.
            </p>
          )}

          <label className="flex flex-col gap-1.5 medium:max-w-md">
            <span className="text-label-lg font-semibold">Rows with no list go on <span className="font-normal text-on-surface-variant">(optional)</span></span>
            <select value={defaultList} onChange={(e) => setDefaultList(e.target.value)} className={field}>
              <option value="">Nowhere: they need a list</option>
              {lists.map((l) => <option key={l.id} value={l.slug}>{l.name}</option>)}
            </select>
          </label>

          {counts.matched > 0 && (
            <fieldset className="flex flex-col gap-1 rounded-xl bg-surface-container p-4">
              <legend className="sr-only">People already in contacts</legend>
              <p className="text-body-md font-semibold">{counts.matched} {counts.matched === 1 ? 'row matches someone' : 'rows match people'} already in contacts (same email, or same name and phone).</p>
              <label className="flex min-h-12 items-center gap-3 text-body-md">
                <input type="radio" name="mode" checked={mode === 'update'} onChange={() => setMode('update')} className="size-5 accent-primary" />
                Update them: fill in what the file has and add them to the list (empty cells change nothing)
              </label>
              <label className="flex min-h-12 items-center gap-3 text-body-md">
                <input type="radio" name="mode" checked={mode === 'skip'} onChange={() => setMode('skip')} className="size-5 accent-primary" />
                Skip them: leave those rows out
              </label>
            </fieldset>
          )}

          {counts.error > 0 && (
            <label className="flex min-h-12 items-center gap-3 text-body-md">
              <input type="checkbox" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} className="size-5 accent-primary" />
              Show only rows with problems ({counts.error})
            </label>
          )}

          <ul className="flex flex-col divide-y divide-outline-variant rounded-xl border border-outline-variant">
            {visible.slice(0, shown).map(({ r, i }) => (
              <PreviewRow key={r.row} r={r} st={status(i)} c={checked[i]} sameAs={sameAs[i]}
                editing={editing === i} onEdit={() => setEditing(i)} onCancel={() => setEditing(null)} onSave={(v) => saveEdit(i, v)}
                onSkip={(skip) => setRows((all) => all && all.map((x, j) => (j === i ? { ...x, skip } : x)))} />
            ))}
          </ul>
          {visible.length > shown && (
            <button type="button" onClick={() => setShown((n) => n + PAGE)} className="state-layer inline-flex h-10 items-center self-start rounded-full border border-outline-variant px-4 text-label-lg font-semibold">
              Show {Math.min(PAGE, visible.length - shown)} more of {visible.length - shown}
            </button>
          )}
        </section>
      )}

      {rows && (
        <section aria-labelledby="go-title" className="flex flex-col gap-4 rounded-2xl border border-outline-variant bg-surface p-5 medium:p-6">
          <h2 id="go-title" className="text-title-md font-semibold">3. Import</h2>
          <label className="flex min-h-12 items-start gap-3 text-body-md">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-primary" />
            <span className="font-semibold">Everyone in this file knows JCCF FUTA will contact them by email.</span>
          </label>
          {blocking > 0 && <p className="text-body-md text-error">Fix or skip the {blocking} {blocking === 1 ? 'row' : 'rows'} with problems first.</p>}
          <button type="button" onClick={onImport} disabled={pending || !!blocking || !consent || !toImport}
            className="state-layer inline-flex h-11 items-center gap-1.5 self-start rounded-full bg-primary px-5 text-label-lg font-semibold text-on-primary disabled:opacity-50">
            <Icon name={pending ? 'progress_activity' : 'upload'} size={20} className={pending ? 'animate-spin' : undefined} />
            {pending ? 'Importing…' : `Import ${toImport} ${toImport === 1 ? 'row' : 'rows'}`}
          </button>
        </section>
      )}
    </div>
  );
}

const TONE = { new: 'ok', update: 'neutral', error: 'warn', skip: 'off', dupe: 'warn' } as const;
const LABEL = { new: 'New', update: 'Will update', error: 'Problem', skip: 'Skipped', dupe: 'Possible duplicate' } as const;

function PreviewRow({ r, st, c, sameAs, editing, onEdit, onCancel, onSave, onSkip }: {
  r: Row; st: keyof typeof TONE; c: CheckedRow; sameAs: number | null; editing: boolean;
  onEdit: () => void; onCancel: () => void; onSave: (v: ImportValues) => void; onSkip: (skip: boolean) => void;
}) {
  const v = r.values;
  const errors = c.errors;
  const typed = v.birthday_day || v.birthday_month ? `${v.birthday_day ?? ''} ${v.birthday_month ?? ''}`.trim() : v.birthday ?? '';
  const birthday = typed && `birthday ${formatBirthday(...bdParts(v)) || typed}`;
  return (
    <li className={cn('flex flex-col gap-2 p-3', st === 'skip' && 'opacity-70')}>
      <div className="flex flex-col gap-2 medium:flex-row medium:items-start medium:gap-4">
        <span className="flex shrink-0 items-center gap-2 whitespace-nowrap medium:w-52 text-body-sm text-on-surface-variant">Row {r.row} <StatusPill tone={TONE[st]}>{LABEL[st]}</StatusPill></span>
        <div className="flex min-w-0 flex-1 flex-col text-body-md">
          <span className="font-semibold">{v.full_name || <span className="font-normal text-on-surface-variant">(no name)</span>}{r.match ? <span className="font-normal text-on-surface-variant"> · matches {r.match.name}</span>
            : r.dupe ? <span className="font-normal text-on-surface-variant"> · same name as {r.dupe.name} in contacts{r.skip ? '' : ', added as a new person'}</span>
            : sameAs && <span className="font-normal text-on-surface-variant"> · same person as row {sameAs}</span>}</span>
          <span className="break-words text-on-surface-variant">{[v.email, v.phone, v.fellowship].filter(Boolean).join(' · ')}</span>
          <span>{[c.list?.name ?? v.list, c.position, c.session, birthday].filter(Boolean).join(' · ')}</span>
          {errors.length > 0 && !r.skip && <span role="note" className="text-error">{errors.join('. ')}.</span>}
        </div>
        {!editing && (
          <div className="flex shrink-0 gap-1">
            {st === 'error' && <button type="button" onClick={onEdit} className="state-layer inline-flex h-10 items-center gap-1 rounded-full px-3 text-label-lg font-semibold text-primary"><Icon name="edit" size={20} /> Fix<span className="sr-only"> row {r.row}</span></button>}
            <button type="button" onClick={() => onSkip(!r.skip)} className="state-layer inline-flex h-10 items-center whitespace-nowrap rounded-full px-3 text-label-lg font-semibold text-primary">{r.skip ? (r.dupe ? 'Import anyway' : 'Include') : 'Skip'}<span className="sr-only"> row {r.row}</span></button>
          </div>
        )}
      </div>
      {editing && <RowEditor values={v} onSave={onSave} onCancel={onCancel} />}
    </li>
  );
}

/** Day and month for the preview line, from either birthday format (display only; checkRow decides validity). */
function bdParts(v: ImportValues): [number | null, number | null] {
  const c = checkRow({ ...v, list: 'x' }, [{ id: 'x', slug: 'x', name: 'x' }], null).contact;
  return [c?.birthday_day ?? null, c?.birthday_month ?? null];
}

function RowEditor({ values, onSave, onCancel }: { values: ImportValues; onSave: (v: ImportValues) => void; onCancel: () => void }) {
  const [v, setV] = useState<ImportValues>(values);
  const fields: ImportField[] = values.birthday && !values.birthday_day && !values.birthday_month
    ? ['full_name', 'email', 'phone', 'list', 'position', 'fellowship', 'session', 'birthday']
    : [...IMPORT_COLUMNS];
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave(v); }} className="grid gap-3 rounded-xl bg-surface-container p-3 medium:grid-cols-3">
      {fields.map((f) => (
        <label key={f} className="flex flex-col gap-1 text-label-lg font-semibold">
          {LABELS[f]}
          <input value={v[f] ?? ''} onChange={(e) => setV({ ...v, [f]: e.target.value })} autoComplete="off" className={field} />
        </label>
      ))}
      <div className="flex gap-2 medium:col-span-3">
        <button className="state-layer inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-label-lg font-semibold text-on-primary"><Icon name="check" size={20} /> Save row</button>
        <button type="button" onClick={onCancel} className="state-layer inline-flex h-10 items-center rounded-full px-4 text-label-lg font-semibold text-primary">Cancel</button>
      </div>
    </form>
  );
}
