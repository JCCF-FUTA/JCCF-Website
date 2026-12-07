import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Looking rows up by email address without putting addresses in a URL. supabase-js puts .eq()/.in()
 * filters in the request's query string, which Supabase keeps in its API logs; rpc() sends its arguments
 * in the POST body. The functions are in supabase/migrations/0007_email_lookups.sql. Use these (or
 * db.rpc() directly) for anything that filters by email address: never an eq, in or ilike filter on an
 * email column.
 */

// PostgREST returns at most 1000 rows per request (Supabase's default "max rows"), and each address
// matches at most one subscriber, so 1000 addresses per call never loses rows.
const CHUNK = 1000;

/** newsletter_subscribers rows for these addresses (any case), with the given columns. */
export async function subscribersByEmail<T = { id: number; email: string; status: string }>(db: SupabaseClient, emails: string[], columns = 'id, email, status'): Promise<T[]> {
  const unique = [...new Set(emails.map((e) => e.toLowerCase()))];
  const out: T[] = [];
  for (let i = 0; i < unique.length; i += CHUNK) {
    const { data, error } = await db.rpc('newsletter_subscribers_by_email', { p_emails: unique.slice(i, i + CHUNK) }).select(columns);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as T[]));
  }
  return out;
}

/** One row of a person's email history, shaped as the pages show it. */
export type HistoryRow = {
  id: number; status: string; queued_at: string; sent_at: string | null; delivered_at: string | null;
  first_opened_at: string | null; open_count: number; first_clicked_at: string | null; click_count: number; error: string | null;
  campaigns: { id: string; subject: string; template: string };
};

/** Every newsletter or letter sent to an address, newest first (at most `limit`). Empty if it can't be read. */
export async function emailHistory(db: SupabaseClient, email: string, limit = 200): Promise<HistoryRow[]> {
  const { data, error } = await db.rpc('newsletter_history', { p_email: email }).order('queued_at', { ascending: false }).limit(limit);
  if (error || !data) return [];
  return (data as (Omit<HistoryRow, 'campaigns'> & { campaign_id: string; subject: string; template: string })[])
    .map(({ campaign_id, subject, template, ...r }) => ({ ...r, campaigns: { id: campaign_id, subject, template } }));
}
