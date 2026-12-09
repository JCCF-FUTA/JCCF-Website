/**
 * What a sermon audio file may be, shared by the browser (checked before uploading) and the server (checked
 * again before it signs the upload). Cloudinary's free plan takes audio and video files up to 100 MB.
 */
export const MAX_AUDIO_MB = 100;
export const MAX_AUDIO_BYTES = MAX_AUDIO_MB * 1024 * 1024;

/** Formats every phone browser plays. Phones record M4A (iPhone) or MP3; WAV is too big to stream on data. */
export const AUDIO_EXTENSIONS = ['mp3', 'm4a', 'aac'] as const;

export const AUDIO_TIP = 'Export as MP3, mono, 64–96 kbps — a one-hour sermon becomes about 30–45 MB.';

/** Cloudinary takes big files in pieces; every piece but the last must be at least 5 MB. */
export const CHUNK_BYTES = 6 * 1024 * 1024;

export const audioExtension = (name: string) => name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? '';

/** null when the file can be uploaded, otherwise what to tell the person. */
export function audioProblem(name: string, size: number, type = ''): string | null {
  const ext = audioExtension(name);
  const isAudio = (AUDIO_EXTENSIONS as readonly string[]).includes(ext) && (!type || type.startsWith('audio/') || type === 'video/mp4');
  if (!isAudio) return `“${name}” isn’t an MP3 or M4A audio file. ${AUDIO_TIP}`;
  if (!(size > 0)) return `“${name}” is empty.`;
  if (size > MAX_AUDIO_BYTES) return `“${name}” is ${Math.round(size / 1024 / 1024)} MB; the limit is ${MAX_AUDIO_MB} MB. ${AUDIO_TIP}`;
  return null;
}

/** "1:02:15" or "52:10" → seconds; a plain number is seconds. null when it can't be read. */
export function parseDuration(v: string): number | null {
  const s = v.trim();
  if (!s) return null;
  if (/^\d+$/.test(s)) return Number(s);
  const m = /^(?:(\d+):)?([0-5]?\d):([0-5]\d)$/.exec(s);
  if (!m) return null;
  return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

/** 3735 → "1:02:15", 3130 → "52:10" */
export function formatDuration(sec: number) {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}

/** The 11-character video ID from a YouTube link (watch, youtu.be, live, shorts, embed) or the ID itself. */
export function youtubeIdFrom(v: string): string | null {
  const s = v.trim();
  if (!s) return null;
  if (/^[\w-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s);
    const host = u.hostname.replace(/^(www|m|music)\./, '');
    if (host === 'youtu.be') return /^[\w-]{11}$/.test(u.pathname.slice(1)) ? u.pathname.slice(1) : null;
    if (host !== 'youtube.com' && host !== 'youtube-nocookie.com') return null;
    const id = u.searchParams.get('v') ?? u.pathname.match(/^\/(?:live|shorts|embed)\/([\w-]{11})/)?.[1] ?? null;
    return id && /^[\w-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}
