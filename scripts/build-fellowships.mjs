/**
 * npm run fellowships   (also runs before `npm run dev` and `npm run build`)
 *
 * "Fellowship data.md" is where fellowship details are kept and edited. This turns it into
 * content/fellowships.csv, the file the site reads (and the one /studio/import takes later).
 * Don't edit the CSV by hand: it's rewritten from the .md every time.
 *
 * Format (see the top of the .md): one "## SHORT — Full name" heading per fellowship, then
 * "Field: value" lines. About, History and Notes can run over several paragraphs; Meetings has one
 * meeting per line. Handles are turned into links (@lcffuta → https://www.instagram.com/lcffuta/) and
 * Nigerian numbers into +234 form. Anything it can't use is listed, and that field is left empty.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SRC = path.join(ROOT, 'Fellowship data.md');
const OUT = path.join(ROOT, 'content', 'fellowships.csv');

const COLUMNS = ['name', 'short_name', 'description', 'history', 'meetings', 'venue', 'president_name',
  'contact_phone', 'email', 'whatsapp_link', 'instagram', 'facebook', 'youtube', 'tiktok', 'x', 'telegram',
  'website', 'logo_url', 'status', 'notes'];

/** Field label in the .md → CSV column */
const FIELDS = {
  about: 'description', history: 'history', meetings: 'meetings', venue: 'venue', president: 'president_name',
  phone: 'contact_phone', email: 'email', whatsapp: 'whatsapp_link', instagram: 'instagram', facebook: 'facebook',
  youtube: 'youtube', tiktok: 'tiktok', x: 'x', telegram: 'telegram', website: 'website', logo: 'logo_url',
  status: 'status', notes: 'notes',
};
const FIELD_LINE = new RegExp(`^(${Object.keys(FIELDS).join('|')})\\s*:\\s*(.*)$`, 'i');
const MULTI = new Set(['description', 'history', 'notes']);

if (!fs.existsSync(SRC)) {
  console.log('[fellowships] "Fellowship data.md" not found: keeping content/fellowships.csv as it is.');
  process.exit(0);
}

/* ── read the .md ── */
const fellowships = [];
let cur = null;
let field = null;
let fenced = false;
for (const raw of fs.readFileSync(SRC, 'utf8').replace(/\r\n?/g, '\n').split('\n')) {
  const line = raw.replace(/\s+$/, '');
  if (/^```/.test(line.trim())) { fenced = !fenced; continue; }
  if (fenced) continue;
  const head = line.match(/^##\s+(.+?)\s+(?:—|–|-|:)\s+(.+)$/);
  if (head) {
    cur = { short_name: head[1].trim(), name: head[2].trim(), _lines: {} };
    fellowships.push(cur);
    field = null;
    continue;
  }
  if (/^#\s/.test(line) || /^##\s/.test(line)) { cur = null; field = null; continue; } // a heading that isn't a fellowship
  if (!cur) continue;
  const f = line.match(FIELD_LINE);
  if (f) {
    field = FIELDS[f[1].toLowerCase()];
    cur._lines[field] = f[2].trim() ? [f[2].trim()] : [];
    continue;
  }
  if (field) cur._lines[field].push(line.trim());
}

/* ── tidy each field ── */
const problems = [];
const say = (f, msg) => problems.push(`${f.short_name}: ${msg}`);
const handle = (v) => v.replace(/^@/, '').replace(/\/+$/, '');
const plainHandle = (v) => /^@?[\w.-]{2,60}$/.test(v);

const LINKS = {
  instagram: (v) => `https://www.instagram.com/${handle(v)}/`,
  facebook: (v) => `https://www.facebook.com/${handle(v)}`,
  youtube: (v) => `https://www.youtube.com/@${handle(v)}`,
  tiktok: (v) => `https://www.tiktok.com/@${handle(v)}`,
  x: (v) => `https://x.com/${handle(v)}`,
  telegram: (v) => `https://t.me/${handle(v)}`,
};

function phone(p) {
  const d = p.replace(/[^\d+]/g, '');
  const local = d.startsWith('+234') ? d.slice(4) : d.startsWith('234') ? d.slice(3) : d.startsWith('0') ? d.slice(1) : null;
  if (local && /^[789]\d{9}$/.test(local)) return `+234 ${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;
  return /^\+?[\d\s()-]{7,20}$/.test(p) ? p : null;
}

const rows = fellowships.map((f) => {
  const row = Object.fromEntries(COLUMNS.map((c) => [c, '']));
  row.name = f.name;
  row.short_name = f.short_name;
  for (const [col, lines] of Object.entries(f._lines)) {
    if (MULTI.has(col)) {
      // paragraphs: lines joined with spaces, blank lines keep the paragraph break
      row[col] = lines.join('\n').replace(/\n{3,}/g, '\n\n').split(/\n\n/).map((p) => p.replace(/\n/g, ' ').trim()).filter(Boolean).join('\n\n');
      continue;
    }
    if (col === 'meetings') {
      row.meetings = lines.map((l) => l.replace(/^[-*•]\s*/, '').trim()).filter(Boolean).join('; ');
      continue;
    }
    let v = lines.join(' ').trim();
    if (!v || v === '-' || /^(none|n\/a|unknown)$/i.test(v)) continue;
    if (col === 'contact_phone') {
      const parts = v.split(/[/,;]|\s+and\s+/i).map((p) => p.trim()).filter(Boolean);
      const ok = parts.map(phone);
      parts.forEach((p, i) => { if (!ok[i]) say(f, `phone "${p}" doesn't look like a number`); });
      v = ok.filter(Boolean).join(' / ');
    } else if (LINKS[col] && !/^https?:\/\//i.test(v)) {
      if (plainHandle(v)) v = LINKS[col](v);
      else { say(f, `${col} "${v}" isn't a link or a handle: write the full link (https://…) or the @handle`); v = ''; }
    } else if ((col === 'whatsapp_link') && !/^https?:\/\//i.test(v)) {
      say(f, `WhatsApp "${v}" isn't a link: copy the invite or channel link (https://…)`); v = '';
    } else if (col === 'website' && !/^https?:\/\//i.test(v)) {
      v = /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(v) ? `https://${v}` : (say(f, `website "${v}" isn't a link`), '');
    } else if (col === 'email' && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v)) {
      say(f, `email "${v}" looks wrong`); v = '';
    } else if (col === 'status') {
      v = v.toLowerCase();
    }
    row[col] = v;
  }
  if (!row.status) row.status = 'active';
  if (row.logo_url && row.logo_url.startsWith('/') && !fs.existsSync(path.join(ROOT, 'public', row.logo_url))) say(f, `logo file not found: public${row.logo_url}`);
  return row;
});

const dupes = rows.map((r) => r.short_name.toLowerCase()).filter((s, i, a) => a.indexOf(s) !== i);
if (dupes.length) problems.push(`Same short name used twice: ${[...new Set(dupes)].join(', ')}`);

/* ── write the CSV ── */
const cell = (v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const csv = [COLUMNS.join(','), ...rows.sort((a, b) => a.name.localeCompare(b.name)).map((r) => COLUMNS.map((c) => cell(r[c])).join(','))].join('\n') + '\n';
const before = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
if (csv !== before) fs.writeFileSync(OUT, csv);
console.log(`[fellowships] ${rows.length} fellowships from "Fellowship data.md"${csv !== before ? ' → content/fellowships.csv updated' : ' (no changes)'}.`);
if (problems.length) console.warn(`[fellowships] Fix these in "Fellowship data.md" (the rest was used):\n  ${problems.join('\n  ')}`);
