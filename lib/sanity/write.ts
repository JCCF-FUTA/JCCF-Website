import 'server-only';
import { createClient } from 'next-sanity';
import { apiVersion, dataset, projectId } from './env';

/**
 * Sanity client with write access, for the admin dashboard's server actions only (never the browser).
 * Needs SANITY_API_WRITE_TOKEN (Sanity → API → Tokens, "Editor"). No CDN: admins see their own edits at once.
 */
export function sanityWriteClient() {
  const token = process.env.SANITY_API_WRITE_TOKEN;
  if (!projectId || !token) return null;
  return createClient({ projectId, dataset, apiVersion, token, useCdn: false, perspective: 'published' });
}

export type { EditableFellowship } from '../types';

const FIELDS = `_id, name, shortName, "slug": slug.current, type, status, description, history, meetings[]{ day, time, label },
  venue, presidentName, phone, email, whatsapp, instagram, facebook, youtube, tiktok, x, telegram, website,
  "logoUrl": logo.asset->url, "mainPhotoUrl": image.asset->url, "photos": photos[]{ _key, "url": asset->url }`;

export const ALL_FELLOWSHIPS_QUERY = `*[_type == "fellowship" && !(_id in path("drafts.**"))] | order(name asc){ ${FIELDS} }`;
export const ONE_FELLOWSHIP_QUERY = `*[_type == "fellowship" && slug.current == $slug && !(_id in path("drafts.**"))][0]{ ${FIELDS} }`;
