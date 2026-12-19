'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath, updateTag } from 'next/cache';
import { redirect } from 'next/navigation';
import { signedUpload, type SignedUpload } from '@/lib/cloudinary';
import { slugify } from '@/lib/content/fellowship-sheet';
import { sanityWriteClient } from '@/lib/sanity/write';
import { audioProblem, parseDuration, youtubeIdFrom } from '@/lib/sermons/audio-rules';
import { recordPublish } from '@/lib/admin-content/versions';
import { getAdmin } from '../guard';

export type AudioTicket = ({ ok: true } & SignedUpload) | { ok: false; error: string };

/**
 * Permission for the browser to upload one sermon recording straight to Cloudinary (resource type "video",
 * which is where Cloudinary keeps audio), into sermons/audio as YYYY-MM-DD-title. Uploading the same sermon
 * again replaces the file. The signature is valid for an hour, for every piece of a chunked upload.
 */
export async function audioUploadTicket(input: { name: string; size: number; type: string; title: string; date: string }): Promise<AudioTicket> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: 'Sign in again to upload.' };
  const problem = audioProblem(input.name, input.size, input.type);
  if (problem) return { ok: false, error: problem };
  const date = /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : new Date().toISOString().slice(0, 10);
  const name = slugify(input.title || input.name.replace(/\.\w+$/, '')).slice(0, 60) || 'sermon';
  const ticket = signedUpload('video', {
    folder: 'sermons/audio',
    public_id: `${date}-${name}`,
    overwrite: 'true',
    invalidate: 'true',
    // No allowed_formats: Cloudinary may label an iPhone voice memo (.m4a) "mp4" and refuse it. The file
    // type is checked here and in the browser instead (audioProblem).
  });
  if (!ticket) return { ok: false, error: 'Audio uploads need Cloudinary: add NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET in Vercel (SETUP.md).' };
  return { ok: true, ...ticket };
}

export type SermonFormState = { errors?: string[] } | undefined;

const MAX_IMAGE = 4 * 1024 * 1024;
const TELEGRAM_POST = /^[\w]+\/\d+$/;
const text = (form: FormData, k: string) => String(form.get(k) ?? '').trim();

/** Add or edit a sermon in Sanity. Published straight away; the site shows it within a minute. */
export async function saveSermon(_: SermonFormState, form: FormData): Promise<SermonFormState> {
  const admin = await getAdmin();
  if (!admin) return { errors: ['Sign in with a backoffice Google account first.'] };
  const client = sanityWriteClient();
  if (!client) return { errors: ['Saving needs Sanity and a write token (SANITY_API_WRITE_TOKEN). See the README.'] };

  const errors: string[] = [];
  const id = text(form, '_id') || null;
  const title = text(form, 'title');
  const date = text(form, 'date');
  const datePreached = text(form, 'datePreached');
  const slug = slugify(text(form, 'slug') || title).slice(0, 80);
  const youtubeRaw = text(form, 'youtube');
  const youtubeId = youtubeRaw ? youtubeIdFrom(youtubeRaw) : null;
  const audioUrl = text(form, 'audioUrl');
  const durationRaw = text(form, 'duration');
  const durationSec = durationRaw ? parseDuration(durationRaw) : null;
  const sizeRaw = text(form, 'audioSizeMb');
  const audioSizeMb = sizeRaw ? Number(sizeRaw) : null;
  const telegramPost = text(form, 'telegramPost').replace(/^https?:\/\/t\.me\//, '');
  const telegramUrl = text(form, 'telegramUrl');
  const summary = text(form, 'summary');
  const programme = text(form, 'programme');
  const thumb = form.get('thumbnail');
  const thumbnail = thumb instanceof File && thumb.size > 0 ? thumb : null;

  if (!title) errors.push('Add the sermon’s title.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) errors.push('Add the date it was added.');
  if (datePreached && !/^\d{4}-\d{2}-\d{2}$/.test(datePreached)) errors.push('The date preached doesn’t look right. Choose it from the calendar.');
  if (!slug) errors.push('The web address can’t be empty.');
  if (youtubeRaw && !youtubeId) errors.push('That YouTube link doesn’t look right. Paste the video’s link from the Share button.');
  if (audioUrl && !/^https:\/\/\S+$/.test(audioUrl)) errors.push('The audio link must start with https://');
  if (telegramUrl && !/^https:\/\/t\.me\/[\w/+-]+$/.test(telegramUrl)) errors.push('The Telegram link should look like https://t.me/jccffuta/123');
  if (!youtubeId && !audioUrl && !telegramUrl) errors.push('Add a YouTube link, the audio or a Telegram link.');
  if (durationRaw && durationSec == null) errors.push('Write the length like 52:10 or 1:02:15.');
  if (sizeRaw && !(audioSizeMb! > 0 && audioSizeMb! <= 500)) errors.push('The file size must be a number of MB.');
  if (telegramPost && !TELEGRAM_POST.test(telegramPost)) errors.push('Write the Telegram post like jccffuta/123.');
  if (summary.length > 300) errors.push('Keep the summary under 300 characters.');
  if (thumbnail && !thumbnail.type.startsWith('image/')) errors.push('The thumbnail must be a picture.');
  if (thumbnail && thumbnail.size > MAX_IMAGE) errors.push('The thumbnail is larger than 4 MB. Choose a smaller picture.');
  if (errors.length) return { errors };

  const clash = await client.fetch<string | null>(`*[_type == "sermon" && slug.current == $slug && _id != $id && !(_id in path("drafts.**"))][0]._id`, { slug, id: id ?? '' });
  if (clash) return { errors: [`Another sermon already uses the address /media/${slug}. Change the title or the web address.`] };

  const values: Record<string, unknown> = { title, slug: { _type: 'slug', current: slug }, date };
  const optional: Record<string, unknown> = {
    datePreached, preacher: text(form, 'preacher'), series: text(form, 'series'), scripture: text(form, 'scripture'), summary,
    youtubeId, audioUrl, audioSizeMb, durationSec, telegramPost, telegramUrl, notes: text(form, 'notes'),
    programme: programme ? { _type: 'reference', _ref: programme } : null,
  };
  const empty: string[] = [];
  for (const [k, v] of Object.entries(optional)) {
    if (v === null || v === '') empty.push(k);
    else values[k] = v;
  }

  try {
    if (thumbnail) {
      const asset = await client.assets.upload('image', Buffer.from(await thumbnail.arrayBuffer()), { filename: thumbnail.name, contentType: thumbnail.type });
      values.thumbnail = { _type: 'image', asset: { _type: 'reference', _ref: asset._id }, alt: text(form, 'thumbnailAlt') || `${title}, sermon thumbnail` };
    } else if (form.get('removeThumbnail') === 'on') {
      empty.push('thumbnail');
    }
    if (id) {
      let patch = client.patch(id).set(values);
      if (empty.length) patch = patch.unset(empty);
      await patch.commit();
    } else {
      await client.create({ _id: `sermon-${randomUUID()}`, _type: 'sermon', ...values });
    }
  } catch (err) {
    console.error('[admin] sermon save failed', err);
    return { errors: [`Sanity didn’t accept the change: ${err instanceof Error ? err.message : 'unknown error'}`] };
  }

  updateTag('sanity');
  revalidatePath('/', 'layout');
  redirect(`/backoffice/sermons?saved=${encodeURIComponent(title)}`);
}

/** Delete a sermon from the site. Its audio stays on Cloudinary (it may be linked elsewhere). */
export async function deleteSermon(form: FormData) {
  const admin = await getAdmin();
  const client = sanityWriteClient();
  const id = String(form.get('_id') ?? '');
  if (!admin || !client || !/^[\w.-]+$/.test(id) || id.startsWith('drafts.')) redirect('/backoffice/sermons');
  const doc = await client.getDocument(id);
  await client.transaction().delete(id).delete(`drafts.${id}`).commit();
  // A copy is kept: Settings → History can bring it back.
  if (doc) await recordPublish(admin, { docId: id, docType: 'sermon', label: `sermon “${String(doc.title ?? id)}”`, before: doc, after: null, deleted: true });
  updateTag('sanity');
  revalidatePath('/', 'layout');
  redirect('/backoffice/sermons?deleted=1');
}
