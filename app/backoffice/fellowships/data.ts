import 'server-only';
import { getFellowships } from '@/lib/data';
import { ALL_FELLOWSHIPS_QUERY, ONE_FELLOWSHIP_QUERY, sanityWriteClient, type EditableFellowship } from '@/lib/sanity/write';
import type { Fellowship } from '@/lib/types';

export type AdminFellowship = EditableFellowship & { placeholder?: boolean };

/** What the site shows (Sanity, or content/fellowships.csv) in the admin's shape, for read-only views. */
function fromSite(f: Fellowship): AdminFellowship {
  return {
    _id: '',
    name: f.name,
    shortName: f.shortName,
    slug: f.slug,
    type: f.type,
    status: f.status,
    description: f.description,
    history: f.history,
    meetings: f.meetings,
    venue: f.venue,
    presidentName: f.presidentName,
    phone: f.phone,
    email: f.email,
    whatsapp: f.whatsapp,
    instagram: f.instagram,
    facebook: f.facebook,
    youtube: f.youtube,
    tiktok: f.tiktok,
    x: f.x,
    telegram: f.telegram,
    website: f.website,
    logoUrl: f.logo?.url,
    photos: (f.photos ?? []).map((p) => ({ _key: p.url, url: p.url })),
    placeholder: f.placeholder,
  };
}

/**
 * Editable when the Sanity write token is set (read fresh, no CDN, so a save shows straight away).
 * Otherwise the site's own list, read-only.
 */
export async function adminFellowships(): Promise<{ list: AdminFellowship[]; editable: boolean; needsImport?: boolean; error?: string }> {
  const client = sanityWriteClient();
  if (client) {
    try {
      const list = await client.fetch<AdminFellowship[]>(ALL_FELLOWSHIPS_QUERY);
      // Sanity is empty, so the site still shows the local sheet: show that, and offer to copy it in.
      if (!list.length) return { list: (await getFellowships()).map(fromSite), editable: false, needsImport: true };
      return { list, editable: true };
    } catch (err) {
      console.error('[admin] fellowships query failed', err);
      return { list: (await getFellowships()).map(fromSite), editable: false, error: err instanceof Error ? err.message : 'unknown error' };
    }
  }
  return { list: (await getFellowships()).map(fromSite), editable: false };
}

export async function adminFellowship(slug: string): Promise<{ f: AdminFellowship | null; editable: boolean }> {
  const client = sanityWriteClient();
  if (client) {
    try {
      const f = await client.fetch<AdminFellowship | null>(ONE_FELLOWSHIP_QUERY, { slug });
      if (f) return { f, editable: true };
    } catch (err) {
      console.error('[admin] fellowship query failed', err);
    }
  }
  const site = (await getFellowships()).find((f) => f.slug === slug);
  return { f: site ? fromSite(site) : null, editable: false };
}
