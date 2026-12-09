'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { AUDIO_TIP, audioProblem, MAX_AUDIO_MB } from '@/lib/sermons/audio-rules';
import { uploadInChunks, UploadPaused } from '@/lib/sermons/chunked-upload';
import { audioUploadTicket, type AudioTicket } from './actions';

export type UploadedAudio = { url: string; sizeMb: number; durationSec?: number };

type Job = { file: File; ticket: Extract<AudioTicket, { ok: true }>; uploadId: string; next: number };
type State =
  | { phase: 'idle' }
  | { phase: 'uploading'; name: string; sent: number; total: number }
  | { phase: 'paused'; name: string; sent: number; total: number; error: string }
  | { phase: 'done'; name: string }
  | { phase: 'error'; error: string };

/** Send one piece to Cloudinary; resolves with its JSON. 4xx answers (except timeouts) are marked fatal. */
function sendChunk(job: Job, start: number, end: number, onProgress: (loaded: number) => void): Promise<Record<string, unknown>> {
  const body = new FormData();
  for (const [k, v] of Object.entries(job.ticket.fields)) body.append(k, v);
  body.append('file', job.file.slice(start, end), job.file.name);
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', job.ticket.url);
    xhr.setRequestHeader('X-Unique-Upload-Id', job.uploadId);
    xhr.setRequestHeader('Content-Range', `bytes ${start}-${end - 1}/${job.file.size}`);
    xhr.upload.onprogress = (e) => onProgress(e.loaded);
    xhr.onload = () => {
      let json: Record<string, unknown> = {};
      try { json = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
      if (xhr.status >= 200 && xhr.status < 300) return resolve(json);
      const msg = (json.error as { message?: string } | undefined)?.message ?? `HTTP ${xhr.status}`;
      reject(Object.assign(new Error(msg), { fatal: xhr.status >= 400 && xhr.status < 500 && xhr.status !== 408 && xhr.status !== 429 }));
    };
    xhr.onerror = () => reject(new Error('The connection dropped.'));
    xhr.ontimeout = () => reject(new Error('The connection timed out.'));
    xhr.send(body);
  });
}

/**
 * Sermon audio upload, straight from the browser to Cloudinary (a signed upload: the server signs, the secret
 * never reaches the browser). Big files go in 6 MB pieces; a piece that fails is tried again by itself, and
 * if the connection stays down the upload pauses with a Retry button that carries on from that piece.
 */
export function AudioUpload({ title, date, onUploaded, onBusyChange, disabled }: { title: string; date: string; onUploaded: (a: UploadedAudio) => void; onBusyChange?: (busy: boolean) => void; disabled?: boolean }) {
  const [state, setState] = useState<State>({ phase: 'idle' });
  const job = useRef<Job | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function run() {
    const j = job.current;
    if (!j) return;
    const name = j.file.name;
    const total = j.file.size;
    setState({ phase: 'uploading', name, sent: j.next, total });
    try {
      const result = await uploadInChunks({
        size: total,
        from: j.next,
        send: (start, end, onProgress) => sendChunk(j, start, end, onProgress),
        onProgress: (sent) => setState({ phase: 'uploading', name, sent, total }),
      });
      const url = typeof result.secure_url === 'string' ? result.secure_url : null;
      job.current = null;
      if (!url) { setState({ phase: 'error', error: 'Cloudinary finished but sent no link back. Try again.' }); return; }
      onUploaded({ url, sizeMb: Math.round((total / 1024 / 1024) * 10) / 10, durationSec: typeof result.duration === 'number' ? Math.round(result.duration) : undefined });
      setState({ phase: 'done', name });
    } catch (err) {
      if (err instanceof UploadPaused) {
        j.next = err.from;
        setState({ phase: 'paused', name, sent: err.from, total, error: err.message });
      } else {
        job.current = null;
        setState({ phase: 'error', error: `Cloudinary refused the file: ${(err as Error).message}` });
      }
    }
  }

  const unfinished = state.phase === 'uploading' || state.phase === 'paused';
  useEffect(() => { onBusyChange?.(unfinished); }, [unfinished, onBusyChange]);

  // Back online while paused: carry on by itself.
  useEffect(() => {
    const resume = () => { if (job.current) void run(); };
    window.addEventListener('online', resume);
    return () => window.removeEventListener('online', resume);
  });

  async function choose(file: File | undefined) {
    if (!file) return;
    const problem = audioProblem(file.name, file.size, file.type);
    if (problem) { setState({ phase: 'error', error: problem }); return; }
    const ticket = await audioUploadTicket({ name: file.name, size: file.size, type: file.type, title, date });
    if (!ticket.ok) { setState({ phase: 'error', error: ticket.error }); return; }
    job.current = { file, ticket, uploadId: crypto.randomUUID(), next: 0 };
    await run();
  }

  const pct = 'total' in state && state.total ? Math.floor((state.sent / state.total) * 100) : 0;
  const busy = state.phase === 'uploading';

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-dashed border-outline-variant p-4">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={disabled || busy}
          onClick={() => input.current?.click()}
          className="state-layer inline-flex h-11 items-center gap-1.5 rounded-full border border-outline-variant bg-surface px-5 text-label-lg font-semibold disabled:opacity-50"
        >
          <Icon name="upload" size={20} /> {state.phase === 'done' ? 'Upload a different file' : 'Choose the audio file'}
        </button>
        <span className="text-body-sm text-on-surface-variant">MP3 or M4A, up to {MAX_AUDIO_MB} MB.</span>
        <input ref={input} type="file" accept=".mp3,.m4a,.aac,audio/mpeg,audio/mp4,audio/aac" className="sr-only" tabIndex={-1}
          onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ''; }} />
      </div>

      {(state.phase === 'uploading' || state.phase === 'paused') && (
        <div className="flex flex-col gap-2">
          <div className="flex justify-between gap-3 text-body-sm">
            <span className="truncate">{state.name}</span>
            <span className="shrink-0 tabular-nums">{pct}% · {Math.round(state.sent / 1024 / 1024)} of {Math.round(state.total / 1024 / 1024)} MB</span>
          </div>
          <div role="progressbar" aria-label="Upload progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-2 overflow-hidden rounded-full bg-surface-container-high">
            <div className="h-full rounded-full bg-primary transition-[width] duration-300 ease-standard" style={{ width: `${pct}%` }} />
          </div>
          {state.phase === 'uploading' && <p className="text-body-sm text-on-surface-variant">Keep this page open until it reaches 100%.</p>}
          {state.phase === 'paused' && (
            <div role="alert" className="flex flex-wrap items-center gap-3 text-body-md">
              <span>{state.error} The upload is paused at {pct}%; it carries on from there.</span>
              <button type="button" onClick={() => void run()} className="state-layer inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-label-lg font-semibold text-on-primary">
                <Icon name="refresh" size={20} /> Retry
              </button>
            </div>
          )}
        </div>
      )}
      {state.phase === 'done' && <p role="status" className="flex items-center gap-2 text-body-md text-[#0b5a28]"><Icon name="check_circle" size={20} /> {state.name} uploaded. Save the sermon to publish it.</p>}
      {state.phase === 'error' && (
        <div role="alert" className="text-body-md text-error">
          <p>{state.error}</p>
          {!state.error.includes(AUDIO_TIP) && <p className="mt-1 text-on-surface-variant">Tip: {AUDIO_TIP}</p>}
        </div>
      )}
    </div>
  );
}

