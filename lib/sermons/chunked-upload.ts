import { CHUNK_BYTES } from './audio-rules';

/** A piece failed in a way retrying won't fix (Cloudinary refused the file). */
export class UploadRefused extends Error {}
/** The connection stayed down: call `upload` again with `from` to carry on from this piece. */
export class UploadPaused extends Error {
  constructor(message: string, readonly from: number) { super(message); }
}

export type SendChunk = (start: number, end: number, onProgress: (loaded: number) => void) => Promise<Record<string, unknown>>;

/**
 * Upload `size` bytes in CHUNK_BYTES pieces, starting at `from`. A piece that fails is tried again after each
 * of `waits` (ms); after the last one the upload pauses (UploadPaused, with where to carry on). Resolves with
 * the last piece's response, which for Cloudinary is the finished upload. `send` throws an error with
 * `fatal: true` for a refusal (4xx) that retrying won't fix.
 */
export async function uploadInChunks(opts: {
  size: number;
  from?: number;
  send: SendChunk;
  onProgress?: (sent: number) => void;
  waits?: number[];
  sleep?: (ms: number) => Promise<void>;
}): Promise<Record<string, unknown>> {
  const { size, send, onProgress, waits = [2000, 5000, 10000] } = opts;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let next = opts.from ?? 0;
  let last: Record<string, unknown> = {};
  while (next < size) {
    const start = next;
    const end = Math.min(start + CHUNK_BYTES, size);
    for (let attempt = 0; ; attempt++) {
      try {
        last = await send(start, end, (loaded) => onProgress?.(start + loaded));
        break;
      } catch (err) {
        const e = err as Error & { fatal?: boolean };
        if (e.fatal) throw new UploadRefused(e.message);
        if (attempt >= waits.length) throw new UploadPaused(e.message, start);
        await sleep(waits[attempt]);
      }
    }
    next = end;
    onProgress?.(next);
  }
  return last;
}
