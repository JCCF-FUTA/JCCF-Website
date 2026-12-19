'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath, updateTag } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import * as seed from '@/lib/content/seed';
import { seriesOf } from '@/lib/programmes/series';
import { slugify } from '@/lib/content/fellowship-sheet';
import { newsletterFromPost } from '@/lib/blog-newsletter';
import { adminHref, SPECS, type ContentSpec } from '@/lib/admin-content/specs';
import { convert, type Raw } from '@/lib/admin-content/values';
import { sanityWriteClient } from '@/lib/sanity/write';
import { recordPublish } from '@/lib/admin-content/versions';
import { SITE } from '@/lib/site';
import { ADMINS_ONLY, isAdvancedKey } from '@/lib/admin/permissions';
import { getAdmin } from '../guard';

/** What a save tells the form: problems, or (Settings) that a draft was saved and where its preview opens. */
export type DocFormState = { errors?: string[]; done?: 'draft' | 'preview'; preview?: string } | undefined;
export type ImageUpload = { ok: true; ref: string; url: string } | { ok: false; error: string };
export type ImportCheck = { row: number; title: string; action: 'add' | 'update' | 'error'; errors: string[] };
export type ImportResult = { ok: true; added: number; updated: number; skipped: number } | { ok: false; error: string };

const NO_SANITY = 'Saving needs Sanity and a write token (SANITY_API_WRITE_TOKEN). See the README.';
const MAX_IMAGE = 4 * 1024 * 1024;
const MAX_ROWS = 1000;

const specOf = (key: string): ContentSpec | null => (Object.hasOwn(SPECS, key) ? SPECS[key] : null);

function refresh() {
  updateTag('sanity');
  revalidatePath('/', 'layout');
}

/** The typed values of a form: every field of the spec, by name. */
function formRaw(spec: ContentSpec, form: FormData): Raw {
  const raw: Raw = {};
  for (const f of spec.fields) raw[f.name] = f.kind === 'checks' ? form.getAll(f.name).map(String).join(',') : String(form.get(f.name) ?? '');
  return raw;
}

/** Another published document of this type already at this address? */
async function slugClash(spec: ContentSpec, slug: string, id: string) {
  const client = sanityWriteClient()!;
  return client.fetch<string | null>(`*[_type == $type && slug.current == $slug && _id != $id && !(_id in path("drafts.**"))][0]._id`, { type: spec.type, slug, id });
}

/** Add or edit one document from the generic form. Published straight away; the site shows it within a minute. */
export async function saveDoc(key: string, _: DocFormState, form: FormData): Promise<DocFormState> {
  const admin = await getAdmin();
  if (!admin) return { errors: ['Sign in with a backoffice Google account first.'] };
  if (isAdvancedKey(key) && !admin.isAdmin) return { errors: [ADMINS_ONLY] };
  const spec = specOf(key);
  const client = sanityWriteClient();
  if (!spec) return { errors: ['Unknown content type.'] };
  if (!client) return { errors: [NO_SANITY] };

  const id = String(form.get('_id') ?? '') || null;
  if (id && (!/^[\w.-]+$/.test(id) || id.startsWith('drafts.'))) return { errors: ['That item can’t be edited here.'] };
  const existing = id ? await client.fetch<Record<string, unknown> | null>(`*[_id == $id][0]`, { id }) : null;
  if (id && !existing) return { errors: ['That item was deleted. Go back to the list.'] };

  const { set, unset, errors } = convert(spec, formRaw(spec, form), { mode: 'form', isNew: !id, existing });
  if (errors.length) return { errors };
  const slug = (set.slug as { current?: string } | undefined)?.current;
  if (slug && (await slugClash(spec, slug, id ?? ''))) return { errors: [`Another ${spec.label.toLowerCase()} already uses the address ${spec.path ?? '/'}${slug}. Change the title or the web address.`] };

  let after: Record<string, unknown> | null = null;
  try {
    if (id) {
      let patch = client.patch(id).set(set);
      if (unset.length) patch = patch.unset(unset);
      after = await patch.commit();
    } else {
      after = await client.create({ _id: `${spec.type}-${randomUUID()}`, _type: spec.type, ...set });
    }
  } catch (err) {
    console.error(`[admin] ${spec.type} save failed`, err);
    return { errors: [`Sanity didn’t accept the change: ${err instanceof Error ? err.message : 'unknown error'}`] };
  }
  const title = String(set[spec.titleField] ?? existing?.[spec.titleField] ?? spec.label);
  await recordPublish(admin, { docId: String(after?._id ?? id), docType: spec.type, label: `${spec.label.toLowerCase()} “${title}”`, before: existing, after });
  refresh();
  redirect(`${adminHref(spec)}?saved=${encodeURIComponent(title)}`);
}

/** Delete one document (and any unpublished Studio draft of it). */
export async function deleteDoc(form: FormData) {
  const key = String(form.get('key') ?? '');
  const id = String(form.get('_id') ?? '');
  const spec = specOf(key);
  const admin = await getAdmin();
  const client = sanityWriteClient();
  if (!spec || !admin || !client || !/^[\w.-]+$/.test(id) || id.startsWith('drafts.')) redirect(spec ? adminHref(spec) : '/backoffice');
  if (isAdvancedKey(key) && !admin.isAdmin) redirect(`/backoffice/settings?error=${encodeURIComponent(ADMINS_ONLY)}`);
  const doc = await client.getDocument(id);
  try {
    await client.transaction().delete(id).delete(`drafts.${id}`).commit();
  } catch (err) {
    // Usually: something else points to it (a sermon to its programme).
    const why = err instanceof Error && /reference/i.test(err.message)
      ? 'Something else on the site points to it (for a programme: a sermon preached at it). Change that first, then delete.'
      : `Sanity didn’t allow it: ${err instanceof Error ? err.message : 'unknown error'}`;
    redirect(`${adminHref(spec)}/${id}?error=${encodeURIComponent(why)}`);
  }
  // A copy is kept: Settings → History can bring it back.
  if (doc) await recordPublish(admin, { docId: id, docType: spec.type, label: `${spec.label.toLowerCase()} “${String(doc[spec.titleField] ?? id)}”`, before: doc, after: null, deleted: true });
  refresh();
  redirect(`${adminHref(spec)}?deleted=1`);
}

/** One picture, uploaded on its own as soon as it's chosen (already shrunk in the browser). */
export async function uploadImage(form: FormData): Promise<ImageUpload> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: 'Sign in again to upload.' };
  const client = sanityWriteClient();
  if (!client) return { ok: false, error: NO_SANITY };
  const file = form.get('file');
  if (!(file instanceof File) || !file.size) return { ok: false, error: 'Choose a picture.' };
  if (!file.type.startsWith('image/')) return { ok: false, error: `${file.name} isn’t a picture.` };
  if (file.size > MAX_IMAGE) return { ok: false, error: `${file.name} is larger than 4 MB, even after shrinking. Choose a smaller picture.` };
  try {
    const asset = await client.assets.upload('image', Buffer.from(await file.arrayBuffer()), { filename: file.name, contentType: file.type });
    return { ok: true, ref: asset._id, url: asset.url };
  } catch (err) {
    console.error('[admin] image upload failed', err);
    return { ok: false, error: `Sanity didn’t take ${file.name}. Try again.` };
  }
}

/* ───────── Spreadsheet import ───────── */

type Existing = { _id: string; name?: string; slug?: string } & Record<string, unknown>;

/** How a row finds what it updates: the web address (from the slug column or the title), or the name. */
function matchKey(spec: ContentSpec, raw: Raw) {
  if (spec.match === 'name') return (raw.name ?? '').trim().toLowerCase();
  return slugify(raw.slug || raw[spec.fields.find((f) => f.kind === 'slug')?.from ?? 'title'] || '');
}

async function plan(spec: ContentSpec, rows: Raw[]) {
  const client = sanityWriteClient()!;
  const existing = await client.fetch<Existing[]>(`*[_type == $type && !(_id in path("drafts.**"))]{ ..., "slug": slug.current }`, { type: spec.type });
  const byKey = new Map(existing.map((e) => [spec.match === 'name' ? String(e.name ?? '').trim().toLowerCase() : String(e.slug ?? ''), e]));
  const seen = new Set<string>();
  return rows.map((raw, i) => {
    const k = matchKey(spec, raw);
    const old = k ? byKey.get(k) : undefined;
    const doc = old ? { ...old, slug: old.slug ? { current: old.slug } : undefined } : null;
    const c = convert(spec, raw, { mode: 'sheet', isNew: !old, existing: doc });
    if (k && seen.has(k)) c.errors.push('The same item is in the sheet twice.');
    if (k) seen.add(k);
    const title = String(raw[spec.titleField] ?? '').trim() || String(old?.[spec.titleField] ?? '') || `Row ${i + 2}`;
    return { row: i + 2, title, old, c };
  });
}

function checkInput(key: string, rows: unknown): { spec: ContentSpec; rows: Raw[] } | string {
  const spec = specOf(key);
  if (!spec) return 'Unknown content type.';
  if (!Array.isArray(rows) || !rows.length) return 'The sheet has no rows.';
  if (rows.length > MAX_ROWS) return `That’s ${rows.length} rows; import up to ${MAX_ROWS} at a time.`;
  const clean = rows.map((r) => Object.fromEntries(Object.entries((r ?? {}) as Record<string, unknown>).map(([k, v]) => [k, String(v ?? '').slice(0, 20000)])));
  return { spec, rows: clean };
}

/** What importing these rows would do, row by row. Changes nothing. */
export async function checkImport(key: string, rows: Raw[]): Promise<{ ok: true; rows: ImportCheck[] } | { ok: false; error: string }> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: 'Sign in again.' };
  if (isAdvancedKey(key) && !admin.isAdmin) return { ok: false, error: ADMINS_ONLY };
  if (!sanityWriteClient()) return { ok: false, error: NO_SANITY };
  const input = checkInput(key, rows);
  if (typeof input === 'string') return { ok: false, error: input };
  const planned = await plan(input.spec, input.rows);
  return { ok: true, rows: planned.map((p) => ({ row: p.row, title: p.title, action: p.c.errors.length ? 'error' : p.old ? 'update' : 'add', errors: p.c.errors })) };
}

/**
 * Import the rows that are right; rows with problems are skipped. A row updates what has the same web
 * address (or name); blank cells leave the existing value as it is. Nothing is deleted.
 */
export async function commitImport(key: string, rows: Raw[]): Promise<ImportResult> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: 'Sign in again.' };
  if (isAdvancedKey(key) && !admin.isAdmin) return { ok: false, error: ADMINS_ONLY };
  const client = sanityWriteClient();
  if (!client) return { ok: false, error: NO_SANITY };
  const input = checkInput(key, rows);
  if (typeof input === 'string') return { ok: false, error: input };
  const { spec } = input;
  const planned = await plan(spec, input.rows);
  let added = 0, updated = 0, skipped = 0;
  try {
    for (let i = 0; i < planned.length; i += 100) {
      const tx = client.transaction();
      for (const p of planned.slice(i, i + 100)) {
        if (p.c.errors.length) { skipped++; continue; }
        if (p.old) { tx.patch(p.old._id, (q) => q.set(p.c.set)); updated++; }
        else { tx.create({ _id: `${spec.type}-${randomUUID()}`, _type: spec.type, ...p.c.set }); added++; }
      }
      await tx.commit({ autoGenerateArrayKeys: true });
    }
  } catch (err) {
    console.error(`[admin] ${spec.type} import failed`, err);
    return { ok: false, error: `Sanity stopped the import part-way (${err instanceof Error ? err.message : 'unknown error'}). Rows before the problem were saved; import the sheet again to finish: nothing is added twice.` };
  }
  refresh();
  return { ok: true, added, updated, skipped };
}

/* ───────── Blog: "Turn into newsletter" ───────── */

/** Make a draft newsletter from one post and open it. Nothing is sent. */
export async function turnIntoNewsletter(form: FormData) {
  const admin = await getAdmin();
  if (!admin) redirect('/backoffice/login');
  const fail = (msg: string) => redirect('/backoffice/blog?error=' + encodeURIComponent(msg));
  if (!admin.sb) fail('Connect Supabase and run migration 0003 to make newsletters.');
  const client = sanityWriteClient();
  const id = String(form.get('_id') ?? '');
  const post = client && /^[\w.-]+$/.test(id)
    ? await client.fetch<{ title: string; slug?: string; excerpt?: string; coverUrl?: string; coverAlt?: string; } | null>(
      `*[_type == "post" && _id == $id][0]{ title, "slug": slug.current, excerpt, "coverUrl": image.asset->url, "coverAlt": image.alt }`, { id })
    : null;
  if (!post) return fail('That post wasn’t found. It may have been deleted.');
  if (!post.slug) return fail(`“${post.title}” has no web address yet, so “Read more” would have nowhere to go. Edit the post and save it first.`);
  const draft = newsletterFromPost(post, SITE.url);
  const { data, error } = await admin.sb!.from('campaigns').insert({ ...draft, created_by: admin.email }).select('id').single();
  if (error) return fail(error.message);
  redirect(`/backoffice/newsletters/${data.id}`);
}

/* ───────── Start from what the site shows now ───────── */

/** Upload a picture the site already shows (a file in /public or a YouTube thumbnail) to Sanity. */
async function uploadFrom(url: string, origin: string): Promise<string | null> {
  try {
    const res = await fetch(url.startsWith('/') ? `${origin}${url}` : url);
    if (!res.ok) return null;
    const client = sanityWriteClient()!;
    const asset = await client.assets.upload('image', Buffer.from(await res.arrayBuffer()), { filename: url.split('/').pop()?.split('?')[0] || 'image', contentType: res.headers.get('content-type') ?? undefined });
    return asset._id;
  } catch {
    return null;
  }
}

/**
 * While Sanity has none of a type, the site shows the content it was built with. This copies that content
 * into Sanity (pictures too), so adding one item doesn't make the rest disappear. Only when the type is empty.
 */
export async function copySampleContent(form: FormData) {
  const key = String(form.get('key') ?? '');
  const spec = specOf(key);
  const admin = await getAdmin();
  const client = sanityWriteClient();
  if (!spec || !admin || !client) redirect(spec ? adminHref(spec) : '/backoffice');
  const count = await client.fetch<number>(`count(*[_type == $type])`, { type: spec.type });
  if (count > 0) redirect(`${adminHref(spec)}?error=${encodeURIComponent('There is content here already, so nothing was copied.')}`);
  const h = await headers();
  const origin = `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('host')}`;
  const img = async (i: { url?: string; alt?: string } | undefined) => {
    const ref = i?.url ? await uploadFrom(i.url, origin) : null;
    return ref ? { _type: 'image', asset: { _type: 'reference', _ref: ref }, alt: i?.alt || 'Picture' } : undefined;
  };
  const docs: Record<string, unknown>[] = [];
  if (spec.type === 'programme') {
    for (const p of seed.PROGRAMMES.filter((x) => !x.placeholder)) {
      const photos = [];
      for (const ph of p.photos ?? []) { const v = await img(ph); if (v) photos.push({ ...v, _key: randomUUID().slice(0, 12) }); }
      docs.push({
        title: p.title, slug: { _type: 'slug', current: p.slug }, kind: p.kind, series: seriesOf(p), theme: p.theme, start: p.start, end: p.end,
        allDay: Boolean(p.allDay), venue: p.venue, mapUrl: p.mapUrl, summary: p.summary, body: p.body, featured: Boolean(p.featured),
        relatedVideoIds: p.relatedVideoIds, flyer: await img(p.flyer), photos: photos.length ? photos : undefined,
        ministers: p.ministers?.map((m) => ({ _type: 'minister', _key: randomUUID().slice(0, 12), name: m.name, role: m.role })),
      });
    }
  } else if (spec.type === 'unit') {
    for (const u of seed.UNITS) docs.push({ name: u.name, summary: u.summary, icon: u.icon });
  } else if (spec.type === 'leader') {
    for (const l of seed.LEADERS.filter((x) => !x.placeholder)) docs.push({ name: l.name, office: l.office, group: l.group, order: l.order, department: l.department, level: l.level, quote: l.quote, photo: await img(l.photo) });
  }
  if (!docs.length) redirect(`${adminHref(spec)}?error=${encodeURIComponent('The site’s built-in list has only placeholders (names to be confirmed), so there was nothing real to copy. Add them one by one, or import a sheet.')}`);
  const tx = client.transaction();
  for (const d of docs) tx.create({ _id: `${spec.type}-${randomUUID()}`, _type: spec.type, ...JSON.parse(JSON.stringify(d)) });
  await tx.commit({ autoGenerateArrayKeys: true });
  refresh();
  redirect(`${adminHref(spec)}?saved=${encodeURIComponent(`${docs.length} ${spec.plural.toLowerCase()} copied from the site`)}`);
}
