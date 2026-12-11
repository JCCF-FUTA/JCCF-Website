import 'server-only';
import { createHash } from 'node:crypto';

/**
 * Cloudinary signed uploads: the browser sends the file straight to Cloudinary (so nothing big passes
 * through Vercel, which caps a request at 4.5 MB). Only the signature is made here, with
 * CLOUDINARY_API_SECRET, which never reaches the browser.
 */
export function cloudinaryConfig() {
  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const secret = process.env.CLOUDINARY_API_SECRET;
  return cloudName && apiKey && secret ? { cloudName, apiKey, secret } : null;
}

/** Cloudinary's signature: the parameters sorted by name, joined as a=1&b=2, then SHA-1 with the secret. */
export function signParams(params: Record<string, string>, secret: string) {
  const toSign = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join('&');
  return createHash('sha1').update(toSign + secret).digest('hex');
}

export type SignedUpload = { url: string; fields: Record<string, string>; cloudName: string };

/**
 * Fields for one signed upload. `resourceType` is "video" for audio: Cloudinary keeps audio with video
 * (the "raw" type has a 10 MB limit and no duration). The same fields go with every piece of a chunked upload.
 */
export function signedUpload(resourceType: 'image' | 'video', params: Record<string, string>): SignedUpload | null {
  const cfg = cloudinaryConfig();
  if (!cfg) return null;
  const all = { ...params, timestamp: String(Math.floor(Date.now() / 1000)) };
  return {
    cloudName: cfg.cloudName,
    url: `https://api.cloudinary.com/v1_1/${cfg.cloudName}/${resourceType}/upload`,
    fields: { ...all, api_key: cfg.apiKey, signature: signParams(all, cfg.secret) },
  };
}

/** Cloudinary public ids we create: letters, digits, _ - / only (never a path that climbs out of a folder). */
export const isPublicId = (s: unknown): s is string => typeof s === 'string' && /^[\w-]+(\/[\w-]+)*$/.test(s) && s.length <= 200;

/**
 * Delete one image from Cloudinary (a replaced or removed portrait, or a purged person's). Returns false when
 * Cloudinary isn't set up or refused; the caller carries on (an orphaned image costs nothing visible).
 */
export async function destroyImage(publicId: string | null | undefined): Promise<boolean> {
  const cfg = cloudinaryConfig();
  if (!cfg || !isPublicId(publicId)) return false;
  const params = { public_id: publicId, timestamp: String(Math.floor(Date.now() / 1000)) };
  const body = new URLSearchParams({ ...params, api_key: cfg.apiKey, signature: signParams(params, cfg.secret) });
  try {
    const res = await fetch(`https://api.cloudinary.com/v1_1/${cfg.cloudName}/image/destroy`, { method: 'POST', body, cache: 'no-store' });
    const out = (await res.json().catch(() => ({}))) as { result?: string };
    return res.ok && (out.result === 'ok' || out.result === 'not found');
  } catch {
    return false;
  }
}
