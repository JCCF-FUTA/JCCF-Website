'use server';

import { createHash } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { cardOptions, type CardOptions } from '@/lib/newsletter/cards';
import { normaliseDraft, type Draft } from '@/lib/newsletter/content';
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
    .insert({ created_by: admin.email, template: 'letter', audience: { subscribers: false, presidents: false, lists: [listId], emails: [] } })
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
