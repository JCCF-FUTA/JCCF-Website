'use client';

import { useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { IMPORT_COLUMNS, rowsFromCsv, rowsFromTable, type ImportRow, type RowCheck } from '@/lib/programmes/sermon-import';
import { fieldClass } from '../../form-kit';
import { AdminButton, Notice, StatusPill } from '../../ui';
import { checkSermonImport, commitSermonImport, type ImportDone, type ImportPreview } from './actions';

const TONE = { ok: 'ok', warning: 'warn', error: 'warn', example: 'off' } as const;
const LABEL = { ok: 'Ready', warning: 'Check', error: 'Problem', example: 'Example' } as const;

/**
 * Import programmes and sermons from the template (CSV or .xlsx). Every row is checked first and shown
 * with what's wrong; fix a row here, skip it, or cancel. Nothing is saved until Import is pressed.
 */
export function ImportSermons() {
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [skip, setSkip] = useState<Set<number>>(new Set());
  const [preview, setPreview] = useState<Extract<ImportPreview, { checks: RowCheck[] }> | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Extract<ImportDone, { ok: true }> | null>(null);

  async function check(next: ImportRow[], nextSkip: Set<number>) {
    setBusy('Checking…'); setError(null);
    const r = await checkSermonImport(next, [...nextSkip]);
    setBusy(null);
    if ('error' in r) { setError(r.error); return; }
    setPreview(r);
  }

  async function open(file: File) {
    setDone(null); setPreview(null); setSkip(new Set()); setEditing(null); setError(null);
    try {
      let parsed;
      if (/\.xlsx$/i.test(file.name)) {
        const { readSheet } = await import('read-excel-file/browser');
        parsed = rowsFromTable((await readSheet(file)) as unknown[][]);
      } else parsed = rowsFromCsv(await file.text());
      if (parsed.problem) { setError(parsed.problem); return; }
      setRows(parsed.rows);
      await check(parsed.rows, new Set());
    } catch {
      setError('That file couldn’t be read. Save it as CSV or .xlsx from Excel or Google Sheets and try again.');
    }
  }

  async function save() {
    if (!rows) return;
    setBusy('Importing…'); setError(null);
    const r = await commitSermonImport(rows, [...skip]);
    setBusy(null);
    if (!r.ok) { setError(r.error); return; }
    setDone(r); setPreview(null); setRows(null);
  }

  const toggleSkip = (i: number) => { const s = new Set(skip); if (s.has(i)) s.delete(i); else s.add(i); setSkip(s); if (rows) check(rows, s); };
  const ready = preview ? preview.checks.filter((c) => (c.status === 'ok' || c.status === 'warning') && !skip.has(c.index)).length : 0;
  const blocking = preview ? preview.checks.some((c) => c.status === 'error' && !skip.has(c.index)) : false;

  return (
    <div className="flex flex-col gap-5">
      <label className="flex flex-col gap-2">
        <span className="text-label-lg font-semibold">Spreadsheet (CSV or .xlsx)</span>
        <input type="file" accept=".csv,.xlsx,text/csv" onChange={(e) => { const f = e.target.files?.[0]; if (f) open(f); e.target.value = ''; }} className={fieldClass} />
      </label>
      {busy && <p role="status" className="text-body-md text-on-surface-variant">{busy}</p>}
      {error && <Notice tone="error" title="That didn’t work">{error}</Notice>}
      {done && <Notice title="Imported">{done.programmesAdded} programmes added and {done.programmesUpdated} updated; {done.sermonsAdded} sermons added, {done.sermonsUpdated} updated and {done.unchanged} already up to date. Upload audio on each programme’s page.</Notice>}

      {preview && rows && (
        <>
          <div className="flex flex-wrap gap-2 text-body-md">
            <StatusPill tone="ok">{preview.summary.ok} ready</StatusPill>
            {preview.summary.warning > 0 && <StatusPill tone="warn">{preview.summary.warning} to check</StatusPill>}
            {preview.summary.error > 0 && <StatusPill tone="warn">{preview.summary.error} with problems</StatusPill>}
            {preview.summary.example > 0 && <StatusPill tone="off">{preview.summary.example} example rows (skipped)</StatusPill>}
          </div>
          {preview.summary.example > 0 && <Notice tone="warn">The file still has the template’s example rows. They’re skipped: delete them from your file before the real import.</Notice>}
          {preview.programmes.length > 0 && (
            <div className="rounded-2xl bg-surface-container-low p-4 text-body-md">
              <p className="font-semibold">This will save:</p>
              <ul className="mt-1 list-disc pl-5">{preview.programmes.map((p) => <li key={`${p.session}${p.title}`}>{p.title} ({p.type}, {p.session}): {p.sermons} sermon{p.sermons === 1 ? '' : 's'}{p.exists ? ', added to the existing programme' : ', new programme'}</li>)}</ul>
            </div>
          )}
          <ul className="flex flex-col gap-2">
            {preview.checks.map((c) => {
              const r = rows[c.index];
              return (
                <li key={c.index} className="rounded-xl border border-outline-variant bg-surface p-3">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="text-body-sm text-on-surface-variant tabular-nums">Row {c.line}</span>
                    <StatusPill tone={skip.has(c.index) ? 'off' : TONE[c.status]}>{skip.has(c.index) ? 'Skipped' : LABEL[c.status]}</StatusPill>
                    <span className="min-w-0 flex-1 break-words text-body-md"><span className="font-semibold">{r.programme_title || '(no programme)'}</span>{r.day_number ? ` · Day ${r.day_number}` : ''} · {[r.minister_title, r.minister_name].filter(Boolean).join(' ') || '(no minister)'} · {r.sermon_title || '(no title)'}</span>
                    {c.status !== 'example' && (
                      <span className="flex gap-1">
                        <button type="button" onClick={() => setEditing(editing === c.index ? null : c.index)} className="state-layer inline-flex h-10 items-center gap-1 rounded-full px-3 text-label-lg font-semibold text-primary"><Icon name="edit" size={20} /> Fix</button>
                        <button type="button" onClick={() => toggleSkip(c.index)} className="state-layer inline-flex h-10 items-center gap-1 rounded-full px-3 text-label-lg font-semibold text-primary">{skip.has(c.index) ? 'Include' : 'Skip'}</button>
                      </span>
                    )}
                  </div>
                  {c.messages.length > 0 && <ul className="mt-1 list-disc pl-5 text-body-sm text-on-surface-variant">{c.messages.map((m) => <li key={m}>{m}</li>)}</ul>}
                  {editing === c.index && (
                    <div className="mt-3 grid gap-2 medium:grid-cols-3">
                      {IMPORT_COLUMNS.map((col) => (
                        <label key={col} className="flex flex-col gap-1 text-body-sm">
                          <span className="font-semibold">{col.replace(/_/g, ' ')}</span>
                          <input value={r[col]} onChange={(e) => setRows(rows.map((x, i) => (i === c.index ? { ...x, [col]: e.target.value } : x)))} className={fieldClass} />
                        </label>
                      ))}
                      <div className="medium:col-span-3"><AdminButton type="button" variant="outlined" icon="refresh" onClick={() => { setEditing(null); check(rows, skip); }}>Check again</AdminButton></div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            <AdminButton type="button" icon="upload" disabled={!ready || blocking || !!busy} onClick={save}>Import {ready} row{ready === 1 ? '' : 's'}</AdminButton>
            <AdminButton type="button" variant="text" onClick={() => { setRows(null); setPreview(null); setSkip(new Set()); }}>Cancel</AdminButton>
            {blocking && <span className="text-body-sm text-on-surface-variant">Fix or skip the rows with problems first.</span>}
          </div>
        </>
      )}
    </div>
  );
}
