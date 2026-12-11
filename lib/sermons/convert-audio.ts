/**
 * Turns a recording (audio or video) into a small MP3 in the browser with ffmpeg.wasm, before it is uploaded.
 * Browser only, loaded by the sermon upload when a file needs it (AudioUpload.tsx), so nobody else downloads it.
 *
 * - ffmpeg runs in its own Web Worker (the page stays responsive) from the single-thread core, so the
 *   page needs no COOP/COEP headers. All of it (class, worker, core) is served by the site from /ffmpeg/
 *   (scripts/copy-ffmpeg.mjs); @ffmpeg/ffmpeg is only imported here for its types.
 * - The file is mounted (WORKERFS), not copied into memory: a 250 MB recording is read as ffmpeg goes.
 * - Output: MP3, mono, 44.1 kHz, at the bitrate the caller picks (audio-rules.ts bitrateFor). Video and
 *   cover art are dropped.
 * - Nothing partial ever comes back: only a finished file from a run that ended without error.
 */
import type { FFFSType, FFmpeg } from '@ffmpeg/ffmpeg';
import { isVideoFile } from './audio-rules';

export class ConversionCancelled extends Error {
  constructor() { super('Cancelled'); }
}

const clock = (h: string, m: string, s: string) => Number(h) * 3600 + Number(m) * 60 + Number(s);
const DURATION = /Duration: (\d+):(\d\d):(\d\d(?:\.\d+)?)/;
const TIME = /time=\s*(\d+):(\d\d):(\d\d(?:\.\d+)?)/;

/** The length the browser itself reads from the file (quick, nothing to download). null when it can't. */
export function probeDuration(file: File, timeoutMs = 15_000): Promise<number | null> {
  return new Promise((resolve) => {
    const el = document.createElement(isVideoFile(file.name, file.type) ? 'video' : 'audio');
    const url = URL.createObjectURL(file);
    let settled = false;
    const done = (v: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      el.removeAttribute('src');
      el.load();
      URL.revokeObjectURL(url);
      resolve(v);
    };
    const timer = setTimeout(() => done(null), timeoutMs);
    el.preload = 'metadata';
    el.muted = true;
    el.onloadedmetadata = () => done(Number.isFinite(el.duration) && el.duration > 0 ? el.duration : null);
    el.onerror = () => done(null);
    el.src = url;
  });
}

/** A phone or tablet, or a device that says it has 4 GB of memory or less. */
export function isPhoneOrLowMemory() {
  const nav = navigator as Navigator & { deviceMemory?: number; userAgentData?: { mobile?: boolean } };
  if (nav.userAgentData?.mobile) return true;
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent)) return true;
  if (nav.maxTouchPoints > 1 && /Macintosh/.test(nav.userAgent)) return true; // iPad asking for the desktop site
  return typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 4;
}

export type Converter = {
  /** The length ffmpeg reads from the file, for when the browser couldn't tell. */
  duration(): Promise<number | null>;
  /** Make the MP3. onProgress gets the seconds of audio done so far. */
  convert(kbps: number, onProgress: (doneSec: number) => void): Promise<File>;
  close(): void;
};

/**
 * Load ffmpeg in a worker and open the file. Cancelling (signal) stops the worker at once; every pending
 * call then rejects with ConversionCancelled.
 */
export async function openConverter(file: File, signal: AbortSignal): Promise<Converter> {
  // Absolute URLs, from the site itself. The class is loaded as it is, not bundled: Turbopack can't follow
  // `new Worker(new URL(variable, import.meta.url))`, and unbundled that resolves against /ffmpeg/.
  const base = `${location.origin}/ffmpeg`;
  const { FFmpeg } = (await import(/* webpackIgnore: true */ `${base}/classes.js`)) as { FFmpeg: new () => FFmpeg };
  const ff = new FFmpeg();
  const stop = () => ff.terminate();
  signal.addEventListener('abort', stop, { once: true });
  const guard = async <T>(p: Promise<T>): Promise<T> => {
    try {
      const v = await p;
      if (signal.aborted) throw new ConversionCancelled();
      return v;
    } catch (e) {
      throw signal.aborted ? new ConversionCancelled() : e;
    }
  };
  if (signal.aborted) throw new ConversionCancelled();

  let lastDuration: number | null = null;
  let onTime: ((s: number) => void) | null = null;
  ff.on('log', ({ message }) => {
    const d = DURATION.exec(message);
    if (d) lastDuration = clock(d[1], d[2], d[3]);
    const t = TIME.exec(message);
    if (t && onTime) onTime(clock(t[1], t[2], t[3]));
  });

  await guard(ff.load({ classWorkerURL: `${base}/worker.js`, coreURL: `${base}/ffmpeg-core.js`, wasmURL: `${base}/ffmpeg-core.wasm` }));
  await guard(ff.createDir('/in'));
  await guard(ff.mount('WORKERFS' as FFFSType, { files: [file] }, '/in'));
  const input = `/in/${file.name}`;

  return {
    async duration() {
      lastDuration = null;
      // With no output ffmpeg stops after reading the file's header, which logs "Duration: …".
      await guard(ff.exec(['-hide_banner', '-i', input]));
      return lastDuration && lastDuration > 0 ? lastDuration : null;
    },
    async convert(kbps, onProgress) {
      onTime = onProgress;
      const code = await guard(ff.exec([
        '-hide_banner', '-nostdin', '-i', input,
        '-map', '0:a:0', '-vn', '-map_metadata', '-1',
        '-ac', '1', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', `${kbps}k`,
        '/out.mp3',
      ]));
      onTime = null;
      if (code !== 0) throw new Error(`ffmpeg stopped with code ${code}`);
      const data = await guard(ff.readFile('/out.mp3'));
      if (!(data instanceof Uint8Array) || data.byteLength < 1024) throw new Error('ffmpeg made no audio');
      const name = `${file.name.replace(/\.[^.]+$/, '') || 'sermon'}.mp3`;
      return new File([data as Uint8Array<ArrayBuffer>], name, { type: 'audio/mpeg' });
    },
    close() {
      signal.removeEventListener('abort', stop);
      ff.terminate();
    },
  };
}
