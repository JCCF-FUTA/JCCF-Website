'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { adminHref, fieldForHeader, sheetFields, SPECS } from '@/lib/admin-content/specs';
import type { Raw } from '@/lib/admin-content/values';
import { COLUMNS, parseCsv } from '@/lib/content/fellowship-sheet';
import { csvRow } from '@/lib/csv';
import { StatusPill } from './ui';
import { checkImport, commitImport, type ImportCheck } from './[type]/actions';
import { checkFellowshipSheet, commitFellowshipSheet } from './fellowships/sheet-actions';

type Col = { name: string; kind?: string };
/** Fellowships keep their own sheet format (content/fellowships.csv, the Studio import): same panel, their columns. */
const FELLOWSHIPS = {
  label: 'fellowship', plural: 'Fellowships', match: 'name' as const, titleField: 'name',
  columns: COLUMNS.map((name) => ({ name })) as Col[],
  field: (h: string): Col | null => { const k = h.trim().toLowerCase().replace(/[\s-]+/g, '_'); return (COLUMNS as readonly string[]).includes(k) ? { name: k } : null; },
  check: (rows: Raw[]) => checkFellowshipSheet(rows),
  commit: (rows: Raw[]) => commitFellowshipSheet(rows),
};

const MAX_BYTES = 5 * 1024 * 1024;
type Checked = { rows: Raw[]; checks: ImportCheck[]; ignored: string[] };

/** A cell from Excel as text: dates and times as 2026-12-08 18:00, yes/no for ticks. */
function cell(v: unknown, kind?: string): string {
  if (v == null) return '';
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return '';
    const iso = v.toISOString(); // Excel times have no zone: read them as written
    return kind === 'datetime' && iso.slice(11, 16) !== '00:00' ? `${iso.slice(0, 10)} ${iso.slice(11, 16)}` : iso.slice(0, 10);
  }
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  // Our export guards cells that start like a formula with a ' : take it off again.
  return String(v).replace(/^'(?=[=+\-@])/, '');
}

function download(name: string, lines: string[]) {
  const url = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Add or update many at once from a spreadsheet (.xlsx or .csv): choose → check every row → import the good
 * ones. A row updates the item with the same web address (or name); blank cells change nothing; nothing is
 * deleted. Template and export use the same columns, so an export can be edited and imported back.
 */
export function ImportPanel({ specKey, disabled }: { specKey: string; disabled?: boolean }) {
  const s = SPECS[specKey];
  const spec = specKey === 'fellowships' ? FELLOWSHIPS : {
    label: s.label, plural: s.plural, match: s.match, titleField: s.titleField,
    columns: sheetFields(s) as Col[],
    field: (h: string): Col | null => fieldForHeader(s, h),
    check: (rows: Raw[]) => checkImport(specKey, rows),
    commit: (rows: Raw[]) => commitImport(specKey, rows),
  };
  const router = useRouter();
  const [file, setFile] = useState('');
  const [checked, setChecked] = useState<Checked | null>(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);
  const [onlyProblems, setOnlyProblems] = useState(false);
  const columns = spec.columns;

  async function read(f?: File) {
    if (!f) return;
    setError(''); setDone(''); setChecked(null); setFile(f.name);
    if (!/\.(xlsx|csv)$/i.test(f.name)) { setError('Choose an .xlsx or .csv file.'); return; }
    if (f.size > MAX_BYTES) { setError('That file is over 5 MB. Split it into smaller sheets.'); return; }
    setBusy(true);
    try {
      let table: unknown[][];
      if (/\.csv$/i.test(f.name)) table = parseCsv((await f.text()).replace(/^﻿/, ''));
      else {
        const { readSheet } = await import('read-excel-file/browser');
        table = (await readSheet(f)) as unknown[][];
      }
      const header = (table[0] ?? []).map((h) => String(h ?? '').trim());
      const fields = header.map((h) => spec.field(h));
      const ignored = header.filter((h, i) => h && !fields[i]);
      if (!fields.some(Boolean)) { setError(`None of the columns match. Download the template to see the column names (${columns.slice(0, 4).map((c) => c.name).join(', ')}, …).`); return; }
      const rows: Raw[] = table.slice(1)
        .map((cells) => {
          const r: Raw = {};
          fields.forEach((fl, i) => { if (fl) r[fl.name] = cell(cells[i], fl.kind).trim(); });
          return r;
        })
        .filter((r) => Object.values(r).some(Boolean));
      if (!rows.length) { setError('The sheet has a heading row but no rows under it.'); return; }
      const res = await spec.check(rows);
      if (!res.ok) { setError(res.error); return; }
      setChecked({ rows, checks: res.rows, ignored });
    } catch (err) {
      console.error(err);
      setError('That file couldn’t be read. Save it as .xlsx, or as .csv (UTF-8), and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function run() {
    if (!checked) return;
    setBusy(true); setError('');
    const res = await spec.commit(checked.rows);
    setBusy(false);
    if (!res.ok) { setError(res.error); return; }
    setChecked(null);
    setDone(`Imported: ${res.added} added, ${res.updated} updated${res.skipped ? `, ${res.skipped} skipped (they had problems)` : ''}. The website updates within a minute.`);
    router.refresh();
  }

  const counts = checked ? { add: checked.checks.filter((c) => c.action === 'add').length, update: checked.checks.filter((c) => c.action === 'update').length, error: checked.checks.filter((c) => c.action === 'error').length } : null;
  const shown = checked ? (onlyProblems ? checked.checks.filter((c) => c.action === 'error') : checked.checks) : [];

  return (
    <details className="group rounded-2xl border border-outline-variant bg-surface" open={Boolean(checked || error || done) || undefined}>
      <summary className="state-layer flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl px-5 text-label-lg font-semibold">
        <Icon name="upload" size={20} /> Import or export a spreadsheet (Excel or CSV)
        <Icon name="keyboard_arrow_down" size={20} className="ml-auto transition-transform group-open:rotate-180" />
      </summary>
      <div className="flex flex-col gap-4 px-5 pb-5">
        <p className="text-body-md text-on-surface-variant">
          One row per {spec.label.toLowerCase()}, with a heading row. A row updates the {spec.label.toLowerCase()} with the same {spec.match === 'name' ? 'name' : 'web address (or title)'}; otherwise it’s added.
          Blank cells leave what’s there; nothing is deleted. Pictures are added in the form afterwards.
        </p>
        <div className="flex flex-wrap gap-2">
          <label className={`state-layer inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-primary px-4 text-label-lg font-semibold text-on-primary ${disabled || busy ? 'pointer-events-none opacity-50' : ''}`}>
            {busy ? <Icon name="progress_activity" size={20} className="animate-spin" /> : <Icon name="upload" size={20} />}
            {busy ? 'Working…' : 'Choose a file'}
            <input type="file" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" className="sr-only" disabled={disabled || busy}
              onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
          <button type="button" onClick={() => download(`jccf-${specKey}-template.csv`, [csvRow(columns.map((c) => c.name))])} className="state-layer inline-flex h-10 items-center gap-1.5 rounded-full border border-outline-variant px-4 text-label-lg font-semibold">
            <Icon name="download" size={20} /> Template
          </button>
          <a href={`${s ? adminHref(s) : `/backoffice/${specKey}`}/export`} className="state-layer inline-flex h-10 items-center gap-1.5 rounded-full border border-outline-variant px-4 text-label-lg font-semibold">
            <Icon name="download" size={20} /> Export all ({spec.plural.toLowerCase()})
          </a>
        </div>
        <p className="text-body-sm text-on-surface-variant">Columns: {columns.map((c) => c.name).join(', ')}. Dates like 2026-12-08 18:00 or 8/12/2026 6:00 PM; several items in one cell separated by |.</p>

        {error && <p role="alert" className="rounded-lg bg-error-container p-3 text-body-md text-on-error-container">{error}</p>}
        {done && <p role="status" className="rounded-lg bg-[#dcf5e3] p-3 text-body-md text-[#0b5a28]">{done}</p>}

        {checked && counts && (
          <div className="flex flex-col gap-3">
            <p className="text-body-md"><strong>{file}</strong>: {counts.add} to add, {counts.update} to update{counts.error ? `, ${counts.error} with problems (skipped)` : ''}.</p>
            {checked.ignored.length > 0 && <p className="text-body-sm text-on-surface-variant">Columns not used: {checked.ignored.join(', ')}.</p>}
            {counts.error > 0 && (
              <label className="flex items-center gap-2 text-body-md"><input type="checkbox" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} /> Show only rows with problems</label>
            )}
            <div className="max-h-96 overflow-auto rounded-xl border border-outline-variant">
              <table className="w-full text-left text-body-md">
                <thead className="sticky top-0 bg-surface-container text-label-md uppercase text-on-surface-variant">
                  <tr><th className="px-3 py-2">Row</th><th className="px-3 py-2">{spec.titleField === 'name' ? 'Name' : 'Title'}</th><th className="px-3 py-2">What happens</th></tr>
                </thead>
                <tbody className="divide-y divide-outline-variant">
                  {shown.map((c) => (
                    <tr key={c.row} className="align-top">
                      <td className="px-3 py-2 tabular-nums text-on-surface-variant">{c.row}</td>
                      <td className="px-3 py-2">{c.title}</td>
                      <td className="px-3 py-2">
                        {c.action === 'error' ? (
                          <>
                            <StatusPill tone="warn">Skipped</StatusPill>
                            <ul className="mt-1 list-disc pl-5 text-body-sm text-error">{c.errors.map((e) => <li key={e}>{e}</li>)}</ul>
                          </>
                        ) : <StatusPill tone={c.action === 'add' ? 'ok' : 'neutral'}>{c.action === 'add' ? 'Add' : 'Update'}</StatusPill>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy || counts.add + counts.update === 0} onClick={() => void run()} className="state-layer inline-flex h-12 items-center gap-2 rounded-full bg-primary px-6 text-label-lg font-semibold text-on-primary disabled:opacity-50">
                {busy ? <Icon name="progress_activity" size={20} className="animate-spin" /> : <Icon name="check" size={20} />}
                Import {counts.add + counts.update} {counts.add + counts.update === 1 ? 'row' : 'rows'}
              </button>
              <button type="button" disabled={busy} onClick={() => setChecked(null)} className="state-layer inline-flex h-12 items-center rounded-full border border-outline-variant px-6 text-label-lg font-semibold">Cancel</button>
            </div>
          </div>
        )}
      </div>
    </details>
  );
}
