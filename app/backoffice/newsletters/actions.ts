'use server';

import { createHash, randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { cardOptions, type CardOptions } from '@/lib/newsletter/cards';
import { FILE_TYPES, fileExt, MAX_FILE_BYTES, normaliseDraft, type Draft } from '@/lib/newsletter/content';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { draftHash } from '@/lib/newsletter/hash';
import { hasWords } from '@/lib/newsletter/drafts';
import { missingColumn, restoreCutoff } from '@/lib/soft-delete';
import { getAdmin } from '../guard';

const NO_DB = 'Connect Supabase and run migration 0003 first.';

/** "New message": opens the editor with nothing saved. The first save (or autosave) creates the draft. */
export async function createCampaign() {
  redirect('/backoffice/newsletters/new');
}

/** "Write to this list" (from a list's page): a new letter already addressed to that list only. Saved on the first edit. */
export async function createCampaignFor(listId: string) {
  redirect(/^[0-9a-f-]{36}$/i.test(listId) ? `/backoffice/newsletters/new?list=${listId}` : '/backoffice/newsletters/new');
}

export type CreateResult = { ok: true; id: string; savedAt: string } | { ok: false; error: string };

/**
 * The first save of a new message creates its row. Only once a subject or message has been typed
 * (autosave), or when "Save draft" is pressed: opening New message and leaving creates nothing.
 */
export async function createDraft(input: Draft, manual = false): Promise<CreateResult> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: 'You were signed out. Sign in again in another tab, then press Save.' };
  if (!admin.sb) return { ok: false, error: NO_DB };
  const d = normaliseDraft({ ...input, signature_office: input.signatureOffice });
  if (!manual && !hasWords(d)) return { ok: false, error: 'Nothing to save yet.' };
  const { data, error } = await admin.sb.from('campaigns').insert({
    created_by: admin.email, template: d.template, subject: d.subject.slice(0, 200), preheader: d.preheader.slice(0, 300),
    content: d.content, signature_office: d.signatureOffice, audience: d.audience,
  }).select('id, updated_at').single();
  if (error) return { ok: false, error: error.message };
  revalidatePath('/backoffice/newsletters');
  return { ok: true, id: data.id as string, savedAt: data.updated_at as string };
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
    .is('deleted_at', null)
    .select('test_hash, updated_at')
    .maybeSingle();
  if (error && missingColumn(error)) return saveDraftBefore0019(admin.sb, id, d);
  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: 'This message has already been sent, so it can’t be changed. Duplicate it to send again.' };
  revalidatePath('/backoffice/newsletters');
  return { ok: true, savedAt: data.updated_at, tested: !!data.test_hash && data.test_hash === draftHash(d) };
}

/** Until migration 0019 is in there is no deleted_at column: save without that check. */
async function saveDraftBefore0019(sb: NonNullable<Awaited<ReturnType<typeof getAdmin>>>['sb'], id: string, d: Draft): Promise<SaveResult> {
  const { data, error } = await sb!.from('campaigns').update({
    template: d.template, subject: d.subject.slice(0, 200), preheader: d.preheader.slice(0, 300), content: d.content,
    signature_office: d.signatureOffice, audience: d.audience, updated_at: new Date().toISOString(),
  }).eq('id', id).in('status', ['draft', 'test_sent']).select('test_hash, updated_at').maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: 'This message has already been sent, so it can’t be changed. Duplicate it to send again.' };
  return { ok: true, savedAt: data.updated_at, tested: !!data.test_hash && data.test_hash === draftHash(d) };
}

/**
 * Delete a draft (or tested draft) that was never sent. A soft delete: it moves to Recently deleted
 * and can be restored for 30 days.
 */
export async function deleteDraft(id: string) {
  const admin = await getAdmin();
  if (!admin?.sb) redirect('/backoffice/newsletters');
  const { data, error } = await admin.sb.from('campaigns')
    .update({ deleted_at: new Date().toISOString(), deleted_by: admin.email })
    .eq('id', id).in('status', ['draft', 'test_sent']).is('deleted_at', null).select('id');
  if (error) redirect(`/backoffice/newsletters?error=${encodeURIComponent(missingColumn(error) ? 'Deleting drafts needs migration 0019_soft_delete_admins_handover.sql. Run it in the Supabase SQL editor.' : error.message)}`);
  revalidatePath('/backoffice/newsletters');
  redirect(data?.length ? '/backoffice/newsletters?done=deleted' : '/backoffice/newsletters');
}

/** Bring a deleted draft back (within 30 days). */
export async function restoreDraft(id: string) {
  const admin = await getAdmin();
  if (!admin?.sb) redirect('/backoffice/newsletters');
  const { error } = await admin.sb.from('campaigns').update({ deleted_at: null, deleted_by: null })
    .eq('id', id).not('deleted_at', 'is', null).gte('deleted_at', restoreCutoff());
  if (error) redirect(`/backoffice/newsletters?filter=deleted&error=${encodeURIComponent(error.message)}`);
  revalidatePath('/backoffice/newsletters');
  redirect(`/backoffice/newsletters/${id}`);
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
