'use client';

import { useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { columnFor, photoKey, TEMPLATE_LINES, type ImportPreview, type ImportRow } from '@/lib/leadership/import';
import { ordinal } from '@/lib/leadership/offices';
import { parseCsv } from '@/lib/content/fellowship-sheet';
import { shrinkImage } from '../../form-kit';
import { uploadImage } from '../../[type]/actions';
import { AdminButton, Notice, Panel, StatusPill } from '../../ui';
import { checkLeadershipImport, commitLeadershipImport } from '../actions';

const MAX_SHEET = 5 * 1024 * 1024;

function download(name: string, lines: string[]) {
  const url = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const cellText = (v: unknown) => (v == null ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).replace(/^'(?=[=+\-@])/, '')).trim();

/** Choose a sheet (and photos) → preview by generation → confirm. Photos upload one by one, then the rows go in. */
export function ImportLeadership({ disabled }: { disabled?: boolean }) {
  const [sheet, setSheet] = useState('');
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [photos, setPhotos] = useState<File[]>([]);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [done, setDone] = useState('');

  async function check(nextRows: ImportRow[] | null, nextPhotos: File[]) {
    if (!nextRows) return;
    setBusy('Checking…'); setError(''); setPreview(null);
    const res = await checkLeadershipImport(nextRows, nextPhotos.map((f) => f.name));
    setBusy('');
    if (!res.ok) { setError(res.error); return; }
    setPreview(res.preview);
  }

  async function readSheet(f?: File) {
    if (!f) return;
    setError(''); setDone(''); setPreview(null); setRows(null); setSheet(f.name);
    if (!/\.(xlsx|csv)$/i.test(f.name)) { setError('Choose an .xlsx or .csv file.'); return; }
    if (f.size > MAX_SHEET) { setError('That file is over 5 MB. Split it into smaller sheets.'); return; }
    setBusy('Reading…');
    try {
      let table: unknown[][];
      if (/\.csv$/i.test(f.name)) table = parseCsv((await f.text()).replace(/^﻿/, ''));
      else {
        const { readSheet: read } = await import('read-excel-file/browser');
        table = (await read(f)) as unknown[][];
      }
      const cols = (table[0] ?? []).map((h) => columnFor(String(h ?? '')));
      if (!cols.includes('generation') || !cols.includes('office') || !cols.includes('full_name')) {
        setBusy('');
        setError('The first row needs at least these headings: generation, office, full_name. Download the template to see all seven.');
        return;
      }
      const parsed = table.slice(1)
        .map((cells) => { const r: ImportRow = {}; cols.forEach((c, i) => { if (c) r[c] = cellText(cells[i]); }); return r; })
        .filter((r) => Object.values(r).some(Boolean));
      if (!parsed.length) { setBusy(''); setError('The sheet has a heading row but no rows under it.'); return; }
      setRows(parsed);
      await check(parsed, photos);
    } catch {
      setBusy('');
      setError('That file couldn’t be read. Save it as .xlsx, or as .csv (UTF-8), and try again.');
    }
  }

  function pickPhotos(list: FileList | null) {
    const files = Array.from(list ?? []).filter((f) => f.type.startsWith('image/'));
    setPhotos(files);
    setDone('');
    void check(rows, files);
  }

  async function confirm() {
    if (!rows || !preview) return;
    setError('');
    // Upload only the photos a good row uses, one at a time.
    const wanted = new Set(preview.generations.flatMap((g) => g.rows).filter((r) => r.action !== 'error' && r.photoFile).map((r) => photoKey(r.photoFile)));
    const files = photos.filter((f) => wanted.has(photoKey(f.name)));
    const refs: Record<string, string> = {};
    for (const [i, f] of files.entries()) {
      setBusy(`Uploading photo ${i + 1} of ${files.length}…`);
      const form = new FormData();
      form.append('file', await shrinkImage(f, 1600));
      const up = await uploadImage(form);
      if (!up.ok) { setBusy(''); setError(`${f.name}: ${up.error} Nothing was imported.`); return; }
      refs[f.name] = up.ref;
    }
    setBusy('Importing…');
    const res = await commitLeadershipImport(rows, refs);
    setBusy('');
    if (!res.ok) { setError(res.error); return; }
    const parts = [
      res.created.length && `created the ${res.created.map(ordinal).join(', ')} generation${res.created.length > 1 ? 's' : ''}`,
      res.added && `added ${res.added} officer${res.added > 1 ? 's' : ''}`,
      res.updated && `updated ${res.updated}`,
      res.skipped && `skipped ${res.skipped} row${res.skipped > 1 ? 's' : ''} with problems`,
    ].filter(Boolean);
    setDone(`Done: ${parts.join(', ')}. The Leadership page shows it within a minute.`);
    setPreview(null); setRows(null); setSheet(''); setPhotos([]);
  }

  const fileButton = 'state-layer inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border border-outline-variant bg-surface px-4 text-label-lg font-semibold has-[:disabled]:pointer-events-none has-[:disabled]:opacity-50 has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-primary';

  return (
    <div className="flex flex-col gap-6">
      <Panel title="1. Choose the spreadsheet and photos" action={<AdminButton type="button" variant="text" icon="download" onClick={() => download('leadership-template.csv', TEMPLATE_LINES)}>Template</AdminButton>}>
        <div className="flex flex-col gap-4">
          <p className="text-body-md text-on-surface-variant">
            Columns: <code>generation</code>, <code>office</code> and <code>full_name</code> (needed), and <code>generation_name</code>, <code>session</code>, <code>fellowship</code>, <code>photo_file</code> (optional).
            Headings can be in any case. Never add phone numbers or emails: this sheet feeds a public page.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <label className={fileButton}>
              <Icon name="upload" size={20} /> Spreadsheet (.xlsx or .csv)
              <input type="file" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" className="sr-only" disabled={disabled || Boolean(busy)}
                onChange={(e) => { void readSheet(e.target.files?.[0]); e.target.value = ''; }} />
            </label>
            {sheet && <span className="text-body-md">{sheet}</span>}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className={fileButton}>
              <Icon name="image" size={20} /> Photos (optional)
              <input type="file" accept="image/*" multiple className="sr-only" disabled={disabled || Boolean(busy)}
                onChange={(e) => { pickPhotos(e.target.files); e.target.value = ''; }} />
            </label>
            <span className="text-body-md text-on-surface-variant">
              {photos.length ? `${photos.length} photo${photos.length > 1 ? 's' : ''} chosen` : 'Name each file as in the photo_file column, e.g. ada-obi.jpg'}
            </span>
          </div>
        </div>
      </Panel>

      <div aria-live="polite" className="flex flex-col gap-3">
        {busy && <p className="flex items-center gap-2 text-body-lg"><Icon name="progress_activity" size={20} className="animate-spin motion-reduce:animate-none" /> {busy}</p>}
        {error && <Notice tone="warn" title="Not imported">{error}</Notice>}
        {done && <Notice title="Imported">{done} <a href="/leadership" className="font-semibold text-primary underline">Open the Leadership page</a></Notice>}
      </div>

      {preview && (
        <Panel title="2. Check, then import">
          <p className="mb-4 text-body-lg">
            <strong>{preview.ready}</strong> row{preview.ready === 1 ? '' : 's'} ready
            {preview.problems > 0 && <> · <strong className="text-error">{preview.problems}</strong> with problems (skipped)</>}.
            {' '}“Current” is never changed by an import.
          </p>
          <div className="flex flex-col gap-6">
            {preview.generations.map((g) => (
              <section key={g.number} aria-label={`${ordinal(g.number)} generation`}>
                <h3 className="mb-2 flex flex-wrap items-center gap-2 text-title-md font-semibold">
                  {ordinal(g.number)} generation
                  {g.name && <span className="font-normal">· {g.name}</span>}
                  {g.session && <span className="font-normal text-on-surface-variant">· {g.session}</span>}
                  <StatusPill tone={g.exists ? 'off' : 'neutral'}>{g.exists ? 'Exists' : 'New'}</StatusPill>
                </h3>
                <RowTable rows={g.rows} />
              </section>
            ))}
            {preview.unplaced.length > 0 && (
              <section aria-label="Rows without a generation">
                <h3 className="mb-2 text-title-md font-semibold text-error">Rows without a usable generation number</h3>
                <RowTable rows={preview.unplaced} />
              </section>
            )}
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            <AdminButton type="button" icon="upload" disabled={!preview.ready || Boolean(busy) || disabled} onClick={() => void confirm()}>
              Import {preview.ready} row{preview.ready === 1 ? '' : 's'}
            </AdminButton>
            <AdminButton type="button" variant="outlined" disabled={Boolean(busy)} onClick={() => { setPreview(null); setRows(null); setSheet(''); }}>Cancel</AdminButton>
          </div>
        </Panel>
      )}
    </div>
  );
}

function RowTable({ rows }: { rows: ImportPreview['unplaced'] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-outline-variant">
      <table className="w-full min-w-[640px] text-left text-body-md">
        <thead className="bg-surface-container text-label-md font-semibold uppercase text-on-surface-variant">
          <tr><th className="px-3 py-2">Row</th><th className="px-3 py-2">Office</th><th className="px-3 py-2">Name</th><th className="px-3 py-2">Fellowship</th><th className="px-3 py-2">Photo</th><th className="px-3 py-2">Result</th></tr>
        </thead>
        <tbody className="divide-y divide-outline-variant">
          {rows.map((r) => (
            <tr key={r.line} className={r.action === 'error' ? 'bg-error-container/40' : undefined}>
              <td className="px-3 py-2 tabular-nums">{r.line}</td>
              <td className="px-3 py-2">{r.office || '—'}</td>
              <td className="px-3 py-2">{r.fullName || '—'}</td>
              <td className="px-3 py-2">{r.fellowship}</td>
              <td className="px-3 py-2">{r.photoFile}</td>
              <td className="px-3 py-2">
                <StatusPill tone={r.action === 'error' ? 'warn' : r.action === 'add' ? 'ok' : 'neutral'}>{r.action === 'error' ? 'Problem' : r.action === 'add' ? 'Add' : 'Update'}</StatusPill>
                {[...r.errors, ...r.notes].map((m) => <p key={m} className="mt-1 text-body-sm text-on-surface-variant">{m}</p>)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
