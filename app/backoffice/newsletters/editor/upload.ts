import { FILE_TYPES, fileExt, MAX_FILE_BYTES, type Attachment } from '@/lib/newsletter/content';
import { fileUploadTicket, imageUploadTicket } from '../actions';

const MAX_BYTES = 10 * 1024 * 1024; // Cloudinary free plan: 10 MB per image

/**
 * Upload a photo straight from the browser to Cloudinary with a server-signed ticket, and return the
 * email-ready URL: at most 1200px wide, auto quality, JPG (Outlook doesn't show WebP).
 */
export async function uploadImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Choose a photo (JPG or PNG).');
  if (file.size > MAX_BYTES) throw new Error('That photo is over 10 MB. Choose a smaller one.');
  const ticket = await imageUploadTicket();
  if (!ticket.ok) throw new Error(ticket.error);
  const body = new FormData();
  body.append('file', file);
  for (const [k, v] of Object.entries(ticket.fields)) body.append(k, v);
  const res = await fetch(ticket.url, { method: 'POST', body });
  const json = (await res.json().catch(() => ({}))) as { public_id?: string; error?: { message?: string } };
  if (!res.ok || !json.public_id) throw new Error(`Upload failed: ${json.error?.message ?? res.statusText}`);
  return `https://res.cloudinary.com/${ticket.cloudName}/image/upload/w_1200,c_limit,q_auto,f_jpg/${json.public_id}`;
}

/** Upload a document straight from the browser to Supabase Storage; returns it ready for the email. */
export async function uploadFile(file: File): Promise<Attachment> {
  if (!FILE_TYPES[fileExt(file.name)]) throw new Error('Attach a PDF, Word, Excel, PowerPoint, text, image or ZIP file.');
  if (file.size > MAX_FILE_BYTES) throw new Error(`“${file.name}” is over ${MAX_FILE_BYTES / 1024 / 1024} MB. Make it smaller, or share it from Google Drive and add a link.`);
  const ticket = await fileUploadTicket(file.name, file.size);
  if (!ticket.ok) throw new Error(ticket.error);
  const body = new FormData();
  body.append('cacheControl', '3600');
  body.append('', file);
  const res = await fetch(ticket.uploadUrl, { method: 'PUT', body, headers: { 'x-upsert': 'false' } });
  if (!res.ok) {
    const json = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
    throw new Error(`Upload failed: ${json.message ?? json.error ?? res.statusText}`);
  }
  return { name: file.name, url: ticket.url, size: file.size };
}
