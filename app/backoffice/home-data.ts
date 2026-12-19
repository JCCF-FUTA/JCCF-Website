import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { joinDatesChanged } from '@/lib/admin-content/join-dates';
import { lagosDayOf } from '@/lib/automations/dates';
import { getFellowships, getUpcomingProgrammes } from '@/lib/data';
import { loadHandover } from '@/lib/handover/data';
import { showOnHome, STEPS } from '@/lib/handover/steps';
import { buildNeeds, type Need, type NeedsInput } from '@/lib/home/needs';
import { getProgrammeTypes } from '@/lib/programmes/types-data';
import { sanityWriteClient } from '@/lib/sanity/write';
import type { Programme } from '@/lib/types';
import { unreadCount } from './messages/data';
import { dayOf, listProgrammes, sermonsToAdd } from './programmes/data';

export type Tile = { label: string; value: number | null; line: string; href: string };
export type HomeData = {
  tiles: Tile[];
  needs: Need[];
  next: (Programme & { adminId: string | null }) | null;
  handover: { show: boolean; done: number; total: number };
  live: { isLive: boolean; liveTitle?: string; liveVideoId?: string };
  canSaveLive: boolean;
};

const DAY = 86_400_000;
const count = (r: { count: number | null; error: unknown } | null | undefined) => (r && !r.error ? r.count ?? 0 : null);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Rows for the "Needs you" list. A source that fails (a table not created yet) is just left out. */
async function rows<T>(q: PromiseLike<{ data: unknown; error: unknown }> | null): Promise<T[]> {
  if (!q) return [];
  const { data, error } = await q;
  return error ? [] : ((data ?? []) as T[]);
}

/** Everything Home shows, read as the signed-in executive (RLS applies). */
export async function loadHome(sb: SupabaseClient | null, now = new Date()): Promise<HomeData> {
  const today = lagosDayOf(now);
  const in7 = lagosDayOf(new Date(now.getTime() + 7 * DAY));
  const thirtyDays = new Date(now.getTime() - 30 * DAY).toISOString();
  const weekAgo = new Date(now.getTime() - 7 * DAY).toISOString();
  const client = sanityWriteClient();

  const [
    unread, prayerCount, testimonyCount, subs, newSubs,
    prayers, messagesNew, testimonies, opps, drafts,
    programmes, types, fellowships, upcoming, handover, joinChanged, live,
  ] = await Promise.all([
    sb ? unreadCount(sb) : null,
    sb ? sb.from('prayer_requests').select('id', { count: 'exact', head: true }).eq('prayed_for', false) : null,
    sb ? sb.from('testimonies').select('id', { count: 'exact', head: true }).eq('status', 'pending').is('deleted_at', null) : null,
    sb ? sb.from('newsletter_subscribers').select('id', { count: 'exact', head: true }).eq('status', 'active').eq('on_newsletter', true) : null,
    sb ? sb.from('newsletter_subscribers').select('id', { count: 'exact', head: true }).eq('status', 'active').eq('on_newsletter', true).gte('created_at', thirtyDays) : null,
    rows<NeedsInput['prayers'][number]>(sb ? sb.from('prayer_requests').select('id, created_at').eq('prayed_for', false).order('created_at').limit(30) : null),
    rows<NeedsInput['messages'][number]>(sb ? sb.from('contact_messages').select('id, created_at, category, subject, name').is('read_at', null).is('archived_at', null).order('created_at').limit(30) : null),
    rows<NeedsInput['testimonies'][number] & { is_anonymous: boolean }>(sb ? sb.from('testimonies').select('id, created_at, name, is_anonymous').eq('status', 'pending').is('deleted_at', null).order('created_at').limit(30) : null),
    rows<{ id: string; title: string; status: string; deadline: string | null; rolling: boolean; approved_at: string | null; found_at: string | null; deleted_at?: string | null }>(
      sb ? sb.from('opportunities').select('id, title, status, deadline, rolling, approved_at, found_at').in('status', ['suggested', 'approved']).limit(2000) : null),
    rows<NeedsInput['staleDrafts'][number]>(sb ? sb.from('campaigns').select('id, subject, updated_at').in('status', ['draft', 'test_sent']).neq('template', 'automatic').is('deleted_at', null).lt('updated_at', weekAgo).order('updated_at').limit(20) : null),
    listProgrammes().catch(() => null),
    getProgrammeTypes(),
    getFellowships().catch(() => []),
    getUpcomingProgrammes(now.getTime()).catch(() => []),
    sb ? loadHandover(sb).catch(() => null) : null,
    joinDatesChanged(sb).catch(() => undefined),
    client ? client.fetch<{ isLive?: boolean; liveTitle?: string; liveVideoId?: string } | null>(`*[_id == "siteSettings"][0]{ isLive, liveTitle, liveVideoId }`).catch(() => null) : null,
  ]);

  // Deleted opportunities (migration 0019) are left out where the column exists.
  const deletedIds = sb ? new Set((await rows<{ id: string }>(sb.from('opportunities').select('id').not('deleted_at', 'is', null).limit(2000))).map((o) => o.id)) : new Set<string>();
  const liveOpps = opps.filter((o) => !deletedIds.has(o.id));
  const suggestions = liveOpps.filter((o) => o.status === 'suggested');
  const approved = liveOpps.filter((o) => o.status === 'approved' && (o.rolling || !o.deadline || o.deadline.slice(0, 10) >= today));
  const nextDeadline = approved.filter((o) => !o.rolling && o.deadline).map((o) => o.deadline!.slice(0, 10)).sort()[0];
  const closing = approved.filter((o) => !o.rolling && o.deadline && o.deadline.slice(0, 10) <= in7).map((o) => ({ id: o.id, title: o.title, deadline: o.deadline!, approved_at: o.approved_at }));

  const toAdd = programmes ? sermonsToAdd(programmes, types, dayOf(now.toISOString())) : [];
  const real = fellowships.filter((f) => !f.placeholder);
  const gaps: NeedsInput['fellowshipGaps'] = [
    { kind: 'times', count: real.filter((f) => !f.meetings.length).length },
    { kind: 'contact', count: real.filter((f) => !f.phone && !f.email && !f.whatsapp).length },
    { kind: 'logo', count: real.filter((f) => !f.logo?.url).length },
    { kind: 'photos', count: real.filter((f) => !f.photos?.length).length },
  ];

  const done = handover?.ready ? handover.done.size : 0;
  const ho = { show: !!handover?.ready && showOnHome({ today, done, newSessionStartedAt: handover.newSessionStartedAt, now }), done, total: STEPS.length };

  const needs = buildNeeds({
    now, today, prayers, messages: messagesNew,
    testimonies: testimonies.map((t) => ({ id: t.id, created_at: t.created_at, name: t.is_anonymous ? null : t.name })),
    suggestions: { count: suggestions.length, oldest: suggestions.map((o) => o.found_at).filter((x): x is string => !!x).sort()[0] ?? null },
    closing, sermons: toAdd.map((t) => ({ programmeId: t.programmeId, programme: t.programme, date: t.date })),
    fellowshipGaps: gaps, staleDrafts: drafts, handover: ho, joinDatesChanged: joinChanged,
  });

  const m = unread ?? null;
  const p = count(prayerCount);
  const t = count(testimonyCount);
  const tiles: Tile[] = [
    {
      label: 'Inbox', value: m == null && p == null ? null : (m ?? 0) + (p ?? 0), href: '/backoffice/messages',
      line: [m ? plural(m, 'unread message') : '', p ? plural(p, 'prayer request') : ''].filter(Boolean).join(' · ') || 'All read',
    },
    {
      label: 'To approve', value: t == null ? null : t + suggestions.length, href: t ? '/backoffice/testimonies' : '/backoffice/scholarships?tab=review',
      line: [t ? plural(t, 'testimony', 'testimonies') : '', suggestions.length ? plural(suggestions.length, 'opportunity suggestion') : ''].filter(Boolean).join(' · ') || 'Nothing waiting',
    },
    { label: 'Subscribers', value: count(subs), href: '/backoffice/subscribers', line: count(newSubs) != null ? `${count(newSubs)} joined in 30 days` : '' },
    {
      label: 'Opportunities live', value: sb ? approved.length : null, href: '/backoffice/scholarships?tab=live',
      line: nextDeadline ? `Next deadline ${new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${nextDeadline}T00:00:00Z`))}` : 'No deadlines coming',
    },
  ];

  const first = upcoming[0] ?? null;
  const adminId = first ? programmes?.find((x) => x.slug === first.slug)?._id ?? null : null;
  return {
    tiles, needs, handover: ho,
    next: first ? { ...first, adminId } : null,
    live: { isLive: Boolean(live?.isLive), liveTitle: live?.liveTitle, liveVideoId: live?.liveVideoId },
    canSaveLive: Boolean(client),
  };
}
