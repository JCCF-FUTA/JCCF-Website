import type { SupabaseClient } from '@supabase/supabase-js';
import { addDays, type Day } from '@/lib/automations/dates';
import type { OpportunityType } from './filter';
import { withoutDeleted } from '@/lib/soft-delete';

/**
 * The Monday scholarships email's content (lib/automations/dispatch.ts sends it, templates.tsx draws it):
 * - New this week: approved in the last 7 days and still open;
 * - Closing soon: open, with a deadline in the next 14 days (not already under "New this week");
 * - Usually opens this month: watchlist scholarships.
 * Empty when there's nothing new and nothing closing: then no email goes that Monday.
 */
export type DigestItem = { title: string; sponsor: string | null; type: OpportunityType; deadline: string | null; rolling: boolean; amount: string | null; levels: string[]; official_url: string };
export type DigestWatch = { name: string; usual_opening: string | null; official_url: string | null };
export type DigestContent = { fresh: DigestItem[]; closing: DigestItem[]; opening: DigestWatch[] };

export const digestIsEmpty = (c: DigestContent) => !c.fresh.length && !c.closing.length;

const d10 = (v: unknown) => (v ? (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10) : null);

export async function loadDigest(db: SupabaseClient, today: Day): Promise<DigestContent> {
  const { data, error } = await withoutDeleted((alive) => {
    const q = db.from('opportunities').select('title, sponsor, type, deadline, rolling, amount, levels, official_url, approved_at').eq('status', 'approved');
    return (alive ? q.is('deleted_at', null) : q).order('deadline', { ascending: true, nullsFirst: false }).limit(300);
  });
  if (error) throw new Error(`Opportunities couldn’t be read: ${error.message}`);
  const open = ((data ?? []) as (DigestItem & { approved_at: string | Date | null; deadline: string | Date | null })[])
    .map((o) => ({ ...o, deadline: d10(o.deadline) }))
    .filter((o) => !o.deadline || o.deadline >= today);
  const weekAgo = addDays(today, -7);
  const isFresh = (o: (typeof open)[number]) => !!o.approved_at && d10(o.approved_at)! >= weekAgo;
  const strip = ({ approved_at: _a, ...o }: (typeof open)[number]): DigestItem => o;
  const fresh = open.filter(isFresh).map(strip);
  const closing = open.filter((o) => !isFresh(o) && o.deadline && o.deadline <= addDays(today, 14)).map(strip);
  const month = Number(today.slice(5, 7));
  const { data: w } = await withoutDeleted((alive) => { const q = db.from('scholarship_watchlist').select('name, usual_opening, opening_months, official_url'); return (alive ? q.is('deleted_at', null) : q).order('name'); });
  const opening = ((w ?? []) as (DigestWatch & { opening_months: number[] | null })[]).filter((x) => (x.opening_months ?? []).includes(month)).map(({ name, usual_opening, official_url }) => ({ name, usual_opening, official_url }));
  return { fresh, closing, opening };
}

/** "3 new scholarships and internships" / "2 closing soon". */
export function digestSubject(c: DigestContent): string {
  if (c.fresh.length) return `${c.fresh.length} new ${c.fresh.length === 1 ? 'opportunity' : 'opportunities'} for FUTA students this week`;
  return `${c.closing.length} ${c.closing.length === 1 ? 'opportunity closes' : 'opportunities close'} in the next two weeks`;
}
