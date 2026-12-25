'use client';

import Link from 'next/link';
import { useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { csvRow } from '@/lib/csv';
import { parseCsv } from '@/lib/content/fellowship-sheet';
import { Icon } from '@/components/ui/Icon';
import { HOUSEHOLD } from '@/lib/lists/catalog';
import {
  clashSentence, fieldsFor, lookupKeys, matchHeadings, NO_DECISIONS, plan, readRows, template,
  type Choice, type Context, type Decisions, type Facts, type Field, type InRow, type PlanRow, type Unmatched,
} from '@/lib/lists/import';
import type { ImportResult } from '@/lib/lists/import-run';
import type { ListRule } from '@/lib/lists/rules';
import { workbook, XLSX_TYPE } from '@/lib/xlsx';
import { photoTicket, savePhoto } from '../../list-actions';
import { field } from '../../Fields';
import { importLookups, importRows } from './actions';

const MAX_FILE = 5 * 1024 * 1024;
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const STEPS = ['Upload', 'Check columns', 'Review', 'Done'];
const OFFLINE = 'That didn’t reach the server. Check your connection and try again.';
const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;
const rowsWord = (n: number) => `${n} ${n === 1 ? 'row' : 'rows'}`;
const first = (s: string) => s.split(/\s+/)[0] || s;
const base = (name: string) => name.split(/[\\/]/).pop()!.trim().toLowerCase();

const LABELS: Record<Field, string> = {
  full_name: 'Full name', email: 'Email', phone: 'Phone', fellowship: 'Fellowship', session: 'Session', generation: 'Generation number', generation_name: 'Generation name',
  office: 'Office', unit: 'Unit', position: 'Position', position_held: 'Position held', title: 'Title', greeting_name: 'Name to greet them by', note: 'Note',
  birthday_day: 'Birthday day', birthday_month: 'Birthday month', birthday: 'Birthday (one column)', photo_file: 'Photo file name',
};
/** Columns a list's file must have (an inner list: any one of them). */
const REQUIRED: Record<string, (Field | Field[])[]> = {
  'committee-of-presidents': ['full_name', 'fellowship', 'session'],
  'committee-of-general-secretaries': ['full_name', 'fellowship', 'session'],
  'household-executives': ['full_name', 'office', ['session', 'generation']],
  'jccf-unit-assistants': ['full_name', 'unit', 'session'],
  alumni: ['full_name'],
  'school-officials': ['full_name', 'position'],
  'fathers-of-the-land': ['full_name'],
};

/** Excel cells as text: dates as YYYY-MM-DD, a phone saved as a number gets its leading 0 back. */
function cellText(v: unknown, f: Field | null) {
  if (v == null) return '';
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? '' : v.toISOString().slice(0, 10);
  if (typeof v === 'number' && f === 'phone' && /^[789]\d{9}$/.test(String(v))) return `0${v}`;
  return String(v);
}

async function readFile(file: File, slug: string): Promise<string[][]> {
  if (/\.csv$/i.test(file.name)) return parseCsv(await file.text());
  const { readSheet } = await import('read-excel-file/browser');
  const data = (await readSheet(file)) as unknown[][];
  const cols = matchHeadings((data[0] ?? []).map((h) => String(h ?? '')), slug);
  return data.map((cells, i) => cells.map((c, j) => (i === 0 ? String(c ?? '') : cellText(c, cols[j] ?? null))));
}

function download(name: string, body: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const chip = (on: boolean) => cn('state-layer inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-bo-pill border px-4 text-bo-nav font-semibold',
  on ? 'border-bo-ink bg-bo-brand-tint text-bo-ink' : 'border-bo-line');
const primary = 'state-layer inline-flex h-11 items-center gap-1.5 rounded-bo-pill bg-bo-ink px-5 text-bo-nav font-semibold text-bo-on-ink disabled:opacity-50';
const outlined = 'state-layer inline-flex h-11 items-center gap-1.5 rounded-bo-pill border border-bo-line bg-bo-surface px-5 text-bo-nav font-semibold disabled:opacity-50';
const small = 'state-layer inline-flex min-h-11 items-center rounded-bo-pill px-3 text-bo-nav font-semibold text-bo-brand-strong';

function Section({ title, count, tone, children, open = true }: { title: string; count: number; tone?: 'warn' | 'error'; children: React.ReactNode; open?: boolean }) {
  if (!count) return null;
  return (
    <details open={open} className={cn('group rounded-bo-xl border bg-bo-surface', tone === 'error' ? 'border-bo-danger' : tone === 'warn' ? 'border-bo-warning' : 'border-bo-line')}>
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-2 px-4 text-bo-body-strong font-semibold">
        {tone && <Icon name={tone === 'error' ? 'error' : 'help'} size={20} className={tone === 'error' ? 'text-bo-danger' : 'text-bo-warning'} />}
        {title} <span className="font-normal text-bo-ink-muted">({count})</span>
        <Icon name="keyboard_arrow_down" size={20} className="ml-auto transition-transform group-open:rotate-180" />
      </summary>
      <div className="flex flex-col gap-3 px-4 pb-4">{children}</div>
    </details>
  );
}

const Names = ({ rows }: { rows: PlanRow[] }) => (
  <ul className="flex flex-col divide-y divide-bo-line text-bo-body">
    {rows.map((r) => (
      <li key={r.row} className="flex flex-wrap gap-x-2 py-1.5">
        <span className="text-bo-ink-muted tabular-nums">Row {r.row}</span>
        <span className="font-semibold">{r.name}</span>
        {r.label && <span className="text-bo-ink-muted">· {r.label}</span>}
        {r.generation != null && <span className="text-bo-ink-muted">· Generation {r.generation}{r.entry?.session ? ` · ${r.entry.session}` : ''}{r.generationName ? ` · ${r.generationName}` : ''}</span>}
        {r.who.kind === 'existing' && <span className="text-bo-ink-muted">· already in contacts</span>}
      </li>
    ))}
  </ul>
);

/**
 * Import a spreadsheet into one list, in four steps. Nothing is saved before step 4, and the server checks
 * every row again. Seats someone else holds are never replaced without the executive's choice.
 */
export function ImportWizard({ slug, listName, rule, ctx, photos }: { slug: string; listName: string; rule: ListRule; ctx: Context; photos: boolean }) {
  const [step, setStep] = useState(0);
  const [filename, setFilename] = useState('');
  const [table, setTable] = useState<string[][] | null>(null);
  const [readError, setReadError] = useState('');
  const [photoFiles, setPhotoFiles] = useState<File[]>([]);
  const [photoNote, setPhotoNote] = useState('');
  const [consent, setConsent] = useState(false);
  const [columns, setColumns] = useState<(Field | null)[]>([]);
  const [rows, setRows] = useState<InRow[]>([]);
  const [tooMany, setTooMany] = useState(false);
  const [facts, setFacts] = useState<Facts | null>(null);
  const [d, setD] = useState<Decisions>(NO_DECISIONS);
  const [drafts, setDrafts] = useState<Record<number, Record<string, string>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);
  const [uploads, setUploads] = useState<{ done: number; total: number; failed: string[] } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const allowed = fieldsFor(slug);
  const p = useMemo(() => (facts ? plan(ctx, slug, rows, facts, d) : null), [ctx, slug, rows, facts, d]);
  const by = (s: PlanRow['status']) => p?.rows.filter((r) => r.status === s) ?? [];
  const set = (patch: Partial<Decisions>) => setD((x) => ({ ...x, ...patch }));

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setReadError(''); setTable(null);
    if (!file) return;
    if (!/\.(xlsx|csv)$/i.test(file.name)) { setReadError('Choose an Excel (.xlsx) or CSV file.'); return; }
    if (file.size > MAX_FILE) { setReadError('That file is over 5 MB. Split it into smaller files.'); return; }
    try {
      const t = await readFile(file, slug);
      if (t.length < 2) { setReadError('That file has no rows under the headings.'); return; }
      setTable(t);
      setFilename(file.name);
      setColumns(matchHeadings(t[0], slug));
    } catch {
      setReadError('That file couldn’t be read. Save it again as .xlsx or .csv and try again.');
    }
  }

  function onPhotos(e: React.ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])];
    const bad = files.filter((f) => !PHOTO_TYPES.includes(f.type) || f.size > MAX_FILE);
    setPhotoFiles(files.filter((f) => !bad.includes(f)));
    setPhotoNote(bad.length ? `Left out (not JPEG, PNG or WebP, or over 5 MB): ${bad.map((f) => f.name).join(', ')}` : '');
  }

  const missing = (REQUIRED[slug] ?? ['full_name']).filter((r) => (Array.isArray(r) ? !r.some((f) => columns.includes(f)) : !columns.includes(r)));

  async function lookUp(next: InRow[], edits: Decisions['edits']) {
    setBusy(true); setError('');
    const edited = next.map((r) => ({ row: r.row, values: { ...r.values, ...(edits[r.row] ?? {}) } }));
    const res = await importLookups(slug, lookupKeys(edited)).catch(() => ({ ok: false as const, error: OFFLINE }));
    setBusy(false);
    if (!res.ok) { setError(res.error); return false; }
    setFacts(res.facts);
    return true;
  }

  async function toReview() {
    const { rows: read, tooMany: over } = readRows(table!, columns);
    setRows(read); setTooMany(over); setD(NO_DECISIONS); setDrafts({});
    if (await lookUp(read, {})) setStep(2);
  }

  async function saveFix(r: PlanRow) {
    const edits = { ...d.edits, [r.row]: { ...(d.edits[r.row] ?? {}), ...(drafts[r.row] ?? {}) } };
    set({ edits });
    await lookUp(rows, edits);
  }

  async function runImport() {
    setBusy(true); setError('');
    const res = await importRows(slug, { filename, consent, rows, decisions: d }).catch(() => ({ ok: false as const, error: OFFLINE }));
    setBusy(false);
    if (!res.ok) { setError(res.error); return; }
    setResult(res);
    setStep(3);
    if (photos && photoFiles.length) void uploadPhotos(res.members);
  }

  /** After the import: each row's photo_file, matched by file name, goes to its new entry. */
  async function uploadPhotos(members: Record<number, string>) {
    const files = new Map(photoFiles.map((f) => [base(f.name), f]));
    const todo = (p?.rows ?? []).flatMap((r) => (r.photo && members[r.row] && files.get(base(r.photo)) ? [{ r, file: files.get(base(r.photo))!, id: members[r.row] }] : []));
    if (!todo.length) return;
    const failed: string[] = [];
    setUploads({ done: 0, total: todo.length, failed });
    for (const [i, t] of todo.entries()) {
      try {
        const ticket = await photoTicket(t.id);
        if (!ticket.ok) throw new Error(ticket.error);
        const body = new FormData();
        body.append('file', t.file);
        for (const [k, v] of Object.entries(ticket.fields)) body.append(k, v);
        const up = await fetch(ticket.url, { method: 'POST', body });
        const json = (await up.json().catch(() => ({}))) as { public_id?: string };
        if (!up.ok || !json.public_id) throw new Error('upload');
        const saved = await savePhoto(t.id, json.public_id);
        if (!saved.ok) throw new Error(saved.error);
      } catch {
        failed.push(`${t.r.name} (${t.file.name})`);
      }
      setUploads({ done: i + 1, total: todo.length, failed: [...failed] });
    }
  }

  function skippedCsv() {
    if (!result?.ok) return;
    const cols = (TEMPLATE_COLS(slug));
    const byRow = new Map(rows.map((r) => [r.row, r.values]));
    const lines = [['row', 'reason', ...cols].join(','), ...result.skipped.map((s) => csvRow([s.row, s.reason, ...cols.map((c) => byRow.get(s.row)?.[c] ?? '')]))];
    download(`JCCF-${listName.replace(/[^A-Za-z0-9]+/g, '-')}-skipped-rows.csv`, '﻿' + lines.join('\r\n'), 'text/csv;charset=utf-8');
  }

  const sessionsOpts = ctx.sessions.map((s) => ({ id: s.id, label: `${s.label} · ${s.generation_number}` }));
  const fellowshipOpts = [...ctx.fellowships, ...(rule.seatBy === 'fellowship' ? [HOUSEHOLD] : [])].map((f) => ({ id: f.id, label: f.short && f.short !== f.name ? `${f.short} · ${f.name}` : f.name }));
  const clashes = by('clash');
  const decided = Object.entries(d.clash).filter(([row]) => p?.rows.some((r) => r.row === Number(row) && r.holder));
  const lastChoice = decided.at(-1)?.[1];
  const twice = new Map<string, PlanRow[]>();
  for (const r of by('twice')) twice.set(r.seat!, [...(twice.get(r.seat!) ?? []), r]);
  const going = by('new').length + by('update').length;
  const missingPhotos = photos ? (p?.rows ?? []).filter((r) => r.photo && !['skipped', 'dupe'].includes(r.status) && !photoFiles.some((f) => base(f.name) === base(r.photo!))) : [];

  return (
    <div className="flex flex-col gap-6">
      <ol className="flex flex-wrap gap-x-6 gap-y-2" aria-label="Steps">
        {STEPS.map((s, i) => (
          <li key={s} aria-current={i === step ? 'step' : undefined} className={cn('flex items-center gap-2 text-bo-nav font-semibold', i === step ? 'text-bo-brand-strong' : i < step ? 'text-bo-ink' : 'text-bo-ink-muted')}>
            <span className={cn('flex size-7 items-center justify-center rounded-bo-pill text-bo-caption', i < step ? 'bg-bo-ink text-bo-on-ink' : i === step ? 'border-2 border-bo-ink' : 'border border-bo-line')}>
              {i < step ? <Icon name="check" size={16} /> : i + 1}
            </span>
            {s}
          </li>
        ))}
      </ol>

      {step === 0 && (
        <section className="flex flex-col gap-5 rounded-bo-xl border border-bo-line bg-bo-surface p-5 medium:p-6">
          <div className="flex flex-col gap-2">
            <h2 className="text-bo-title font-semibold">1. Upload the file</h2>
            <p className="text-bo-body text-bo-ink-muted">
              Columns for {listName}: {fieldsFor(slug).filter((f) => f !== 'birthday').join(', ')}. Headings can be in any case. A single “birthday” column works too (any year is dropped).
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={outlined} onClick={() => download(`JCCF-${listName.replace(/[^A-Za-z0-9]+/g, '-')}-template.xlsx`, workbook([{ name: listName, rows: template(slug) }]) as Uint8Array<ArrayBuffer>, XLSX_TYPE)}>
                <Icon name="download" size={20} /> Template (.xlsx)
              </button>
              <button type="button" className={outlined} onClick={() => download(`JCCF-${listName.replace(/[^A-Za-z0-9]+/g, '-')}-template.csv`, '﻿' + template(slug).map((r) => csvRow(r)).join('\r\n'), 'text/csv;charset=utf-8')}>
                <Icon name="download" size={20} /> Template (.csv)
              </button>
            </div>
          </div>
          <label className="flex flex-col gap-1.5">
            <span className="text-bo-nav font-semibold">Spreadsheet (.xlsx or .csv, up to 5 MB)</span>
            <input ref={fileRef} type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => void onFile(e)} className={field} />
          </label>
          {readError && <p role="alert" className="text-bo-body text-bo-danger">{readError}</p>}
          {table && <p className="text-bo-body text-bo-ink-muted">{filename}: {rowsWord(table.length - 1)} under the headings.</p>}
          {photos && (
            <label className="flex flex-col gap-1.5">
              <span className="text-bo-nav font-semibold">Photos (optional)</span>
              <span className="text-bo-body text-bo-ink-muted">Choose the photos named in the photo_file column (JPEG, PNG or WebP, up to 5 MB each). They are matched by file name.</span>
              <input type="file" multiple accept={PHOTO_TYPES.join(',')} onChange={onPhotos} className={field} />
              {photoFiles.length > 0 && <span className="text-bo-body">{photoFiles.length} {photoFiles.length === 1 ? 'photo' : 'photos'} chosen.</span>}
              {photoNote && <span className="text-bo-body text-bo-danger">{photoNote}</span>}
            </label>
          )}
          <label className="flex cursor-pointer gap-3 rounded-bo-md border border-bo-line p-3">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} required className="mt-0.5 size-5 shrink-0 accent-bo-brand" />
            <span className="text-bo-body font-semibold">Everyone in this file knows JCCF FUTA will contact them by email.</span>
          </label>
          <button type="button" className={cn(primary, 'self-start')} disabled={!table || !consent} onClick={() => setStep(1)}>
            Next: check columns <Icon name="arrow_forward" size={20} />
          </button>
        </section>
      )}

      {step === 1 && table && (
        <section className="flex flex-col gap-5 rounded-bo-xl border border-bo-line bg-bo-surface p-5 medium:p-6">
          <div>
            <h2 className="text-bo-title font-semibold">2. Check the columns</h2>
            <p className="text-bo-body text-bo-ink-muted">Each heading in your file, and what it is. Change any that are wrong; choose for headings we didn’t recognise.</p>
          </div>
          <ul className="flex flex-col divide-y divide-bo-line rounded-bo-md border border-bo-line">
            {table[0].map((h, i) => (
              <li key={i} className="grid gap-2 p-3 medium:grid-cols-[1fr_16rem] medium:items-center">
                <span className="flex flex-col">
                  <span className="font-semibold">{h || `Column ${i + 1} (no heading)`}</span>
                  <span className="truncate text-bo-small text-bo-ink-muted">e.g. {table.slice(1).map((r) => r[i]).find((c) => String(c ?? '').trim()) ?? '(empty)'}</span>
                </span>
                <select aria-label={`What “${h}” is`} value={columns[i] ?? ''} onChange={(e) => setColumns((c) => c.map((x, j) => (j === i ? ((e.target.value || null) as Field | null) : x)))}
                  className={cn(field, !columns[i] && 'border-bo-warning')}>
                  <option value="">Ignore this column</option>
                  {allowed.map((f) => <option key={f} value={f} disabled={columns.includes(f) && columns[i] !== f}>{LABELS[f]}</option>)}
                </select>
              </li>
            ))}
          </ul>
          {missing.length > 0 && (
            <p role="alert" className="text-bo-body text-bo-danger">
              The file needs a column for: {missing.map((m) => (Array.isArray(m) ? m.map((x) => LABELS[x]).join(' or ') : LABELS[m])).join(', ')}.
            </p>
          )}
          {error && <p role="alert" className="text-bo-body text-bo-danger">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={outlined} onClick={() => setStep(0)}><Icon name="arrow_back" size={20} /> Back</button>
            <button type="button" className={primary} disabled={!!missing.length || busy} onClick={() => void toReview()}>
              {busy ? <Icon name="progress_activity" size={20} className="animate-spin" /> : null} Next: review <Icon name="arrow_forward" size={20} />
            </button>
          </div>
        </section>
      )}

      {step === 2 && p && (
        <section className="flex flex-col gap-4">
          <div>
            <h2 className="text-bo-title font-semibold">3. Review</h2>
            <p className="text-bo-body text-bo-ink-muted">
              {filename}: {rowsWord(rows.length)}.{tooMany ? ' Only the first 2,000 rows are read; import the rest as another file.' : ''} Nothing is saved until you press Import.
            </p>
          </div>

          <Section title="Seat already taken by someone else" count={clashes.length} tone="warn">
            <p className="text-bo-body">Choose for each. Nothing is chosen for you, and Import stays off until every one is decided. Replacing takes the other person off this seat only; they stay in your contacts.</p>
            <ul className="flex flex-col gap-3">
              {p.rows.filter((r) => r.holder && (r.status === 'clash' || d.clash[r.row])).map((r) => (
                <li key={r.row} className="flex flex-col gap-2 rounded-bo-md border border-bo-line p-3">
                  <p className="text-bo-body"><strong>{clashSentence(slug, r)}</strong> Your file says: {r.name}. <span className="text-bo-ink-muted">(row {r.row})</span></p>
                  <div className="flex flex-wrap gap-2" role="group" aria-label={`Row ${r.row}`}>
                    {(['keep', 'replace'] as Choice[]).map((c) => (
                      <button key={c} type="button" aria-pressed={d.clash[r.row] === c} onClick={() => set({ clash: { ...d.clash, [r.row]: c } })} className={chip(d.clash[r.row] === c)}>
                        {c === 'keep' ? `Keep ${first(r.holder!.name)}` : `Replace with ${first(r.name)}`}
                      </button>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
            {lastChoice && clashes.length > 0 && (
              <button type="button" className={cn(small, 'self-start')} onClick={() => set({ clash: { ...d.clash, ...Object.fromEntries(clashes.map((r) => [r.row, lastChoice])) } })}>
                Apply my choice ({lastChoice === 'keep' ? 'keep who is there' : 'replace'}) to the other {clashes.length} {clashes.length === 1 ? 'case' : 'cases'} like this
              </button>
            )}
          </Section>

          <Section title="Two or more rows want the same seat" count={twice.size} tone="warn">
            <ul className="flex flex-col gap-3">
              {[...twice].map(([seat, group]) => (
                <li key={seat} className="flex flex-col gap-2 rounded-bo-md border border-bo-line p-3">
                  <p className="text-bo-body"><strong>{group[0].label}</strong>: which row?</p>
                  <div className="flex flex-wrap gap-2">
                    {group.map((r) => (
                      <button key={r.row} type="button" onClick={() => set({ pick: { ...d.pick, [seat]: r.row } })} className={chip(false)}>
                        {r.name} <span className="font-normal text-bo-ink-muted">(row {r.row})</span>
                      </button>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </Section>

          <Section title="Couldn’t match" count={by('unmatched').length} tone="warn">
            <ul className="flex flex-col gap-3">
              {by('unmatched').map((r) => (
                <li key={r.row} className="flex flex-col gap-3 rounded-bo-md border border-bo-line p-3">
                  <p className="text-bo-body"><strong>{r.name}</strong> <span className="text-bo-ink-muted">(row {r.row})</span></p>
                  {r.unmatched.map((u) => <UnmatchedField key={u.field} u={u} r={r} d={d} set={set} sessions={sessionsOpts} fellowships={fellowshipOpts} ctx={ctx} />)}
                  <button type="button" className={cn(small, 'self-start')} onClick={() => set({ skip: [...d.skip, r.row] })}>Skip this row</button>
                </li>
              ))}
            </ul>
          </Section>

          <Section title="Problems to fix" count={by('problem').length} tone="error">
            <ul className="flex flex-col gap-3">
              {by('problem').map((r) => {
                const v = { ...r.values, ...(drafts[r.row] ?? {}) };
                const put = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setDrafts((x) => ({ ...x, [r.row]: { ...(x[r.row] ?? {}), [k]: e.target.value } }));
                return (
                  <li key={r.row} className="flex flex-col gap-3 rounded-bo-md border border-bo-line p-3">
                    <p className="text-bo-body"><strong>Row {r.row}{r.name !== `Row ${r.row}` ? ` · ${r.name}` : ''}</strong>: {r.problems.join('; ')}.</p>
                    <div className="grid gap-3 medium:grid-cols-2">
                      <label className="flex flex-col gap-1 text-bo-nav font-semibold">Full name<input value={v.full_name ?? ''} onChange={put('full_name')} className={field} /></label>
                      <label className="flex flex-col gap-1 text-bo-nav font-semibold">Email<input type="email" value={v.email ?? ''} onChange={put('email')} className={field} /></label>
                      <label className="flex flex-col gap-1 text-bo-nav font-semibold">Birthday (e.g. 14 March)
                        <input value={drafts[r.row]?.birthday ?? (v.birthday || [v.birthday_day, v.birthday_month].filter(Boolean).join(' '))}
                          onChange={(e) => setDrafts((x) => ({ ...x, [r.row]: { ...(x[r.row] ?? {}), birthday: e.target.value, birthday_day: '', birthday_month: '' } }))} className={field} />
                      </label>
                      {rule.seatBy === 'position' && <label className="flex flex-col gap-1 text-bo-nav font-semibold">Position<input value={v.position ?? ''} onChange={put('position')} className={field} /></label>}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className={outlined} disabled={busy || !drafts[r.row]} onClick={() => void saveFix(r)}>Save the fix</button>
                      <button type="button" className={small} onClick={() => set({ skip: [...d.skip, r.row] })}>Skip this row</button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </Section>

          <Section title="Possible duplicates" count={p.rows.filter((r) => r.dupe).length} tone="warn">
            <p className="text-bo-body">Someone in contacts has the same name, or the same birthday and most of the name. They are skipped unless you say otherwise. Choose “It’s the same person” to update them from the file instead of adding a copy.</p>
            <ul className="flex flex-col gap-3">
              {p.rows.filter((r) => r.dupe).map((r) => {
                const said = d.dupes[r.row] ?? 'skip';
                return (
                  <li key={r.row} className="flex flex-col gap-2 rounded-bo-md border border-bo-line p-3">
                    <p className="text-bo-body"><strong>{r.name}</strong> <span className="text-bo-ink-muted">(row {r.row})</span>: {r.dupe!.name} is already in contacts{r.dupeBy === 'birthday' ? ', with the same birthday' : ''}.</p>
                    <div className="flex flex-wrap gap-2">
                      {([['skip', 'Skip this row'], ['same', `It’s the same person`], ['new', 'Add as a new person']] as const).map(([k, t]) => (
                        <button key={k} type="button" aria-pressed={said === k} onClick={() => set({ dupes: { ...d.dupes, [r.row]: k } })} className={chip(said === k)}>{t}</button>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
          </Section>

          <Section title="Already in this seat (the same person)" count={by('same').length} open={false}>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-bo-body">Their entry stays as it is. For their details:</legend>
              <label className="flex items-center gap-3 text-bo-body"><input type="radio" checked={d.mode === 'fill'} onChange={() => set({ mode: 'fill' })} className="size-5 accent-bo-brand" /> Only fill in missing details</label>
              <label className="flex items-center gap-3 text-bo-body"><input type="radio" checked={d.mode === 'replace'} onChange={() => set({ mode: 'replace' })} className="size-5 accent-bo-brand" /> Replace their details with the file (empty cells erase nothing)</label>
            </fieldset>
            <Names rows={by('same')} />
          </Section>

          <Section title="New people" count={by('new').length} open={false}><Names rows={by('new')} /></Section>
          <Section title="Already in contacts, added to this list" count={by('update').length} open={false}><Names rows={by('update')} /></Section>
          <Section title="Skipped" count={by('skipped').length} open={false}>
            <ul className="flex flex-col divide-y divide-bo-line text-bo-body">
              {by('skipped').map((r) => (
                <li key={r.row} className="flex flex-wrap items-center gap-x-2 py-1.5">
                  <span className="text-bo-ink-muted tabular-nums">Row {r.row}</span> <span className="font-semibold">{r.name}</span> <span className="text-bo-ink-muted">· {r.reason}</span>
                  {d.skip.includes(r.row) && <button type="button" className={small} onClick={() => set({ skip: d.skip.filter((x) => x !== r.row) })}>Don’t skip</button>}
                  {r.seat && d.pick[r.seat] != null && d.pick[r.seat] !== r.row && (
                    <button type="button" className={small} onClick={() => { const pick = { ...d.pick }; delete pick[r.seat!]; set({ pick }); }}>Choose again</button>
                  )}
                </li>
              ))}
            </ul>
          </Section>

          {missingPhotos.length > 0 && (
            <p className="rounded-bo-md bg-bo-surface-muted p-3 text-bo-body">
              Photos not among the files you chose (those people are imported without a photo): {missingPhotos.map((r) => `${r.photo} (row ${r.row})`).join(', ')}.
            </p>
          )}

          {error && <p role="alert" className="text-bo-body text-bo-danger">{error}</p>}
          <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] min-[48rem]:bottom-0 z-20 -mx-4 flex flex-wrap items-center gap-2 border-t border-bo-line bg-bo-surface-muted px-4 py-3 medium:mx-0 medium:rounded-bo-xl medium:border">
            <span className="mr-auto text-bo-body">
              {p.blocking ? <><strong>{rowsWord(p.blocking)}</strong> still {p.blocking === 1 ? 'needs' : 'need'} a decision or a fix above.</> : <>Ready: {people(going)} to add{by('same').length ? `, ${by('same').length} already there` : ''}.</>}
            </span>
            <button type="button" className={outlined} onClick={() => setStep(1)}><Icon name="arrow_back" size={20} /> Back</button>
            <button type="button" className={primary} disabled={!!p.blocking || busy || (!going && !by('same').length)} onClick={() => void runImport()}>
              {busy ? <Icon name="progress_activity" size={20} className="animate-spin" /> : <Icon name="upload" size={20} />} Import
            </button>
          </div>
        </section>
      )}

      {step === 3 && result?.ok && (
        <section className="flex flex-col gap-4 rounded-bo-xl border border-bo-line bg-bo-surface p-5 medium:p-6">
          <h2 className="flex items-center gap-2 text-bo-title font-semibold"><Icon name="check_circle" size={24} className="text-bo-success" /> 4. Done</h2>
          <ul className="flex flex-col gap-1 text-bo-body">
            <li>{people(result.created)} new to contacts</li>
            <li>{result.added} added to {listName}</li>
            {result.replaced > 0 && <li>{result.replaced} replaced in a seat (the person before stays in contacts)</li>}
            {result.same > 0 && <li>{result.same} already there</li>}
            {result.updated > 0 && <li>{people(result.updated)} with details filled in or updated</li>}
            {result.sessions.length > 0 && <li>Created {result.sessions.length === 1 ? 'session' : 'sessions'} {result.sessions.join(', ')}</li>}
            <li>{rowsWord(result.skipped.length)} skipped</li>
          </ul>
          {uploads && (
            <p role="status" className="text-bo-body">
              Photos: {uploads.done} of {uploads.total} uploaded.{uploads.failed.length ? ` Not uploaded: ${uploads.failed.join(', ')}. Add them from the list.` : ''}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Link href={`/backoffice/contacts/${slug}`} className={primary}>Open {listName} <Icon name="arrow_forward" size={20} /></Link>
            {result.skipped.length > 0 && <button type="button" className={outlined} onClick={skippedCsv}><Icon name="download" size={20} /> Download skipped rows</button>}
          </div>
        </section>
      )}
    </div>
  );
}

const TEMPLATE_COLS = (slug: string) => fieldsFor(slug);
const EMPTY = '__empty__';

function UnmatchedField({ u, r, d, set, sessions, fellowships, ctx }: {
  u: Unmatched; r: PlanRow; d: Decisions; set: (p: Partial<Decisions>) => void;
  sessions: { id: string; label: string }[]; fellowships: { id: string; label: string }[]; ctx: Context;
}) {
  const fix = d.fixes[r.row] ?? {};
  const put = (patch: Record<string, string | null | undefined>) => set({ fixes: { ...d.fixes, [r.row]: { ...fix, ...patch } } });
  const what = { session: 'session', fellowship: 'fellowship', office: 'office', unit: 'unit' }[u.field];
  const options = u.field === 'session' ? sessions : u.field === 'fellowship' ? fellowships
    : (u.field === 'office' ? ctx.offices : ctx.units).map((x) => ({ id: x.id, label: x.name }));
  const key = { session: 'sessionId', fellowship: 'fellowshipId', office: 'officeId', unit: 'unitId' }[u.field];
  const ticked = !!u.newSession && d.create.includes(u.newSession.label);
  return (
    <div className="flex flex-col gap-2">
      <p className="text-bo-body">{u.raw ? <>Couldn’t match the {what} “{u.raw}”.</> : <>No {what} given.</>}</p>
      {u.newSession && (
        <label className="flex cursor-pointer items-center gap-3 text-bo-body">
          <input type="checkbox" checked={ticked} onChange={(e) => set({ create: e.target.checked ? [...d.create, u.newSession!.label] : d.create.filter((x) => x !== u.newSession!.label) })} className="size-5 accent-bo-brand" />
          Create session {u.newSession.label} ({u.newSession.generation}{[11, 12, 13].includes(u.newSession.generation % 100) ? 'th' : ['th', 'st', 'nd', 'rd'][u.newSession.generation % 10] ?? 'th'} generation)?
        </label>
      )}
      <label className="flex max-w-md flex-col gap-1 text-bo-nav font-semibold">
        {u.newSession ? 'Or choose' : 'Choose'} the {what}
        <select value={(fix as Record<string, string | null | undefined>)[key] === null ? EMPTY : (fix as Record<string, string | undefined>)[key] ?? ''}
          onChange={(e) => put({ [key]: e.target.value === EMPTY ? null : e.target.value || undefined })} className={field}>
          <option value="">Choose the {what}</option>
          {!u.required && <option value={EMPTY}>Leave it empty</option>}
          {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
      </label>
    </div>
  );
}
