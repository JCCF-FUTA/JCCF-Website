import 'server-only';
import { cache } from 'react';
import { createClient } from '@supabase/supabase-js';
import { getGenerations } from '@/lib/data';
import type { ExecutiveMember } from '@/lib/types';

/**
 * The Leadership page's data: the CURRENT generation only, from public.public_leadership() (migration 0009),
 * read with the website's public key. That function returns names, offices or units, fellowship names and
 * photos of the current session, and nothing else.
 *
 * Until the contact lists have a current session (migration 0009 not run, or `npm run migrate:lists` not
 * applied yet), the current generation from Sanity is shown instead, so the page never goes blank during the
 * move. Past generations are never shown publicly.
 */

export type PublicSession = { generation_number: number; generation_name: string | null; label: string; theme: string | null };
export type PublicAssistant = { full_name: string; unit: string; fellowship: string | null };
export type CurrentLeadership = {
  session: PublicSession | null;
  executives: ExecutiveMember[];
  assistants: PublicAssistant[];
  source: 'lists' | 'sanity' | 'none';
};

type Raw = {
  session: PublicSession;
  executives: { full_name: string; office: string; fellowship: string | null; photo_url: string | null }[];
  assistants: PublicAssistant[];
} | null;

/** A Cloudinary photo at the size the cards use: 4:5 portrait, cropped around the subject. */
export function portraitUrl(url: string, width = 640) {
  return url.replace('/image/upload/', `/image/upload/c_fill,g_auto,w_${width},h_${Math.round(width * 1.25)},f_auto,q_auto/`);
}

async function fromLists(): Promise<Raw | undefined> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return undefined;
  try {
    const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await sb.rpc('public_leadership');
    return error ? undefined : (data as Raw);
  } catch {
    return undefined;
  }
}

export const getCurrentLeadership = cache(async (): Promise<CurrentLeadership> => {
  const raw = await fromLists();
  if (raw?.session) {
    return {
      source: 'lists',
      session: raw.session,
      executives: raw.executives.map((e) => ({
        office: e.office,
        fullName: e.full_name,
        fellowship: e.fellowship ?? undefined,
        photo: e.photo_url ? { url: portraitUrl(e.photo_url), alt: `Portrait of ${e.full_name}` } : undefined,
      })),
      assistants: raw.assistants,
    };
  }
  const { current } = await getGenerations();
  if (!current) return { source: 'none', session: null, executives: [], assistants: [] };
  return {
    source: 'sanity',
    session: { generation_number: current.number, generation_name: current.name ?? null, label: current.session ?? '', theme: current.theme ?? null },
    executives: current.members,
    assistants: [],
  };
});
