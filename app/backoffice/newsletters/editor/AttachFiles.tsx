'use client';

import { useRef, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { FILE_ACCEPT, fileExt, fileLabel, fileSize, MAX_FILE_BYTES, MAX_FILES, type Attachment } from '@/lib/newsletter/content';
import { uploadFile } from './upload';

/** "Attached files": upload documents; each shows at the end of the email with a Download link. */
export function AttachFiles({ files, onChange }: { files: Attachment[]; onChange: (files: Attachment[]) => void }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const room = MAX_FILES - files.length;

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = [...(e.target.files ?? [])];
    e.target.value = '';
    if (!picked.length) return;
    setError('');
    const take = picked.slice(0, room);
    const problems: string[] = picked.length > room ? [`Only ${MAX_FILES} files per message: ${picked.length - room} left out.`] : [];
    let next = files;
    for (const f of take) {
      setBusy(f.name);
      try { next = [...next, await uploadFile(f)]; onChange(next); } catch (err) { problems.push((err as Error).message); }
    }
    setBusy('');
    if (problems.length) setError(problems.join(' '));
  }

  return (
    <div className="flex flex-col gap-3">
      {files.length > 0 && (
        <ul className="flex flex-col gap-2">
          {files.map((f, i) => (
            <li key={f.url} className="flex items-center gap-3 rounded-bo-md border border-bo-line p-3">
              <span aria-hidden className="flex h-11 w-12 shrink-0 items-center justify-center rounded-bo-sm bg-bo-brand-tint text-bo-caption font-bold uppercase text-bo-ink">
                {(fileExt(f.name) || 'file').slice(0, 4)}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <a href={f.url} target="_blank" rel="noopener noreferrer" className="truncate font-semibold text-bo-brand-strong underline">{f.name}</a>
                <span className="text-bo-small text-bo-ink-muted">{fileLabel(f.name)}{f.size ? ` · ${fileSize(f.size)}` : ''}</span>
              </span>
              <button type="button" onClick={() => onChange(files.filter((_, j) => j !== i))}
                className="state-layer inline-flex h-11 shrink-0 items-center gap-1 rounded-bo-pill px-3 text-bo-nav font-semibold text-bo-danger">
                <Icon name="delete" size={20} /> Remove<span className="sr-only"> {f.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {room > 0 && (
        <div>
          <input ref={input} type="file" multiple accept={FILE_ACCEPT} onChange={onPick} className="sr-only" tabIndex={-1} aria-hidden />
          <button type="button" onClick={() => input.current?.click()} disabled={!!busy}
            className="state-layer inline-flex h-11 items-center gap-1.5 rounded-bo-pill border border-bo-line px-4 text-bo-nav font-semibold disabled:opacity-60">
            <Icon name={busy ? 'progress_activity' : 'attach_file'} size={20} className={busy ? 'animate-spin' : undefined} />
            {busy ? `Uploading ${busy}…` : files.length ? 'Attach another file' : 'Attach a file'}
          </button>
        </div>
      )}
      <p className="text-bo-small text-bo-ink-muted">
        PDF, Word, Excel, PowerPoint, text, image or ZIP, up to {MAX_FILE_BYTES / 1024 / 1024} MB each, {MAX_FILES} at most.
        They show at the end of the email with a Download link. Anyone with the link can open the file.
      </p>
      {error && <p role="alert" className="text-bo-small text-bo-danger">{error}</p>}
      {busy && <span role="status" className="sr-only">Uploading {busy}</span>}
    </div>
  );
}
