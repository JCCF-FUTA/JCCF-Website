/**
 * npm run photos
 *
 * Turns the camera photos in "Fellowship info/" into web-sized WebP files and writes
 * content/photos.json, which the site reads (so it works on Vercel, where /public can't be listed).
 *
 *  1. Fellowship info/pictures/<any name>.jpg  →  public/photos/<name>.webp
 *     Site photos. The home page uses: "Hero image", "find a fellowship", "watch sermons",
 *     "history", "give". Replace a file (same name) and run this again to change a photo.
 *
 *  2. Fellowship photos  →  public/fellowships/photos/<slug>.webp
 *     Either a folder per fellowship, named after it, with any number of photos inside (any file names):
 *       Fellowship info/Fellowship images/LCF/…   (short name, full name, or the name's first word: "ECWA")
 *     The main picture (cards, page header) is the first landscape photo in the folder; a file whose
 *     name starts with "cover" or "main" always wins.
 *     Or single files named after the fellowship: "CYF.jpg", "CYF 2.jpg" (the un-numbered one is the main).
 *
 * Fellowship names come from content/fellowships.csv. Files that match no fellowship are listed.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';

const ROOT = process.cwd();
const SRC_SITE = path.join(ROOT, 'Fellowship info', 'pictures');
const SRC_FELLOWSHIP = path.join(ROOT, 'Fellowship info', 'Fellowship images');
const OUT_SITE = path.join(ROOT, 'public', 'photos');
const OUT_FELLOWSHIP = path.join(ROOT, 'public', 'fellowships', 'photos');
const MANIFEST = path.join(ROOT, 'content', 'photos.json');
const IMAGE = /\.(jpe?g|png|webp|avif|heic|tiff?)$/i;

const slugify = (s) =>
  s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** Image files in a folder, skipping exact duplicates ("DSC_2068 (1).jpg"); camera names (DSC_…) lose to named copies. */
function listImages(dir) {
  if (!fs.existsSync(dir)) return [];
  const files = fs.readdirSync(dir).filter((f) => IMAGE.test(f) && !f.startsWith('.'));
  const rank = (f) => (/\(\d+\)/.test(f) ? 2 : /^(dsc|img|photo)[_-]/i.test(f) ? 1 : 0);
  files.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, undefined, { numeric: true }));
  const seen = new Set();
  return files.filter((f) => {
    const hash = crypto.createHash('md5').update(fs.readFileSync(path.join(dir, f))).digest('hex');
    if (seen.has(hash)) return false;
    seen.add(hash);
    return true;
  });
}

async function toWebp(src, out, maxWidth) {
  const pipeline = sharp(src).rotate(); // respect the camera's orientation flag
  const info = await pipeline.clone().resize({ width: maxWidth, withoutEnlargement: true }).webp({ quality: 78 }).toFile(out);
  const tiny = await pipeline.clone().resize({ width: 20 }).webp({ quality: 40 }).toBuffer();
  return { width: info.width, height: info.height, lqip: `data:image/webp;base64,${tiny.toString('base64')}`, bytes: info.size };
}

function resetDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}

/** Landscape first (they fill cards and headers best), then name order; "cover…"/"main…" files first of all. */
function coverFirst(dir, files) {
  const score = (f) => {
    if (/^(cover|main)\b/i.test(f)) return 0;
    const { width = 1, height = 1 } = imageSize(path.join(dir, f));
    return width > height ? 1 : 2;
  };
  const scored = files.map((f) => ({ f, s: score(f) }));
  const best = Math.min(...scored.map((x) => x.s));
  const i = scored.findIndex((x) => x.s === best);
  return i > 0 ? [files[i], ...files.filter((_, j) => j !== i)] : files;
}

const sizes = new Map();
function imageSize(file) {
  return sizes.get(file) ?? {};
}

/* ── fellowships from the sheet ── */
function readFellowships() {
  const text = fs.readFileSync(path.join(ROOT, 'content', 'fellowships.csv'), 'utf8').replace(/^﻿/, '');
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [header, ...data] = rows.filter((r) => r.some((x) => x.trim()));
  const col = (r, name) => (r[header.indexOf(name)] ?? '').trim();
  return data.map((r) => ({ name: col(r, 'name'), shortName: col(r, 'short_name') })).filter((f) => f.name);
}

const run = async () => {
  const manifest = { site: {}, fellowships: {} };
  let total = 0;

  /* 1. site photos */
  resetDir(OUT_SITE);
  for (const file of listImages(SRC_SITE)) {
    const key = slugify(path.parse(file).name);
    const { bytes, ...meta } = await toWebp(path.join(SRC_SITE, file), path.join(OUT_SITE, `${key}.webp`), 2000);
    manifest.site[key] = { url: `/photos/${key}.webp`, alt: '', ...meta };
    total += bytes;
    console.log(`  site  ${file}  →  /photos/${key}.webp  (${Math.round(bytes / 1024)} KB)`);
  }

  /* 2. fellowship photos */
  const fellowships = readFellowships();
  const index = new Map();
  for (const f of fellowships) {
    const slug = slugify(f.shortName || f.name);
    const plainName = f.name.replace(/\s*\(.*?\)\s*/g, ' ');
    for (const k of [f.shortName, f.name, plainName, `${plainName} ${f.shortName}`, slug]) if (k) index.set(slugify(k), { ...f, slug });
  }
  // A folder name can also be the first word(s) of the full name ("ECWA" → ECWA Student Ministry), if only one fits.
  const byFolder = (name) => {
    const s = slugify(name);
    if (index.has(s)) return index.get(s);
    const hits = fellowships.filter((f) => slugify(f.name).startsWith(`${s}-`));
    return hits.length === 1 ? index.get(slugify(hits[0].name)) : undefined;
  };

  resetDir(OUT_FELLOWSHIP);
  const found = {};
  const unmatched = [];
  const folders = fs.existsSync(SRC_FELLOWSHIP) ? fs.readdirSync(SRC_FELLOWSHIP, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.')) : [];
  for (const d of folders) {
    const dir = path.join(SRC_FELLOWSHIP, d.name);
    const f = byFolder(d.name);
    if (!f) { unmatched.push(`${d.name}/ (folder)`); continue; }
    const files = listImages(dir);
    for (const file of files) sizes.set(path.join(dir, file), await sharp(path.join(dir, file)).rotate().metadata().then((m) => (m.orientation >= 5 ? { width: m.height, height: m.width } : m)));
    const entry = (found[f.slug] ??= { f, files: [] });
    entry.files.push(...coverFirst(dir, files).map((file, i) => ({ file: path.join(d.name, file), n: entry.files.length + i + 100 })));
  }
  for (const file of listImages(SRC_FELLOWSHIP)) {
    const base = path.parse(file).name.trim();
    const numbered = base.match(/^(.*?)[\s_-]*\(?(\d{1,2})\)?$/);
    const [stem, n] = numbered && numbered[1] ? [numbered[1], Number(numbered[2])] : [base, 0];
    const f = index.get(slugify(stem));
    if (!f) { unmatched.push(file); continue; }
    (found[f.slug] ??= { f, files: [] }).files.push({ file, n });
  }
  for (const { f, files } of Object.values(found)) {
    files.sort((a, b) => a.n - b.n || a.file.localeCompare(b.file));
    manifest.fellowships[f.slug] = [];
    for (const [i, { file }] of files.entries()) {
      const out = `${f.slug}${i ? `-${i + 1}` : ''}.webp`;
      const { bytes, ...meta } = await toWebp(path.join(SRC_FELLOWSHIP, file), path.join(OUT_FELLOWSHIP, out), 1600);
      manifest.fellowships[f.slug].push({ url: `/fellowships/photos/${out}`, alt: `${f.name}${f.shortName ? ` (${f.shortName})` : ''}`, ...meta });
      total += bytes;
      console.log(`  ${f.shortName || f.name}  ${file}  →  /fellowships/photos/${out}  (${Math.round(bytes / 1024)} KB)`);
    }
  }

  fs.writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`\nWrote content/photos.json: ${Object.keys(manifest.site).length} site photos, ${Object.keys(manifest.fellowships).length} fellowships with photos (${(total / 1048576).toFixed(1)} MB).`);
  if (unmatched.length) {
    console.warn(`\nThese files match no fellowship. Rename them to a short name or full name from content/fellowships.csv:\n  ${unmatched.join('\n  ')}`);
    console.warn(`Short names: ${fellowships.map((f) => f.shortName).filter(Boolean).join(', ')}`);
  }
};

run().catch((e) => { console.error(e); process.exit(1); });
