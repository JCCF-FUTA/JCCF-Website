'use server';

import { createHash, randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { cardOptions, type CardOptions } from '@/lib/newsletter/cards';
import { FILE_TYPES, fileExt, MAX_FILE_BYTES, normaliseDraft, type Draft } from '@/lib/newsletter/content';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { draftHash } from '@/lib/newsletter/hash';
import { getAdmin } from '../guard';

const NO_DB = 'Connect Supabase and run migration 0003 first.';

/** "New message": create an empty draft and open it. */
export async function createCampaign() {
  const admin = await getAdmin();
  if (!admin) redirect('/backoffice/login');
  if (!admin.sb) redirect('/backoffice/newsletters/preview');
  const { data, error } = await admin.sb.from('campaigns').insert({ created_by: admin.email }).select('id').single();
  if (error) redirect(`/backoffice/newsletters?error=${encodeURIComponent(error.message)}`);
  redirect(`/backoffice/newsletters/${data.id}`);
}

/** "Write to this list" (from a list's page): a new draft already addressed to that list only. */
export async function createCampaignFor(listId: string) {
  const admin = await getAdmin();
  if (!admin) redirect('/backoffice/login');
  if (!admin.sb || !/^[0-9a-f-]{36}$/i.test(listId)) redirect('/backoffice/newsletters');
  const { data, error } = await admin.sb.from('campaigns')
    .insert({ created_by: admin.email, template: 'letter', audience: { subscribers: false, presidents: false, contactLists: [], lists: [listId], emails: [] } })
    .select('id').single();
  if (error) redirect(`/backoffice/newsletters?error=${encodeURIComponent(error.message)}`);
  redirect(`/backoffice/newsletters/${data.id}`);
}

/** "Duplicate": a new draft with the same template, subject, content and audience. It needs its own test. */
export async function duplicateCampaign(id: string) {
  const admin = await getAdmin();
  if (!admin) redirect('/backoffice/login');
  if (!admin.sb) redirect('/backoffice/newsletters');
  const { data: c } = await admin.sb.from('campaigns').select('template, subject, preheader, content, signature_office, audience').eq('id', id).maybeSingle();
  if (!c) redirect('/backoffice/newsletters');
  const { data, error } = await admin.sb.from('campaigns').insert({ ...c, created_by: admin.email }).select('id').single();
  if (error) redirect(`/backoffice/newsletters?error=${encodeURIComponent(error.message)}`);
  redirect(`/backoffice/newsletters/${data.id}`);
}

export type SaveResult = { ok: true; savedAt: string; tested: boolean } | { ok: false; error: string };

/** Autosave (every 10 seconds while there are changes) and "Save draft". Only drafts can change. */
export async function saveDraft(id: string, input: Draft): Promise<SaveResult> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: 'You were signed out. Sign in again in another tab, then press Save.' };
  if (!admin.sb) return { ok: false, error: NO_DB };
  const d = normaliseDraft({ ...input, signature_office: input.signatureOffice });
  const { data, error } = await admin.sb
    .from('campaigns')
    .update({
      template: d.template,
      subject: d.subject.slice(0, 200),
      preheader: d.preheader.slice(0, 300),
      content: d.content,
      signature_office: d.signatureOffice,
      audience: d.audience,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .in('status', ['draft', 'test_sent'])
    .select('test_hash, updated_at')
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: 'This message has already been sent, so it can’t be changed. Duplicate it to send again.' };
  revalidatePath('/backoffice/newsletters');
  return { ok: true, savedAt: data.updated_at, tested: !!data.test_hash && data.test_hash === draftHash(d) };
}

/** Delete a draft that was never sent. */
export async function deleteDraft(id: string) {
  const admin = await getAdmin();
  if (!admin?.sb) return;
  await admin.sb.from('campaigns').delete().eq('id', id).in('status', ['draft', 'test_sent']);
  revalidatePath('/backoffice/newsletters');
  redirect('/backoffice/newsletters');
}

export type UploadTicket =
  | { ok: true; url: string; fields: Record<string, string>; cloudName: string }
  | { ok: false; error: string };

/**
 * Signed Cloudinary upload for the editor's images. The browser sends the file straight to Cloudinary
 * (so big photos never pass through Vercel's 4.5 MB limit); only the signature is made here, with the
 * secret that never leaves the server. Images go to newsletter/YYYY-MM.
 */
export async function imageUploadTicket(): Promise<UploadTicket> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: 'Sign in again to upload.' };
  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const secret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !secret) return { ok: false, error: 'Image uploads need Cloudinary: add NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET (SETUP.md).' };
  const now = new Date();
  const params: Record<string, string> = {
    allowed_formats: 'jpg,jpeg,png,webp,heic',
    folder: `newsletter/${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`,
    timestamp: String(Math.floor(now.getTime() / 1000)),
  };
  const toSign = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join('&');
  const signature = createHash('sha1').update(toSign + secret).digest('hex');
  return { ok: true, cloudName, url: `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, fields: { ...params, api_key: apiKey, signature } };
}

const FILE_BUCKET = 'newsletter-files';

export type FileTicket = { ok: true; uploadUrl: string; url: string } | { ok: false; error: string };

/**
 * Permission to upload one file to Supabase Storage (bucket "newsletter-files", made on first use).
 * The browser uploads straight to the returned one-time URL, so big files don't pass through the server.
 * The bucket is public: anyone with a file's link can download it. Links contain a random id, so they
 * can't be guessed, but don't attach anything that mustn't leave the Household.
 */
export async function fileUploadTicket(name: string, size: number): Promise<FileTicket> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: 'Sign in again to upload.' };
  const db = supabaseAdmin();
  if (!db) return { ok: false, error: 'File uploads need Supabase (SETUP.md §4).' };
  const ext = fileExt(name);
  if (!FILE_TYPES[ext]) return { ok: false, error: 'Attach a PDF, Word, Excel, PowerPoint, text, image or ZIP file.' };
  if (!(size > 0) || size > MAX_FILE_BYTES) return { ok: false, error: `That file is over ${MAX_FILE_BYTES / 1024 / 1024} MB. Make it smaller (for a PDF, “Reduce file size”) or share it from Google Drive and add a link.` };

  const { error: noBucket } = await db.storage.getBucket(FILE_BUCKET);
  if (noBucket) {
    const { error } = await db.storage.createBucket(FILE_BUCKET, { public: true, fileSizeLimit: MAX_FILE_BYTES });
    if (error && !/already exists/i.test(error.message)) return { ok: false, error: `Couldn’t set up file storage: ${error.message}` };
  }
  // Readable file name in the path (and in the download), behind a random folder so links can't be guessed.
  const base = name.replace(/\.[^.]+$/, '').normalize('NFKD').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'file';
  const now = new Date();
  const path = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}/${randomUUID()}/${base}.${ext}`;
  const { data, error } = await db.storage.from(FILE_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return { ok: false, error: `Couldn’t start the upload: ${error?.message ?? 'no upload link'}` };
  const url = db.storage.from(FILE_BUCKET).getPublicUrl(path, { download: name.slice(0, 150) }).data.publicUrl;
  return { ok: true, uploadUrl: data.signedUrl, url };
}

/** Programmes and sermons to choose from for the editor's cards and "Fill from a programme". */
export async function listCards(): Promise<({ ok: true } & CardOptions) | { ok: false; error: string }> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: 'You were signed out. Sign in again in another tab.' };
  try {
    return { ok: true, ...(await cardOptions()) };
  } catch (e) {
    return { ok: false, error: `Couldn’t load programmes and sermons: ${(e as Error).message}` };
  }
}
