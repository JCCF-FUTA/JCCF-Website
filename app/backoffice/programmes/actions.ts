'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath, updateTag } from 'next/cache';
import { redirect } from 'next/navigation';
import { signedUpload, type SignedUpload } from '@/lib/cloudinary';
import { slugify } from '@/lib/content/fellowship-sheet';
import { audit } from '@/lib/lists/audit';
import { SESSION_LABEL_EXPECTED } from '@/lib/lists/sessions';
import { buildSlots, isDay, isUnlocked, normaliseSession, type Slot } from '@/lib/programmes/programme-types';
import { getProgrammeTypes } from '@/lib/programmes/types-data';
import { sanityWriteClient } from '@/lib/sanity/write';
import { parseDuration, youtubeIdFrom } from '@/lib/sermons/audio-rules';
import { getAdmin } from '../guard';
import { dayOf, getProgramme, sermonFor, typeOf } from './data';

/**
 * Programmes & Sermons (backoffice). Programmes and sermons are stored in Sanity (the public dataset: only
 * public content goes there). Every change is published straight away and logged in the change history.
 * Nothing is deleted here: a programme is hidden from the website instead.
 */
export type FormState = { errors?: string[]; ok?: string } | undefined;

const NO_SANITY = 'Saving needs Sanity and a write token (SANITY_API_WRITE_TOKEN).';
const MAX_IMAGE = 4 * 1024 * 1024;
const text = (form: FormData, k: string) => String(form.get(k) ?? '').trim();
const safeId = (s: string) => s.replace(/[^\w-]/g, '-');
const TELEGRAM = /^https:\/\/t\.me\/[\w/+-]+$/;

function refresh(id?: string) {
  updateTag('sanity');
  revalidatePath('/', 'layout');
  revalidatePath('/backoffice/programmes');
  if (id) revalidatePath(`/backoffice/programmes/${id}`);
}

async function guard() {
  const admin = await getAdmin();
  const client = sanityWriteClient();
  return { admin, client };
}

async function log(admin: NonNullable<Awaited<ReturnType<typeof getAdmin>>>, summary: string, before?: Record<string, unknown> | null, after?: Record<string, unknown> | null) {
  if (admin.sb) await audit(admin.sb, admin.email, [{ action: 'changed', area: 'programmes', summary, before: before ?? null, after: after ?? null }]);
}

/** A web address no other programme uses. */
async function freeSlug(client: NonNullable<ReturnType<typeof sanityWriteClient>>, type: string, base: string, id: string) {
  let slug = base || 'programme';
  for (let n = 2; ; n++) {
    const clash = await client.fetch<string | null>(`*[_type == $type && slug.current == $slug && _id != $id && !(_id in path("drafts.**"))][0]._id`, { type, slug, id });
    if (!clash) return slug;
    slug = `${base}-${n}`.slice(0, 90);
  }
}

/** New programme, or "edit the group": type, session, title, dates, venue, description, livestream, flyer. */
export async function saveProgramme(_: FormState, form: FormData): Promise<FormState> {
  const { admin, client } = await guard();
  if (!admin) return { errors: ['Sign in with a backoffice Google account first.'] };
  if (!client) return { errors: [NO_SANITY] };
  const types = await getProgrammeTypes();
  const id = text(form, '_id') || null;
  const existing = id ? await getProgramme(id) : null;
  if (id && !existing) return { errors: ['That programme wasn’t found. Go back to the list.'] };

  const type = types.find((t) => t.slug === text(form, 'type'));
  const session = normaliseSession(text(form, 'session'));
  const title = text(form, 'title');
  const start = text(form, 'startDate');
  const end = text(form, 'endDate') || start;
  const time = text(form, 'startTime');
  const venue = text(form, 'venue');
  const summary = text(form, 'summary');
  const livestreamUrl = text(form, 'livestreamUrl');
  const ministers = Number(text(form, 'ministers') || type?.defaultMinisters || 1);
  const flyer = form.get('flyer');
  const flyerFile = flyer instanceof File && flyer.size > 0 ? flyer : null;

  const errors: string[] = [];
  if (!type) errors.push('Choose the programme type.');
  if (!session) errors.push(SESSION_LABEL_EXPECTED);
  if (!title) errors.push('Give the programme a title.');
  if (!isDay(start)) errors.push('Choose the start date.');
  if (!isDay(end) || end < start) errors.push('The end date must be on or after the start date.');
  if (time && !/^\d{2}:\d{2}$/.test(time)) errors.push('Write the time like 16:00, or leave it empty.');
  if (summary.length > 240) errors.push('Keep the description under 240 characters (the full write-up goes under More details).');
  if (livestreamUrl && !/^https:\/\/\S+$/.test(livestreamUrl)) errors.push('The livestream link must start with https://');
  if (livestreamUrl && type && !type.livestreamAllowed) errors.push(`${type.name} programmes don’t have a livestream.`);
  if (type?.sermonModel === 'ministers' && !(ministers >= 1 && ministers <= 10)) errors.push('Choose between 1 and 10 ministers.');
  if (flyerFile && (!flyerFile.type.startsWith('image/') || flyerFile.size > MAX_IMAGE)) errors.push('The flyer must be a picture under 4 MB.');
  if (errors.length || !type || !session) return { errors };

  const values: Record<string, unknown> = {
    title, kind: type.name, series: type.series, session, venue: venue || undefined, summary: summary || undefined,
    start: `${start}T${time || '00:00'}:00+01:00`, end: `${end}T${time ? time : '23:59'}:00+01:00`, allDay: !time,
    livestreamUrl: type.livestreamAllowed && livestreamUrl ? livestreamUrl : undefined,
    slots: buildSlots(type, start, ministers, existing?.slots ?? []),
    ...(type.id ? { programmeType: { _type: 'reference', _ref: type.id } } : {}),
  };
  const unset = Object.entries(values).filter(([, v]) => v === undefined).map(([k]) => k);
  if (!type.id) unset.push('programmeType');
  if (!type.livestreamAllowed) unset.push('livestreamUrl');
  for (const k of unset) delete values[k];

  let savedId = id;
  try {
    if (flyerFile) {
      const asset = await client.assets.upload('image', Buffer.from(await flyerFile.arrayBuffer()), { filename: flyerFile.name, contentType: flyerFile.type });
      values.flyer = { _type: 'image', asset: { _type: 'reference', _ref: asset._id }, alt: `${title} flyer` };
    }
    if (id) {
      let patch = client.patch(id).set(values);
      if (unset.length) patch = patch.unset([...new Set(unset)]);
      await patch.commit();
    } else {
      savedId = `programme-${randomUUID()}`;
      const slug = await freeSlug(client, 'programme', slugify(title).slice(0, 80), savedId);
      await client.create({ _id: savedId, _type: 'programme', ...values, slug: { _type: 'slug', current: slug }, remindersEnabled: true });
    }
  } catch (err) {
    return { errors: [`Sanity didn’t accept the change: ${err instanceof Error ? err.message : 'unknown error'}`] };
  }
  await log(admin, `${id ? 'Edited' : 'Added'} the programme “${title}” (${type.name}, ${session})`, existing ? { title: existing.title, start: existing.start, venue: existing.venue } : null, { title, start: values.start, venue });
  refresh(savedId ?? undefined);
  redirect(`/backoffice/programmes/${savedId}?saved=${id ? 'programme' : 'new'}`);
}

/** Plan the ministers: name and title for each slot, any time (before or after the event). */
export async function saveMinisters(_: FormState, form: FormData): Promise<FormState> {
  const { admin, client } = await guard();
  if (!admin) return { errors: ['Sign in first.'] };
  if (!client) return { errors: [NO_SANITY] };
  const p = await getProgramme(text(form, '_id'));
  if (!p) return { errors: ['That programme wasn’t found.'] };
  const slots: Slot[] = p.slots.map((s) => ({
    ...s,
    ministerName: text(form, `name-${s._key}`).slice(0, 120) || null,
    ministerTitle: text(form, `title-${s._key}`).slice(0, 60) || null,
  }));
  try {
    await client.patch(p._id).set({ slots }).commit();
  } catch (err) {
    return { errors: [`Sanity didn’t accept the change: ${err instanceof Error ? err.message : 'unknown error'}`] };
  }
  await log(admin, `Planned the ministers for “${p.title}”`, { slots: p.slots }, { slots });
  refresh(p._id);
  return { ok: 'Ministers saved.' };
}

/** A slot's sermon, once the slot's date has passed: title, minister, audio, YouTube, Telegram, notes. */
export async function saveSlotSermon(_: FormState, form: FormData): Promise<FormState> {
  const { admin, client } = await guard();
  if (!admin) return { errors: ['Sign in first.'] };
  if (!client) return { errors: [NO_SANITY] };
  const types = await getProgrammeTypes();
  const p = await getProgramme(text(form, '_id'));
  if (!p) return { errors: ['That programme wasn’t found.'] };
  const t = typeOf(p, types);
  const slot = p.slots.find((s) => s._key === text(form, 'slotKey'));
  if (!t || !slot) return { errors: ['That sermon slot wasn’t found. Reload the page.'] };
  const today = dayOf(new Date().toISOString());
  const end = dayOf(p.end ?? p.start);
  if (!isUnlocked(t, slot, end, today)) return { errors: ['This sermon can be added after the day it’s preached.'] };

  const title = text(form, 'title');
  const preacher = text(form, 'preacher');
  const youtubeRaw = text(form, 'youtube');
  const youtubeId = youtubeRaw ? youtubeIdFrom(youtubeRaw) : null;
  const audioUrl = text(form, 'audioUrl');
  const telegramUrl = text(form, 'telegramUrl');
  const durationRaw = text(form, 'duration');
  const durationSec = durationRaw ? parseDuration(durationRaw) : null;
  const sizeRaw = text(form, 'audioSizeMb');
  const audioSizeMb = sizeRaw ? Number(sizeRaw) : null;
  const notes = text(form, 'notes');
  const errors: string[] = [];
  if (!title) errors.push('Add the sermon’s title.');
  if (youtubeRaw && !youtubeId) errors.push('That YouTube link doesn’t look right. Paste the link from YouTube’s Share button.');
  if (audioUrl && !/^https:\/\/\S+$/.test(audioUrl)) errors.push('The audio link must start with https://');
  if (telegramUrl && !TELEGRAM.test(telegramUrl)) errors.push('The Telegram link should look like https://t.me/jccffuta/123');
  if (!youtubeId && !audioUrl && !telegramUrl) errors.push('Add the audio, a YouTube link or a Telegram link.');
  if (durationRaw && durationSec == null) errors.push('Write the length like 52:10 or 1:02:15.');
  if (sizeRaw && !(audioSizeMb! > 0 && audioSizeMb! <= 500)) errors.push('The file size must be a number of MB.');
  if (errors.length) return { errors };

  const existing = sermonFor(p, slot);
  const sermonId = existing?._id ?? `sermon-${safeId(p._id)}-${safeId(slot._key)}`;
  const preached = slot.date ?? end;
  const base = slugify(`${title}${slot.day ? ` day ${slot.day}` : ''} ${p.session ?? ''}`).slice(0, 80);
  const slug = existing?.slug ?? (await freeSlug(client, 'sermon', base, sermonId));
  const values: Record<string, unknown> = {
    title, slug: { _type: 'slug', current: slug }, date: today, datePreached: preached, programme: { _type: 'reference', _ref: p._id },
    slotKey: slot._key, series: p.title,
    ...(slot.day ? { dayNumber: slot.day } : {}),
  };
  const optional: Record<string, unknown> = { preacher: preacher || slot.ministerName, ministerTitle: text(form, 'ministerTitle') || slot.ministerTitle, youtubeId, audioUrl, audioSizeMb, durationSec, telegramUrl, notes };
  const empty: string[] = [];
  for (const [k, v] of Object.entries(optional)) { if (v === null || v === '' || v === undefined) empty.push(k); else values[k] = v; }
  if (existing) delete values.date; // keep when it was first added
  try {
    if (existing) {
      let patch = client.patch(existing._id).set(values);
      if (empty.length) patch = patch.unset(empty);
      await patch.commit();
    } else {
      await client.create({ _id: sermonId, _type: 'sermon', ...values });
    }
  } catch (err) {
    return { errors: [`Sanity didn’t accept the change: ${err instanceof Error ? err.message : 'unknown error'}`] };
  }
  await log(admin, `${existing ? 'Edited' : 'Added'} the sermon “${title}” (${p.title}${slot.day ? `, day ${slot.day}` : ''})`);
  refresh(p._id);
  return { ok: 'Sermon saved. It’s on the site within a minute.' };
}

/** Hide a programme from the website (and every email), or show it again. Nothing is deleted. */
export async function setProgrammeHidden(form: FormData) {
  const { admin, client } = await guard();
  const id = text(form, '_id');
  if (!admin || !client || !/^[\w.-]+$/.test(id)) redirect('/backoffice/programmes');
  const hidden = form.get('hidden') === 'true';
  const p = await getProgramme(id);
  await client.patch(id).set({ hidden }).commit();
  // A hidden programme gets no more automatic emails.
  if (hidden && admin.sb) await admin.sb.from('scheduled_messages').update({ status: 'skipped', error: 'The programme was hidden from the website.', updated_at: new Date().toISOString() }).eq('ref', id).in('status', ['planned', 'ready']);
  await log(admin, `${hidden ? 'Hid' : 'Showed'} the programme “${p?.title ?? id}” ${hidden ? 'from' : 'on'} the website`);
  refresh(id);
  redirect(`/backoffice/programmes/${id}?saved=${hidden ? 'hidden' : 'shown'}`);
}

export type PhotoTicket = ({ ok: true } & SignedUpload) | { ok: false; error: string };

/** Permission for the browser to upload one photo straight to Cloudinary, into jccf/programmes/<slug>. */
export async function photoTicket(programmeId: string): Promise<PhotoTicket> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: 'Sign in again to upload.' };
  const p = await getProgramme(programmeId);
  if (!p) return { ok: false, error: 'That programme wasn’t found.' };
  const t = signedUpload('image', { folder: `jccf/programmes/${slugify(p.slug ?? p.title).slice(0, 60) || 'programme'}` });
  return t ? { ok: true, ...t } : { ok: false, error: 'Photo uploads need Cloudinary (NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET).' };
}

type PhotoIn = { _key: string; url: string; publicId?: string | null; caption?: string | null; width?: number | null; height?: number | null; cover?: boolean | null };

/** Save the photos: their order, captions and the cover. Removing one here only takes it off the page. */
export async function savePhotos(programmeId: string, photos: PhotoIn[]): Promise<{ ok: boolean; error?: string }> {
  const { admin, client } = await guard();
  if (!admin || !client) return { ok: false, error: NO_SANITY };
  const p = await getProgramme(programmeId);
  if (!p) return { ok: false, error: 'That programme wasn’t found.' };
  const cloud = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  const clean = photos.slice(0, 300).filter((x) => typeof x.url === 'string' && x.url.startsWith(`https://res.cloudinary.com/${cloud}/`)).map((x, i) => ({
    _key: /^[\w-]{1,40}$/.test(x._key) ? x._key : `p${i}${Date.now().toString(36)}`, _type: 'galleryPhoto', url: x.url,
    publicId: typeof x.publicId === 'string' ? x.publicId.slice(0, 200) : undefined, caption: typeof x.caption === 'string' ? x.caption.trim().slice(0, 200) || undefined : undefined,
    width: Number(x.width) || undefined, height: Number(x.height) || undefined, cover: x.cover === true || undefined,
  }));
  if (clean.filter((x) => x.cover).length > 1) clean.forEach((x, i) => { x.cover = i === clean.findIndex((y) => y.cover) || undefined; });
  try {
    await client.patch(p._id).set({ galleryPhotos: JSON.parse(JSON.stringify(clean)) }).commit();
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Sanity didn’t accept the change.' };
  }
  await log(admin, `Updated the photos of “${p.title}” (${clean.length})`);
  refresh(p._id);
  return { ok: true };
}
