/**
 * Between what people type (a form field or a spreadsheet cell) and what Sanity stores, for every field kind in
 * lib/admin-content/specs.ts. The form, the import and the export all go through here, so they agree.
 * Pure functions only: safe in the browser (import preview) and on the server (the save itself).
 */
import { slugify } from '../content/fellowship-sheet';
import { formatDuration, parseDuration, youtubeIdFrom } from '../sermons/audio-rules';
import { bodyProblems, bodyToText, makeKey, textToBody, type BodyBlock } from './body-text';
import type { ContentSpec, FieldSpec } from './specs';

export type Raw = Record<string, string>;
export type ImageValue = { ref: string; alt: string; _key?: string };
export type Converted = { set: Record<string, unknown>; unset: string[]; errors: string[] };

/** A form field whose body is edited in the Studio (it holds things the text form can't). Left as it is. */
export const KEEP = '__keep__';

const ASSET = /^image-[a-f0-9]+-\d+x\d+-\w+$/i;
const DOC_ID = /^[\w-]+(\.[\w-]+)?$/;

/** A field's value; names with a dot reach inside an object (socials.instagram). */
export const valueAt = (doc: Record<string, unknown> | null | undefined, name: string): unknown =>
  name.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), doc ?? undefined);
const URL_RE = /^https?:\/\/\S+$/i;

/* ───────── dates and times, always in Nigerian time (WAT, UTC+1, no daylight saving) ───────── */

/** Lagos wall time of an ISO instant: { date: 2026-12-08, time: 18:00 }. */
export function lagosParts(iso: string): { date: string; time: string } | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const w = new Date(d.getTime() + 3_600_000).toISOString(); // WAT = UTC+1
  return { date: w.slice(0, 10), time: w.slice(11, 16) };
}

/** 2026-12-08, 8/12/2026 (day first, as written in Nigeria) or an Excel date → 2026-12-08. */
export function parseDay(v: string): string | null {
  const s = v.trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  let y: number, mo: number, d: number;
  if (m) [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else if ((m = s.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/))) [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else return null;
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
}

/** 18:00, 6:00 PM, 6pm → 18:00. */
export function parseClock(v: string): string | null {
  const m = v.trim().toLowerCase().match(/^(\d{1,2})(?::(\d{2}))?(?::\d{2}(?:\.\d+)?)?\s*(am|pm)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  if (m[3]) { if (h < 1 || h > 12) return null; h = (h % 12) + (m[3] === 'pm' ? 12 : 0); }
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

/**
 * A date and time as typed → ISO in WAT (2026-12-08T18:00:00+01:00). A full ISO time with Z or an offset
 * is kept as that instant. `dateOnly` is true when no time was given.
 */
export function parseWhen(v: string): { iso: string; dateOnly: boolean } | null {
  const s = v.trim();
  if (/T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/i.test(s)) {
    const p = lagosParts(s);
    return p ? { iso: `${p.date}T${p.time}:00+01:00`, dateOnly: false } : null;
  }
  const m = s.match(/^(\S+?)(?:[T\s]+(.+))?$/);
  const date = m ? parseDay(m[1]) : null;
  if (!date) return null;
  if (!m![2]) return { iso: `${date}T00:00:00+01:00`, dateOnly: true };
  const time = parseClock(m![2]);
  return time ? { iso: `${date}T${time}:00+01:00`, dateOnly: false } : null;
}

/* ───────── typed → stored ───────── */

const truthy = (v: string) => /^(on|yes|y|true|1|x|✓)$/i.test(v.trim());
const falsy = (v: string) => /^(no|n|false|0|off|-)$/i.test(v.trim());

/** Lines (a form) or | and line breaks (a sheet cell) → trimmed, non-empty items. */
const items = (v: string) => v.split(/\r?\n|\s\|\s|\|/).map((s) => s.trim()).filter(Boolean);

type Opts = {
  /** form: an empty field clears the value. sheet: an empty cell leaves it as it is. */
  mode: 'form' | 'sheet';
  /** A new document: required fields must be filled */
  isNew: boolean;
  /** The document as it is now (people keep their photos; pictures keep their keys) */
  existing?: Record<string, unknown> | null;
  key?: () => string;
};

/** Typed values → what to set and unset in Sanity, or what's wrong (in words people understand). */
export function convert(spec: ContentSpec, raw: Raw, opts: Opts): Converted {
  const key = opts.key ?? makeKey;
  const set: Record<string, unknown> = {};
  const unset: string[] = [];
  const errors: string[] = [];
  const allDayOf = (f: FieldSpec) => {
    if (!f.allDayFlag) return false;
    const v = raw[f.allDayFlag];
    if (v !== undefined && v.trim() !== '') return truthy(v);
    return opts.mode === 'sheet' ? Boolean(opts.existing?.[f.allDayFlag]) : false;
  };

  for (const f of spec.fields) {
    if (opts.mode === 'sheet' && f.noSheet) continue;
    const has = Object.hasOwn(raw, f.name);
    if (!has && opts.mode === 'sheet' && f.kind !== 'slug') continue; // column not in the sheet
    let v = (raw[f.name] ?? '').trim();
    if (v === KEEP) continue;
    const empty = () => {
      if (f.required && (opts.isNew || opts.mode === 'form')) errors.push(`Add the ${f.label.toLowerCase()}.`);
      else if (opts.mode === 'form') unset.push(f.name);
    };
    if (f.max && v.length > f.max) errors.push(`${f.label}: keep it under ${f.max} characters (it has ${v.length}).`);

    switch (f.kind) {
      case 'text': case 'textarea':
        if (!v) { empty(); break; }
        if (f.pattern && !new RegExp(f.pattern.re).test(v)) { errors.push(`${f.label}: ${f.pattern.message}`); break; }
        set[f.name] = v;
        break;
      case 'slug': {
        if (!v && opts.mode === 'sheet' && !opts.isNew) break; // keep the address an existing page already has
        const s = slugify(v || (raw[f.from ?? 'title'] ?? '')).slice(0, 80);
        if (!s) { errors.push(`${f.label} can’t be empty: add a ${f.from ?? 'title'}.`); break; }
        set[f.name] = { _type: 'slug', current: s };
        break;
      }
      case 'date': {
        if (!v) { empty(); break; }
        const d = parseDay(v) ?? parseWhen(v)?.iso.slice(0, 10) ?? null;
        if (!d) errors.push(`${f.label}: write the date like 2026-12-08 or 8/12/2026.`);
        else set[f.name] = d;
        break;
      }
      case 'datetime': {
        if (!v) { empty(); break; }
        const w = parseWhen(v);
        if (!w) { errors.push(`${f.label}: write it like 2026-12-08 18:00 (or 8/12/2026 6:00 PM).`); break; }
        if (w.dateOnly && f.allDayFlag && !allDayOf(f)) { errors.push(`${f.label}: add the time, or tick “time not announced”.`); break; }
        // Date only, time not announced: the start is the beginning of the day and the end its last minute.
        set[f.name] = w.dateOnly && f.name === 'end' ? w.iso.replace('T00:00:00', 'T23:59:00') : w.iso;
        break;
      }
      case 'number': {
        if (!v) { empty(); break; }
        const n = Number(v.replace(/,/g, ''));
        if (!Number.isFinite(n)) errors.push(`${f.label} must be a number.`);
        else set[f.name] = n;
        break;
      }
      case 'boolean':
        if (opts.mode === 'sheet' && !v) break;
        if (opts.mode === 'sheet' && !truthy(v) && !falsy(v)) { errors.push(`${f.label}: write yes or no.`); break; }
        set[f.name] = truthy(v);
        break;
      case 'select': {
        if (!v) { empty(); break; }
        const o = f.options?.find((x) => x.value.toLowerCase() === v.toLowerCase() || x.title.toLowerCase() === v.toLowerCase());
        if (!o) errors.push(`${f.label}: “${v}” isn’t one of ${f.options?.map((x) => x.title).join(', ')}.`);
        else set[f.name] = o.value;
        break;
      }
      case 'url':
        if (!v) { empty(); break; }
        if (!URL_RE.test(v)) errors.push(`${f.label} must be a full link starting with https://`);
        else set[f.name] = v;
        break;
      case 'youtube': {
        if (!v) { empty(); break; }
        const id = youtubeIdFrom(v);
        if (!id) errors.push(`${f.label}: that doesn’t look like a YouTube link.`);
        else set[f.name] = id;
        break;
      }
      case 'duration': {
        if (!v) { empty(); break; }
        const sec = parseDuration(v);
        if (sec == null) errors.push(`${f.label}: write it like 52:10 or 1:02:15.`);
        else set[f.name] = sec;
        break;
      }
      case 'time': {
        if (!v) { empty(); break; }
        const t = parseClock(v);
        if (!t) errors.push(`${f.label}: write the time like 16:00 or 4:00 PM.`);
        else set[f.name] = t;
        break;
      }
      case 'ref':
        if (!v) { empty(); break; }
        if (!DOC_ID.test(v) || v.startsWith('drafts.')) errors.push(`${f.label}: choose one from the list.`);
        else set[f.name] = { _type: 'reference', _ref: v };
        break;
      case 'group': {
        const list = safeJson<Raw[]>(v || '[]');
        if (!Array.isArray(list)) { errors.push(`${f.label}: reload the page and try again.`); break; }
        const word = f.itemLabel ?? 'item';
        const out: Record<string, unknown>[] = [];
        list.forEach((item, i) => {
          const subs = f.fields ?? [];
          if (subs.every((sf) => !String(item?.[sf.name] ?? '').trim())) return; // a blank item is left out
          const r = convert({ ...spec, fields: subs }, item, { mode: 'form', isNew: true, existing: null, key });
          errors.push(...r.errors.map((e) => `${f.label}, ${word} ${i + 1}: ${e}`));
          out.push({ _type: f.itemType ?? word, _key: typeof item._key === 'string' && /^[\w-]{1,40}$/.test(item._key) ? item._key : key(), ...r.set });
        });
        if (!out.length) { empty(); break; }
        set[f.name] = out;
        break;
      }
      case 'list': {
        const list = items(v);
        if (!list.length) { empty(); break; }
        if (f.numbers) {
          const nums = list.map((x) => Number(x));
          if (nums.some((x) => !Number.isInteger(x) || x < 1 || x > 60)) errors.push(`${f.label}: one whole number per line, like 1, 2, 3.`);
          else set[f.name] = [...new Set(nums)].sort((a, b) => a - b);
        } else if (f.youtubeIds) {
          const ids = list.map((x) => youtubeIdFrom(x));
          const bad = list.filter((_, i) => !ids[i]);
          if (bad.length) errors.push(`${f.label}: these aren’t YouTube links: ${bad.join(', ')}`);
          else set[f.name] = ids;
        } else if (f.urls) {
          const bad = list.filter((x) => !URL_RE.test(x));
          if (bad.length) errors.push(`${f.label}: every line must be a full link starting with https://`);
          else set[f.name] = list;
        } else set[f.name] = list;
        break;
      }
      case 'checks': {
        // Form: the ticked values, comma-separated. Sheet: values or titles separated by | or commas.
        const picked = v.split(/[|,]/).map((x) => x.trim()).filter(Boolean);
        const values = picked.map((x) => f.options?.find((o) => o.value.toLowerCase() === x.toLowerCase() || o.title.toLowerCase() === x.toLowerCase())?.value);
        const bad = picked.filter((_, i) => !values[i]);
        if (bad.length) errors.push(`${f.label}: “${bad.join('”, “')}” isn’t one of ${f.options?.map((x) => x.title).join(', ')}.`);
        else set[f.name] = [...new Set(values as string[])];
        break;
      }
      case 'people': {
        const lines = v.split(/\r?\n|;/).map((s) => s.trim()).filter(Boolean);
        if (!lines.length) { empty(); break; }
        const before = (opts.existing?.[f.name] as { _key?: string; name?: string }[] | undefined) ?? [];
        set[f.name] = lines.map((line) => {
          const [name, ...role] = line.split('|').map((s) => s.trim());
          const old = before.find((b) => b.name?.trim().toLowerCase() === name.toLowerCase());
          // Same person as before: keep their photo and key; the name and role are what was typed.
          return { ...(old ?? {}), _type: (old as { _type?: string } | undefined)?._type ?? f.itemType ?? 'object', _key: old?._key ?? key(), name, ...(role.join(' | ') ? { role: role.join(' | ') } : { role: undefined }) };
        }).map((p) => JSON.parse(JSON.stringify(p)));
        break;
      }
      case 'body': {
        if (!v) { empty(); break; }
        const body = textToBody(v, key);
        const problems = bodyProblems(body, { postBlocks: Boolean(f.postBlocks) });
        if (f.simple && body.some((b) => b._type !== 'block' || (b as { style?: string }).style !== 'normal')) problems.push('only paragraphs, bullets, numbered items, bold, italic and links here (no headings, quotes or pictures).');
        if (problems.length) errors.push(...problems.map((p) => `${f.label}: ${p}`));
        else set[f.name] = body;
        break;
      }
      case 'image': {
        if (!v) { empty(); break; }
        const img = safeJson<ImageValue>(v);
        if (!img || !ASSET.test(img.ref)) { errors.push(`${f.label}: the picture didn’t upload. Choose it again.`); break; }
        if (!img.alt.trim()) { errors.push(`${f.label}: describe the picture for people who can’t see it.`); break; }
        set[f.name] = { _type: 'image', asset: { _type: 'reference', _ref: img.ref }, alt: img.alt.trim() };
        break;
      }
      case 'images': {
        const list = (safeJson<ImageValue[]>(v || '[]') ?? []).filter((x) => x && ASSET.test(x.ref));
        if (!list.length) { empty(); break; }
        const missing = list.filter((x) => !x.alt?.trim()).length;
        if (missing) { errors.push(`${f.label}: ${missing === 1 ? 'one photo needs' : `${missing} photos need`} a description.`); break; }
        set[f.name] = list.map((x) => ({ _type: 'image', _key: x._key || key(), asset: { _type: 'reference', _ref: x.ref }, alt: x.alt.trim() }));
        break;
      }
    }
  }
  if (typeof set.start === 'string' && typeof set.end === 'string' && set.end < set.start) errors.push('The end must be after the start.');
  return { set, unset, errors: [...new Set(errors)] };
}

function safeJson<T>(s: string): T | null {
  try { return JSON.parse(s) as T; } catch { return null; }
}

/* ───────── stored → typed (edit form and export) ───────── */

/**
 * A document's values as the form shows them (`form`) or as spreadsheet cells (`sheet`). Body fields the
 * text form can't hold come back as KEEP, with what's in them in `studioOnly`.
 */
export function toRaw(spec: ContentSpec, doc: Record<string, unknown>, mode: 'form' | 'sheet'): { raw: Raw; studioOnly: Record<string, string[]> } {
  const raw: Raw = {};
  const studioOnly: Record<string, string[]> = {};
  for (const f of spec.fields) {
    if (mode === 'sheet' && f.noSheet) continue;
    const v = valueAt(doc, f.name);
    if (v === undefined || v === null || v === '') {
      // Never set: show the default (e.g. "Send reminders" ticked), so saving the form keeps it.
      raw[f.name] = v === undefined && f.initial !== undefined && (f.kind === 'boolean' || f.kind === 'checks')
        ? (f.kind === 'boolean' ? (f.initial ? (mode === 'form' ? 'on' : 'yes') : '') : String(f.initial).split(',').join(mode === 'form' ? ',' : ' | '))
        : '';
      continue;
    }
    switch (f.kind) {
      case 'slug': raw[f.name] = (v as { current?: string }).current ?? ''; break;
      case 'datetime': {
        const p = lagosParts(String(v));
        raw[f.name] = p ? (mode === 'form' ? `${p.date}T${p.time}` : `${p.date} ${p.time}`) : '';
        break;
      }
      case 'boolean': raw[f.name] = v ? (mode === 'form' ? 'on' : 'yes') : (mode === 'form' ? '' : 'no'); break;
      case 'youtube': raw[f.name] = `https://youtu.be/${String(v)}`; break;
      case 'duration': raw[f.name] = typeof v === 'number' ? formatDuration(v) : ''; break;
      case 'list': raw[f.name] = (v as string[]).map((x) => (f.youtubeIds ? `https://youtu.be/${x}` : x)).join(mode === 'form' ? '\n' : ' | '); break;
      case 'checks': raw[f.name] = (v as string[]).join(mode === 'form' ? ',' : ' | '); break;
      case 'ref': raw[f.name] = (v as { _ref?: string })._ref ?? ''; break;
      case 'group':
        raw[f.name] = JSON.stringify((v as Record<string, unknown>[]).map((item) => ({ _key: String(item._key ?? ''), ...toRaw({ ...spec, fields: f.fields ?? [] }, item, 'form').raw })));
        break;
      case 'people': raw[f.name] = (v as { name?: string; role?: string }[]).map((p) => [p.name, p.role].filter(Boolean).join(' | ')).join(mode === 'form' ? '\n' : '; '); break;
      case 'body': {
        const { text, unsupported } = bodyToText(v as BodyBlock[]);
        if (unsupported.length) { studioOnly[f.name] = unsupported; raw[f.name] = mode === 'form' ? KEEP : text; }
        else raw[f.name] = text;
        break;
      }
      case 'image': {
        const img = v as { asset?: { _ref?: string }; alt?: string };
        raw[f.name] = img.asset?._ref ? JSON.stringify({ ref: img.asset._ref, alt: img.alt ?? '' }) : '';
        break;
      }
      case 'images':
        raw[f.name] = JSON.stringify((v as { _key?: string; asset?: { _ref?: string }; alt?: string }[]).filter((x) => x.asset?._ref).map((x) => ({ _key: x._key, ref: x.asset!._ref, alt: x.alt ?? '' })));
        break;
      default: raw[f.name] = String(v);
    }
  }
  return { raw, studioOnly };
}

/** The address of a Sanity image from its asset reference (image-<id>-<w>x<h>-<ext>). */
export function imageUrl(ref: string, projectId: string, dataset: string): string | null {
  const m = ref.match(/^image-([a-f0-9]+)-(\d+x\d+)-(\w+)$/i);
  return m && projectId ? `https://cdn.sanity.io/images/${projectId}/${dataset}/${m[1]}-${m[2]}.${m[3]}` : null;
}

/* ───────── whole documents (Settings drafts and publishes) ───────── */

type Doc = Record<string, unknown>;

/** The document with the form's changes: names with a dot (socials.instagram) go inside their object. */
export function applyChanges(base: Doc, set: Doc, unset: string[]): Doc {
  const out: Doc = structuredClone(base);
  const parentOf = (path: string, make: boolean) => {
    const parts = path.split('.');
    let o = out;
    for (const k of parts.slice(0, -1)) {
      if (!o[k] || typeof o[k] !== 'object') { if (!make) return null; o[k] = {}; }
      o = o[k] as Doc;
    }
    return { o, k: parts.at(-1)! };
  };
  for (const [path, v] of Object.entries(set)) { const p = parentOf(path, true)!; p.o[p.k] = v; }
  for (const path of unset) { const p = parentOf(path, false); if (p) delete p.o[p.k]; }
  return out;
}
