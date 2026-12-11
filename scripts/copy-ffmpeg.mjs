/**
 * Copies ffmpeg.wasm (single-thread core) into public/ffmpeg/ so the backoffice serves it itself: no CDN,
 * and the versions always match package.json. Runs before `next dev` and `next build`; public/ffmpeg/ is
 * not committed (the .wasm is 31 MB).
 *
 * Used only by the sermon upload page (lib/sermons/convert-audio.ts), which loads it when a file needs
 * converting. next.config.ts gives /ffmpeg/* the CSP that allows WebAssembly.
 */
import { copyFileSync, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// @ffmpeg/ffmpeg doesn't export its package.json, so the packages are found in node_modules directly.
const root = (pkg) => join(process.cwd(), 'node_modules', pkg);
const out = join(process.cwd(), 'public', 'ffmpeg');
mkdirSync(out, { recursive: true });

const files = [
  // The FFmpeg class (loaded at run time, not bundled: Turbopack can't follow how it starts its worker),
  // the worker that runs ffmpeg, and the modules they import.
  [join(root('@ffmpeg/ffmpeg'), 'dist/esm'), ['classes.js', 'worker.js', 'const.js', 'errors.js', 'utils.js']],
  // ffmpeg itself: the single-thread build, so no SharedArrayBuffer and no COOP/COEP headers.
  [join(root('@ffmpeg/core'), 'dist/esm'), ['ffmpeg-core.js', 'ffmpeg-core.wasm']],
];
for (const [from, names] of files) {
  for (const name of names) {
    const src = join(from, name);
    const dest = join(out, name);
    let same = false;
    try { same = statSync(dest).size === statSync(src).size && statSync(dest).mtimeMs >= statSync(src).mtimeMs; } catch { /* not there yet */ }
    if (!same) copyFileSync(src, dest);
  }
}
console.log('ffmpeg.wasm copied to public/ffmpeg/');
