import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { audit, describe } from './audit';
import { listCounts, MEMBER_FIELDS, pages, peopleById, toMember, type ListContext, type Member, type RawMember } from './data';
import { entryParts, removeEntries } from './delete';
import { missingParts } from './rules';

/**
 * “Needs your attention”: what stops the seat rules being switched on, and what couldn't be matched.
 *  - Seats with more than one person (from public.seat_rule_problems(), migration 0009).
 *  - Entries on the seat lists whose session, fellowship, office or unit isn't linked yet.
 * When both are empty, every seat rule can be enforced: migration 0010_seat_rules.sql can run.
 */

const SEAT_LISTS = ['committee-of-presidents', 'committee-of-general-secretaries', 'household-executives', 'jccf-unit-assistants', 'school-officials'];
const RULE_NAMES: Record<string, string> = {
  cop: 'Committee of Presidents', cogs: 'Committee of General Secretaries', hx: 'Household Executives', ua: 'JCCF Unit Assistants', so: 'School Officials',
};

export type SeatProblem = { slug: string; list: string; seat: string; label: string; members: Member[] };
export type Unlinked = { slug: string; list: string; member: Member; missing: ('session' | 'fellowship' | 'office' | 'unit')[]; typed: { session: string | null; fellowship: string | null; position: string | null } };
export type Attention = { seats: SeatProblem[]; unlinked: Unlinked[]; rulesOff: string[]; total: number };

export async function needsAttention(sb: SupabaseClient, ctx: ListContext): Promise<Attention> {
  const [problems, status] = await Promise.all([sb.rpc('seat_rule_problems'), sb.rpc('seat_rules_status')]);
  if (problems.error) throw new Error(problems.error.message);
  const clashes = (problems.data ?? []) as { list_slug: string; seat: string; member_ids: string[] }[];

  const lists = ctx.lists.filter((l) => SEAT_LISTS.includes(l.slug));
  const raw = await pages<RawMember>((f, t) => sb.from('contact_list_members').select(MEMBER_FIELDS).in('list_id', lists.map((l) => l.id)).is('deleted_at', null).order('created_at').order('id').range(f, t));
  const people = await peopleById(sb, raw.map((m) => m.contact_id));
  const counts = await listCounts(sb);
  const slugOf = (m: RawMember) => ctx.lists.find((l) => l.id === m.list_id)?.slug ?? '';
  const nameOf = (slug: string) => ctx.lists.find((l) => l.slug === slug)?.name ?? slug;
  const live = raw.filter((m) => people.get(m.contact_id) && !people.get(m.contact_id)!.deleted_at);
  const member = (m: RawMember) => toMember(ctx, m, people.get(m.contact_id)!, counts);

  const seats: SeatProblem[] = clashes.map((c) => {
    const ms = live.filter((m) => c.member_ids.includes(m.id));
    return { slug: c.list_slug, list: nameOf(c.list_slug), seat: c.seat, label: ms[0] ? entryParts(ctx, ms[0]).join(', ') : c.seat, members: ms.map(member) };
  }).filter((s) => s.members.length > 1);

  const unlinked: Unlinked[] = live.flatMap((m) => {
    const slug = slugOf(m);
    const missing = missingParts(slug, m);
    if (!missing.length) return [];
    const p = people.get(m.contact_id)!;
    return [{ slug, list: nameOf(slug), member: member(m), missing, typed: { session: m.session, fellowship: m.fellowship_name ?? p.fellowship, position: m.position } }];
  });

  const rulesOff = ((status.data ?? []) as { code: string; enforced: boolean }[]).filter((r) => !r.enforced).map((r) => RULE_NAMES[r.code] ?? r.code);
  return { seats, unlinked, rulesOff, total: seats.length + unlinked.length };
}

/** Just the count, for the banner on the lists home. */
export async function attentionCount(sb: SupabaseClient, ctx: ListContext) {
  return (await needsAttention(sb, ctx)).total;
}

/**
 * Settle a seat with more than one person: `keep` keeps it; the others come off this seat only (they stay in
 * contacts and on their other lists), recorded in the change history.
 */
export async function keepInSeat(sb: SupabaseClient, ctx: ListContext, actor: string, keep: string) {
  const { data, error } = await sb.from('contact_list_members').select(MEMBER_FIELDS).eq('id', keep).is('deleted_at', null).maybeSingle();
  if (error || !data) return { ok: false as const, error: 'That entry doesn’t exist any more.' };
  const kept = data as RawMember;
  if (!kept.seat) return { ok: false as const, error: 'That entry doesn’t hold a seat.' };
  const { data: others } = await sb.from('contact_list_members').select('id').eq('list_id', kept.list_id).eq('seat', kept.seat).is('deleted_at', null);
  const ids = (others ?? []).map((o) => o.id as string).filter((id) => id !== keep);
  const removed = await removeEntries(sb, ctx, actor, ids);
  const who = (await peopleById(sb, [kept.contact_id])).get(kept.contact_id)?.full_name ?? 'Someone';
  const label = entryParts(ctx, kept).join(', ');
  const slug = ctx.lists.find((l) => l.id === kept.list_id)?.slug ?? null;
  await audit(sb, actor, [{ action: 'changed', list_slug: slug, contact_id: kept.contact_id, member_id: keep, summary: `Settled ${label}: kept ${describe(who, [])}, took ${removed.names.join(', ') || 'nobody'} off this seat` }]);
  return { ok: true as const, message: `${who} keeps ${label}. ${removed.names.join(', ')} ${removed.names.length === 1 ? 'comes' : 'come'} off this seat only and stay${removed.names.length === 1 ? 's' : ''} in your contacts.` };
}

/** Try matching typed sessions, fellowships, offices and units again (after adding a session or an alias). */
export async function matchAgain(sb: SupabaseClient) {
  const a = await sb.rpc('link_member_sessions');
  const b = await sb.rpc('link_member_names');
  if (a.error || b.error) throw new Error((a.error ?? b.error)!.message);
  return Number(a.data ?? 0) + Number(b.data ?? 0);
}

