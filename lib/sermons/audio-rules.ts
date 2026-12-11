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

/*
 * Big recordings are turned into a small MP3 in the browser before uploading (lib/sermons/convert-audio.ts).
 * These rules decide what may be chosen, what is converted and at which quality.
 */

/** What may be chosen: audio, and video (only its sound is kept). */
export const SOURCE_EXTENSIONS = ['mp3', 'm4a', 'aac', 'wav', 'ogg', 'opus', 'mp4', 'mov', 'webm'] as const;
const VIDEO_EXTENSIONS = ['mp4', 'mov'];
export const MAX_SOURCE_MB = 250;
export const MAX_SOURCE_BYTES = MAX_SOURCE_MB * 1024 * 1024;
export const SOURCE_TOO_BIG = `This file is over ${MAX_SOURCE_MB} MB. Trim or export it as an MP3 first.`;

/** The MP3 made in the browser stays under this, safely inside Cloudinary's 100 MB. */
export const OUTPUT_BUDGET_MB = 95;
export const OUTPUT_BUDGET_BYTES = OUTPUT_BUDGET_MB * 1024 * 1024;

export const CONVERT_FAILED = 'We couldn’t prepare this file on this device. Try a laptop, or export it as an MP3 (mono, 64 kbps) and upload that.';
export const BIG_ON_PHONE = 'Large files are best uploaded from a laptop. Your phone may freeze.';
export const VIDEO_REMINDER = 'Only the sound was uploaded. Add the YouTube link for the video.';

/** null when the file can be chosen, otherwise what to tell the person. */
export function sourceProblem(name: string, size: number, type = ''): string | null {
  const ext = audioExtension(name);
  const known = (SOURCE_EXTENSIONS as readonly string[]).includes(ext) && (!type || /^(audio|video)\//.test(type) || type === 'application/ogg');
  if (!known) return `“${name}” isn’t an audio or video file we can use (MP3, M4A, AAC, WAV, OGG, Opus, MP4, MOV or WebM).`;
  if (!(size > 0)) return `“${name}” is empty.`;
  if (size > MAX_SOURCE_BYTES) return SOURCE_TOO_BIG;
  return null;
}

/** An MP3 under 100 MB goes up as it is; everything else is turned into an MP3 first. */
export const needsConversion = (name: string, size: number) => !(audioExtension(name) === 'mp3' && size <= MAX_AUDIO_BYTES);

/** A video file: only its sound is uploaded. WebM counts when the browser says it's video. */
export const isVideoFile = (name: string, type = '') => VIDEO_EXTENSIONS.includes(audioExtension(name)) || type.startsWith('video/');

/** Size of a constant-bitrate MP3: kbps × seconds, plus 1% for frame headers and 64 KB for tags. */
export const expectedMp3Bytes = (seconds: number, kbps: number) => Math.ceil(seconds * kbps * 125 * 1.01 + 64 * 1024);

/** Up to 2 h 10 min at 96 kbps, up to 3 h 15 min at 64 kbps, then 48 kbps. */
const BITRATE_TIERS = [
  { upTo: 2 * 3600 + 10 * 60, kbps: 96 },
  { upTo: 3 * 3600 + 15 * 60, kbps: 64 },
  { upTo: Infinity, kbps: 48 },
] as const;

/**
 * The MP3 bitrate for a recording this long (mono, 44.1 kHz). Unknown length → 48 kbps (the size is checked
 * after converting). Over about 4½ hours even 48 kbps passes 95 MB, so it steps down to 40, then 32;
 * null when even 32 kbps won't fit (over about 6 hours): the file must be trimmed first.
 */
export function bitrateFor(seconds: number | null): number | null {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return 48;
  const tier = BITRATE_TIERS.find((t) => seconds <= t.upTo)!.kbps;
  for (const kbps of [tier, 40, 32]) if (kbps <= tier && expectedMp3Bytes(seconds, kbps) <= OUTPUT_BUDGET_BYTES) return kbps;
  return null;
}

export const TOO_LONG = 'This recording is too long to fit in one upload, even at low quality. Trim it into parts first.';

/** 249_561_088 → "238 MB"; under 10 MB with one decimal. */
export const formatMb = (bytes: number) => {
  const mb = bytes / 1024 / 1024;
  return `${mb < 10 ? Math.round(mb * 10) / 10 : Math.round(mb)} MB`;
};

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
