'use server';

import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { revalidatePath, updateTag } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import photoManifest from '@/content/photos.json';
import { COLUMNS, slugify, validateRow, type SheetRow } from '@/lib/content/fellowship-sheet';
import { localFellowships } from '@/lib/content/fellowships-local';
import { sanityWriteClient } from '@/lib/sanity/write';
import { can, getAdmin } from '../guard';

export type FellowshipFormState = { errors?: string[] } | undefined;

const MAX_IMAGE = 4 * 1024 * 1024;
const key = () => randomUUID().replace(/-/g, '').slice(0, 12);

/** Fields saved as plain values; empty ones are cleared on edit. */
const PLAIN = ['shortName', 'description', 'history', 'venue', 'presidentName', 'phone', 'email', 'whatsapp', 'instagram', 'facebook', 'youtube', 'tiktok', 'x', 'telegram', 'website'] as const;

function images(form: FormData, name: string) {
  return form.getAll(name).filter((f): f is File => f instanceof File && f.size > 0);
}

/**
 * Add or edit a fellowship in Sanity (published straight away; the site updates within seconds).
 * Form field names match the spreadsheet columns, so the same checks as the CSV import apply.
 */
export async function saveFellowship(_: FellowshipFormState, form: FormData): Promise<FellowshipFormState> {
  const admin = await getAdmin();
  if (!admin || !can(admin.role, 'fellowships')) return { errors: ['You don’t have access to fellowships.'] };
  const client = sanityWriteClient();
  if (!client) return { errors: ['Saving needs Sanity and a write token (SANITY_API_WRITE_TOKEN). See the README.'] };

  // Meetings: one per line in the form; the sheet format separates them with ";"
  const row: SheetRow = {};
  for (const c of COLUMNS) {
    const v = form.get(c);
    if (typeof v === 'string') row[c] = c === 'meetings' ? v.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).join('; ') : v.trim();
  }
  const { doc, errors } = validateRow(row);
  const logo = images(form, 'logo')[0];
  const photos = images(form, 'photos');
  for (const f of [logo, ...photos].filter(Boolean) as File[]) {
    if (!f.type.startsWith('image/')) errors.push(`${f.name} isn’t an image.`);
    else if (f.size > MAX_IMAGE) errors.push(`${f.name} is larger than 4 MB. Resize it first.`);
  }
  if (errors.length) return { errors };

  const type = form.get('type') === 'group' ? 'group' : 'fellowship';
  const existingId = String(form.get('_id') ?? '') || null;
  const slug = slugify(doc.shortName || doc.name);
  const id = existingId ?? `fellowship-${slug}`;

  if (!existingId) {
    // The site shows Sanity's list once it has any fellowship, so the first one added here would hide the rest.
    const count = await client.fetch<number>(`count(*[_type == "fellowship"])`);
    if (count === 0) return { errors: ['Copy the current directory into Sanity first (the button on the Fellowships page). Otherwise the website would show only this new fellowship.'] };
    const clash = await client.fetch<string | null>(`*[_type == "fellowship" && (_id == $id || slug.current == $slug)][0]._id`, { id, slug });
    if (clash) return { errors: [`A fellowship with the address /fellowships/${slug} already exists. Edit that one, or use a different short name.`] };
  }

  const upload = async (f: File, alt: string) => {
    const asset = await client.assets.upload('image', Buffer.from(await f.arrayBuffer()), { filename: f.name, contentType: f.type });
    return { _type: 'image' as const, _key: key(), asset: { _type: 'reference' as const, _ref: asset._id }, alt };
  };

  try {
    const logoImage = logo ? await upload(logo, `${doc.name} logo`) : null;
    const newPhotos = await Promise.all(photos.map((f, i) => upload(f, `${doc.name}, photo ${i + 1}`)));
    const meetings = doc.meetings.map((m) => ({ _type: 'meeting', _key: key(), ...m }));
    const values: Record<string, unknown> = { name: doc.name, type, status: doc.status, meetings };
    const empty: string[] = [];
    for (const k of PLAIN) {
      const v = doc[k];
      if (v) values[k] = v;
      else empty.push(k);
    }

    if (!existingId) {
      await client.create({
        _id: id,
        _type: 'fellowship',
        slug: { _type: 'slug', current: slug },
        ...values,
        ...(logoImage && { logo: { _type: 'image', asset: logoImage.asset, alt: logoImage.alt } }),
        ...(newPhotos.length && { photos: newPhotos }),
      });
    } else {
      let patch = client.patch(id).set(values);
      if (logoImage) patch = patch.set({ logo: { _type: 'image', asset: logoImage.asset, alt: logoImage.alt } });
      const remove = form.getAll('remove_photo').map(String).filter(Boolean);
      const unset = [
        ...empty,
        ...remove.map((k) => (k === '__main' ? 'image' : `photos[_key=="${k.replace(/"/g, '')}"]`)),
      ];
      if (unset.length) patch = patch.unset(unset);
      if (newPhotos.length) patch = patch.setIfMissing({ photos: [] }).append('photos', newPhotos);
      await patch.commit();
    }
  } catch (err) {
    console.error('[admin] fellowship save failed', err);
    return { errors: [`Sanity didn’t accept the change: ${err instanceof Error ? err.message : 'unknown error'}`] };
  }

  updateTag('sanity');
  revalidatePath('/', 'layout');
  redirect(`/backoffice/fellowships?saved=${encodeURIComponent(doc.shortName || doc.name)}`);
}

export type ImportState = { error?: string } | undefined;

/** Read a file from /public, or fetch it from this site when the folder isn't on disk (Vercel functions). */
async function publicFile(url: string): Promise<Buffer | null> {
  try {
    return await fs.readFile(path.join(process.cwd(), 'public', url));
  } catch {
    try {
      const h = await headers();
      const host = h.get('x-forwarded-host') ?? h.get('host');
      const proto = h.get('x-forwarded-proto') ?? 'https';
      const res = await fetch(`${proto}://${host}${url}`);
      return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
    } catch {
      return null;
    }
  }
}

/**
 * One-time copy of the directory the site shows today (content/fellowships.csv merged with the registered
 * list, plus logos and photos from /public) into Sanity, so it can be edited here. Existing Sanity
 * fellowships are never touched. Meeting times that were never confirmed are left out on purpose.
 */
export async function importDirectory(_: ImportState): Promise<ImportState> {
  const admin = await getAdmin();
  if (!admin || !can(admin.role, 'fellowships')) return { error: 'You don’t have access to fellowships.' };
  const client = sanityWriteClient();
  if (!client) return { error: 'Needs Sanity and SANITY_API_WRITE_TOKEN (see the README).' };

  const existing = new Set(await client.fetch<string[]>(`*[_type == "fellowship"].slug.current`));
  const todo = localFellowships().filter((f) => !existing.has(f.slug));
  const photos = photoManifest.fellowships as Record<string, { url: string; alt: string }[]>;
  const assetIds = new Map<string, string>();

  const asset = async (url: string) => {
    if (!url.startsWith('/')) return null;
    if (assetIds.has(url)) return assetIds.get(url)!;
    const buf = await publicFile(url);
    if (!buf) return null;
    const a = await client.assets.upload('image', buf, { filename: path.basename(url) });
    assetIds.set(url, a._id);
    return a._id;
  };
  const image = (ref: string, alt: string, withKey = false) => ({
    _type: 'image' as const, ...(withKey && { _key: key() }), asset: { _type: 'reference' as const, _ref: ref }, alt,
  });

  let done = 0;
  try {
    for (const f of todo) {
      const logoRef = f.logo?.url ? await asset(f.logo.url) : null;
      const photoRefs: string[] = [];
      for (const p of photos[f.slug] ?? []) {
        const ref = await asset(p.url);
        if (ref) photoRefs.push(ref);
      }
      const doc: Record<string, unknown> = {
        _id: `fellowship-${f.slug}`,
        _type: 'fellowship',
        slug: { _type: 'slug', current: f.slug },
        name: f.name,
        type: f.type,
        status: f.status,
      };
      for (const k of PLAIN) if (f[k]) doc[k] = f[k];
      if (!f.placeholder) {
        doc.meetings = f.meetings.map((m) => ({ _type: 'meeting', _key: key(), day: m.day, ...(m.time && { time: m.time }), ...(m.label && { label: m.label }) }));
        if (f.venue) doc.venue = f.venue;
      }
      if (logoRef) doc.logo = image(logoRef, `${f.name} logo`);
      if (photoRefs.length) doc.photos = photoRefs.map((ref, i) => image(ref, `${f.shortName ?? f.name}, photo ${i + 1}`, true));
      await client.createIfNotExists(doc as { _id: string; _type: string });
      done++;
    }
  } catch (err) {
    console.error('[admin] directory import failed', err);
    if (done) { updateTag('sanity'); revalidatePath('/', 'layout'); }
    return { error: `Stopped after ${done} of ${todo.length}: ${err instanceof Error ? err.message : 'unknown error'}. Press the button again to carry on.` };
  }

  updateTag('sanity');
  revalidatePath('/', 'layout');
  redirect(`/backoffice/fellowships?imported=${done}`);
}
