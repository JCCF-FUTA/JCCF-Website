import 'server-only';
import { createClient } from '@supabase/supabase-js';
import type { OpportunityType } from './filter';

/**
 * What /scholarships shows, read with the website's PUBLIC key from the public views (migration 0014):
 * approved opportunities that haven't closed, the watchlist's display fields, and the starter list link.
 * RLS and column grants mean nothing else can come back: no suggestions, excerpts or sources.
 */
export type PublicOpportunity = {
  id: string; type: OpportunityType; title: string; sponsor: string | null; levels: string[]; fields: 'stem' | 'all' | null; min_cgpa: string | null;
  amount: string | null; opens_on: string | null; deadline: string | null; rolling: boolean; official_url: string; summary: string;
  eligibility_notes: string | null; approved_at: string | null; updated_at: string;
  /** After migration 0015: when the watcher last looked at the sponsor's page, and the course as they put it. */
  last_checked_at?: string | null; field_of_study?: string | null;
};
export type PublicWatch = { id: string; name: string; fields: string | null; levels: string[]; min_cgpa: string | null; usual_opening: string | null; opening_months: number[]; amount: string | null; other_requirements: string | null; official_url: string | null; updated_at: string };
export type PublicScholarships = { opportunities: PublicOpportunity[]; watchlist: PublicWatch[]; starterPdf: string | null; lastModified: string | null; ready: boolean };

export async function getPublicScholarships(): Promise<PublicScholarships> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const empty: PublicScholarships = { opportunities: [], watchlist: [], starterPdf: null, lastModified: null, ready: false };
  if (!url || !key) return empty;
  try {
    const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const [o, w, s] = await Promise.all([
      sb.from('public_opportunities').select('*').order('deadline', { ascending: true, nullsFirst: false }).limit(300),
      sb.from('public_scholarship_watchlist').select('*').order('name'),
      sb.from('scholarship_settings').select('starter_pdf_url').eq('id', true).maybeSingle(),
    ]);
    if (o.error) return empty;
    const opportunities = (o.data ?? []) as PublicOpportunity[];
    const watchlist = (w.data ?? []) as PublicWatch[];
    const stamps = [...opportunities.map((x) => x.updated_at), ...watchlist.map((x) => x.updated_at)].filter(Boolean).sort();
    return { opportunities, watchlist, starterPdf: (s.data as { starter_pdf_url?: string | null } | null)?.starter_pdf_url ?? null, lastModified: stamps.at(-1) ?? null, ready: true };
  } catch {
    return empty;
  }
}
