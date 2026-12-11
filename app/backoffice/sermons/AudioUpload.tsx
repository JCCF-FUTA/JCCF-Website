'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import {
  AUDIO_TIP, audioProblem, BIG_ON_PHONE, bitrateFor, CONVERT_FAILED, expectedMp3Bytes, formatDuration, formatMb, isVideoFile,
  MAX_AUDIO_BYTES, MAX_SOURCE_MB, needsConversion, SOURCE_TOO_BIG, sourceProblem, TOO_LONG, VIDEO_REMINDER,
} from '@/lib/sermons/audio-rules';
import { uploadInChunks, UploadPaused } from '@/lib/sermons/chunked-upload';
import { isPhoneOrLowMemory, openConverter, probeDuration, type Converter } from '@/lib/sermons/convert-audio';
import { audioUploadTicket, type AudioTicket } from './actions';

export type UploadedAudio = { url: string; sizeMb: number; durationSec?: number };

/** Set when the file was converted here first: the original's size, and whether it was a video. */
type Converted = { original: number; video: boolean; durationSec: number | null };

type Job = { file: File; ticket: Extract<AudioTicket, { ok: true }>; uploadId: string; next: number; converted: Converted | null };
type State =
  | { phase: 'idle' }
  | { phase: 'warn'; file: File }
  | { phase: 'preparing'; name: string; original: number; loading: boolean; durationSec: number | null; kbps: number | null; doneSec: number; startedAt: number | null }
  | { phase: 'uploading'; name: string; sent: number; total: number; converted: Converted | null }
  | { phase: 'paused'; name: string; sent: number; total: number; error: string; converted: Converted | null }
  | { phase: 'done'; name: string; total: number; converted: Converted | null }
  | { phase: 'error'; error: string; tip: boolean };

/** A message for the person, shown as it is (not the "couldn't prepare" one). */
class Refused extends Error {}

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

/** 250 → "about 5 min left"; under a minute → "less than a minute left". */
function timeLeft(sec: number) {
  if (sec < 60) return 'less than a minute left';
  const m = Math.round(sec / 60);
  return m < 60 ? `about ${m} min left` : `about ${Math.floor(m / 60)} h ${m % 60} min left`;
}

function Bar({ pct, label }: { pct: number; label: string }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-2 overflow-hidden rounded-full bg-surface-container-high">
      <div className="h-full rounded-full bg-primary transition-[width] duration-300 ease-standard" style={{ width: `${pct}%` }} />
    </div>
  );
}

const outlineButton = 'state-layer inline-flex h-10 items-center gap-1.5 rounded-full border border-outline-variant bg-surface px-4 text-label-lg font-semibold';
const filledButton = 'state-layer inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-label-lg font-semibold text-on-primary';

/**
 * Sermon audio upload, straight from the browser to Cloudinary (a signed upload: the server signs, the secret
 * never reaches the browser). Big files go in 6 MB pieces; a piece that fails is tried again by itself, and
 * if the connection stays down the upload pauses with a Retry button that carries on from that piece.
 *
 * Anything but an MP3 under 100 MB (up to 250 MB, audio or video) is first made into a small MP3 here, with
 * ffmpeg.wasm (lib/sermons/convert-audio.ts): step 1 "Preparing your audio", step 2 "Uploading". Only the
 * finished MP3 is ever uploaded.
 */
export function AudioUpload({ title, date, onUploaded, onBusyChange, disabled }: { title: string; date: string; onUploaded: (a: UploadedAudio) => void; onBusyChange?: (busy: boolean) => void; disabled?: boolean }) {
  const [state, setState] = useState<State>({ phase: 'idle' });
  const job = useRef<Job | null>(null);
  const abort = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function run() {
    const j = job.current;
    if (!j) return;
    const name = j.file.name;
    const total = j.file.size;
    const converted = j.converted;
    setState({ phase: 'uploading', name, sent: j.next, total, converted });
    try {
      const result = await uploadInChunks({
        size: total,
        from: j.next,
        send: (start, end, onProgress) => sendChunk(j, start, end, onProgress),
        onProgress: (sent) => setState({ phase: 'uploading', name, sent, total, converted }),
      });
      const url = typeof result.secure_url === 'string' ? result.secure_url : null;
      job.current = null;
      if (!url) { setState({ phase: 'error', error: 'Cloudinary finished but sent no link back. Try again.', tip: false }); return; }
      const seconds = typeof result.duration === 'number' ? result.duration : converted?.durationSec;
      onUploaded({ url, sizeMb: Math.round((total / 1024 / 1024) * 10) / 10, durationSec: seconds ? Math.round(seconds) : undefined });
      setState({ phase: 'done', name, total, converted });
    } catch (err) {
      if (err instanceof UploadPaused) {
        j.next = err.from;
        setState({ phase: 'paused', name, sent: err.from, total, error: err.message, converted });
      } else {
        job.current = null;
        setState({ phase: 'error', error: `Cloudinary refused the file: ${(err as Error).message}`, tip: true });
      }
    }
  }

  async function upload(file: File, converted: Converted | null) {
    const problem = audioProblem(file.name, file.size, file.type);
    if (problem) { setState({ phase: 'error', error: problem, tip: true }); return; }
    const ticket = await audioUploadTicket({ name: file.name, size: file.size, type: file.type, title, date });
    if (!ticket.ok) { setState({ phase: 'error', error: ticket.error, tip: false }); return; }
    job.current = { file, ticket, uploadId: crypto.randomUUID(), next: 0, converted };
    await run();
  }

  /** Step 1: make the MP3. Only a finished file goes on to step 2. */
  async function prepare(file: File) {
    const ctrl = new AbortController();
    abort.current = ctrl;
    const base = { phase: 'preparing', name: file.name, original: file.size, doneSec: 0, startedAt: null } as const;
    let conv: Converter | null = null;
    try {
      setState({ ...base, loading: true, durationSec: null, kbps: null });
      let durationSec = await probeDuration(file);
      let kbps = durationSec ? bitrateFor(durationSec) : null;
      if (durationSec && kbps == null) throw new Refused(TOO_LONG);
      setState({ ...base, loading: true, durationSec, kbps });
      conv = await openConverter(file, ctrl.signal);
      if (!durationSec) {
        durationSec = await conv.duration();
        kbps = bitrateFor(durationSec);
        if (kbps == null) throw new Refused(TOO_LONG);
      }
      const startedAt = Date.now();
      setState({ ...base, loading: false, durationSec, kbps, startedAt });
      const mp3 = await conv.convert(kbps!, (doneSec) => setState((s) => (s.phase === 'preparing' ? { ...s, doneSec } : s)));
      conv.close();
      conv = null;
      // Length unknown beforehand and it came out too big: don't send something Cloudinary would refuse.
      if (mp3.size > MAX_AUDIO_BYTES) throw new Refused(TOO_LONG);
      if (ctrl.signal.aborted) return;
      abort.current = null;
      await upload(mp3, { original: file.size, video: isVideoFile(file.name, file.type), durationSec });
    } catch (err) {
      conv?.close();
      if (ctrl.signal.aborted) { setState({ phase: 'idle' }); return; }
      if (err instanceof Refused) { setState({ phase: 'error', error: err.message, tip: false }); return; }
      console.error('[sermon audio] could not convert', err);
      setState({ phase: 'error', error: CONVERT_FAILED, tip: false });
    } finally {
      if (abort.current === ctrl) abort.current = null;
    }
  }

  async function choose(file: File | undefined) {
    if (!file) return;
    const problem = sourceProblem(file.name, file.size, file.type);
    if (problem) { setState({ phase: 'error', error: problem, tip: problem !== SOURCE_TOO_BIG }); return; }
    if (!needsConversion(file.name, file.size)) { await upload(file, null); return; }
    if (file.size > MAX_AUDIO_BYTES && isPhoneOrLowMemory()) { setState({ phase: 'warn', file }); return; }
    await prepare(file);
  }

  const working = state.phase === 'preparing' || state.phase === 'uploading' || state.phase === 'paused';
  useEffect(() => { onBusyChange?.(working); }, [working, onBusyChange]);

  // Leaving now would lose the work: the browser asks first.
  useEffect(() => {
    if (!working) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [working]);

  // Closing the form stops a conversion that is still running.
  useEffect(() => () => abort.current?.abort(), []);

  // Back online while paused: carry on by itself.
  useEffect(() => {
    const resume = () => { if (job.current) void run(); };
    window.addEventListener('online', resume);
    return () => window.removeEventListener('online', resume);
  });

  const busy = state.phase === 'preparing' || state.phase === 'uploading';
  const sizes = (c: Converted, total: number, done = false) => `Original: ${formatMb(c.original)} → ${done ? 'Uploaded' : 'Uploading'}: ${formatMb(total)}`;

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-dashed border-outline-variant p-4">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={disabled || busy || state.phase === 'warn'}
          onClick={() => input.current?.click()}
          className="state-layer inline-flex h-11 items-center gap-1.5 rounded-full border border-outline-variant bg-surface px-5 text-label-lg font-semibold disabled:opacity-50"
        >
          <Icon name="upload" size={20} /> {state.phase === 'done' ? 'Upload a different file' : 'Choose the audio file'}
        </button>
        <span className="text-body-sm text-on-surface-variant">Audio or video, up to {MAX_SOURCE_MB} MB. Big files are made into a small MP3 here first.</span>
        <input ref={input} type="file" accept=".mp3,.m4a,.aac,.wav,.ogg,.opus,.mp4,.mov,.webm,audio/*,video/mp4,video/quicktime,video/webm" className="sr-only" tabIndex={-1}
          onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ''; }} />
      </div>

      {state.phase === 'warn' && (
        <div role="alert" className="flex flex-col gap-3 rounded-lg bg-surface-container-high p-4 text-body-md">
          <p className="flex items-start gap-2"><Icon name="error" size={20} className="mt-0.5 shrink-0" /> {BIG_ON_PHONE}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void prepare(state.file)} className={filledButton}>Continue anyway</button>
            <button type="button" onClick={() => setState({ phase: 'idle' })} className={outlineButton}>Cancel</button>
          </div>
        </div>
      )}

      {state.phase === 'preparing' && (() => {
        const pct = state.durationSec ? Math.min(99, Math.floor((state.doneSec / state.durationSec) * 100)) : 0;
        const elapsed = state.startedAt ? (Date.now() - state.startedAt) / 1000 : 0;
        const eta = pct >= 2 && elapsed > 3 ? (elapsed * (100 - pct)) / pct : null;
        return (
          <div className="flex flex-col gap-2">
            <span className="text-label-md font-semibold text-on-surface-variant">Step 1 of 2</span>
            <div className="flex justify-between gap-3 text-body-sm">
              <span className="font-semibold">Preparing your audio</span>
              <span className="shrink-0 tabular-nums">{state.loading ? 'Starting…'
                : state.durationSec ? `${pct}%${eta != null ? ` · ${timeLeft(eta)}` : ''}`
                : `${formatDuration(state.doneSec)} done`}</span>
            </div>
            <Bar pct={pct} label="Preparing the audio" />
            <p className="text-body-sm text-on-surface-variant">
              <span className="break-all">{state.name}</span>
              {state.durationSec && state.kbps
                ? ` (${formatDuration(state.durationSec)}, ${formatMb(state.original)}) becomes an MP3 of about ${formatMb(expectedMp3Bytes(state.durationSec, state.kbps))} (${state.kbps} kbps, mono).`
                : ` (${formatMb(state.original)}) becomes a small MP3.`}
              {state.loading && ' The converter loads the first time (about 32 MB).'}
            </p>
            <p className="text-body-sm text-on-surface-variant">Keep this page open. Nothing is uploaded until this step is finished.</p>
            <div>
              <button type="button" onClick={() => abort.current?.abort()} className={outlineButton}>
                <Icon name="close" size={20} /> Cancel
              </button>
            </div>
          </div>
        );
      })()}

      {(state.phase === 'uploading' || state.phase === 'paused') && (() => {
        const pct = state.total ? Math.floor((state.sent / state.total) * 100) : 0;
        return (
          <div className="flex flex-col gap-2">
            {state.converted && <span className="text-label-md font-semibold text-on-surface-variant">Step 2 of 2</span>}
            <div className="flex justify-between gap-3 text-body-sm">
              <span className={state.converted ? 'font-semibold' : 'truncate'}>{state.converted ? 'Uploading' : state.name}</span>
              <span className="shrink-0 tabular-nums">{pct}% · {Math.round(state.sent / 1024 / 1024)} of {Math.round(state.total / 1024 / 1024)} MB</span>
            </div>
            <Bar pct={pct} label="Upload progress" />
            {state.converted && <p className="text-body-sm text-on-surface-variant tabular-nums">{sizes(state.converted, state.total)}</p>}
            {state.phase === 'uploading' && <p className="text-body-sm text-on-surface-variant">Keep this page open until it reaches 100%.</p>}
            {state.phase === 'paused' && (
              <div role="alert" className="flex flex-wrap items-center gap-3 text-body-md">
                <span>{state.error} The upload is paused at {pct}%; it carries on from there.</span>
                <button type="button" onClick={() => void run()} className={filledButton}>
                  <Icon name="refresh" size={20} /> Retry
                </button>
              </div>
            )}
          </div>
        );
      })()}

      {state.phase === 'done' && (
        <div role="status" className="flex flex-col gap-1 text-body-md">
          <p className="flex items-center gap-2 text-[#0b5a28]"><Icon name="check_circle" size={20} /> {state.name} uploaded. Save the sermon to publish it.</p>
          {state.converted && <p className="text-body-sm text-on-surface-variant tabular-nums">{sizes(state.converted, state.total, true)}</p>}
          {state.converted?.video && <p className="flex items-start gap-2 font-semibold"><Icon name="info" size={20} className="mt-0.5 shrink-0" /> {VIDEO_REMINDER}</p>}
        </div>
      )}
      {state.phase === 'error' && (
        <div role="alert" className="text-body-md text-error">
          <p>{state.error}</p>
          {state.tip && !state.error.includes(AUDIO_TIP) && <p className="mt-1 text-on-surface-variant">Tip: {AUDIO_TIP}</p>}
        </div>
      )}
    </div>
  );
}
