import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { joinDatesChanged } from '@/lib/admin-content/join-dates';
import { lagosDayOf } from '@/lib/automations/dates';
import { getFellowships, getUpcomingProgrammes } from '@/lib/data';
import { loadHandover } from '@/lib/handover/data';
import { showOnHome, STEPS } from '@/lib/handover/steps';
import { buildNeeds, type Need, type NeedsInput } from '@/lib/home/needs';
import { nextBirthday, type BirthdayPerson } from '@/lib/home/areas';
import { lagosDate, type CalendarDate } from '@/lib/contacts/birthday';
import { listSummaries, loadContext } from '@/lib/lists/data';
import { sendingAllowance } from '@/lib/newsletter/allowance';
import { getProgrammeTypes } from '@/lib/programmes/types-data';
import { sanityWriteClient } from '@/lib/sanity/write';
import type { Programme } from '@/lib/types';
import { unreadCount } from './messages/data';
import { dayOf, listProgrammes, sermonFor, sermonsToAdd, typeOf } from './programmes/data';
import { STATS_COLUMNS, type Stats } from './newsletters/status';

export type Tile = { label: string; value: number | null; line: string; href: string };
/** The area cards and the opportunities strip (Home only; the bell skips them). */
export type Areas = {
  latest: { id: string; type: 'programme' | 'sermon'; title: string; when: string | null }[];
  lastSent: { id: string; subject: string; sent: number; views: number; at: string } | null;
  drafts: number | null;
  left: number | null;
  subsThisMonth: number | null;
  seats: { label: string; filled: number; total: number }[];
  birthday: { name: string; date: CalendarDate; inDays: number; others: number } | null;
  deadlines: { id: string; title: string; deadline: string }[];
  suggestions: number;
};

export type HomeData = {
  tiles: Tile[];
  needs: Need[];
  next: (Programme & { adminId: string | null; sermonSlots: { filled: number; total: number } | null }) | null;
  areas: Areas | null;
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
export async function loadHome(sb: SupabaseClient | null, now = new Date(), opts: { areas?: boolean } = {}): Promise<HomeData> {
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
  const adminP = first ? programmes?.find((x) => x.slug === first.slug) ?? null : null;
  const adminType = adminP ? typeOf(adminP, types) : null;
  const slots = adminP && adminType?.hasSermons && adminP.slots.length
    ? { filled: adminP.slots.filter((sl) => sermonFor(adminP, sl)).length, total: adminP.slots.length }
    : null;
  const areas = opts.areas ? await loadAreas(sb, now, client, {
    suggestions: suggestions.length,
    deadlines: approved.filter((o) => !o.rolling && o.deadline).sort((a, b) => a.deadline!.localeCompare(b.deadline!)).slice(0, 3).map((o) => ({ id: o.id, title: o.title, deadline: o.deadline! })),
  }) : null;
  return {
    tiles, needs, handover: ho, areas,
    next: first ? { ...first, adminId: adminP?._id ?? null, sermonSlots: slots } : null,
    live: { isLive: Boolean(live?.isLive), liveTitle: live?.liveTitle, liveVideoId: live?.liveVideoId },
    canSaveLive: Boolean(client),
  };
}

/** A query that may fail (a table or column not there yet) gives null instead. */
const settle = async <T>(p: PromiseLike<T> | null | undefined): Promise<T | null> => {
  if (!p) return null;
  try { return await p; } catch { return null; }
};

type CampaignRow = { id: string; subject: string | null; sent_started_at: string };

/** The area cards: latest content, messages, people. Each part that fails is just left empty. */
async function loadAreas(
  sb: SupabaseClient | null, now: Date, client: ReturnType<typeof sanityWriteClient>,
  opps: Pick<Areas, 'suggestions' | 'deadlines'>,
): Promise<Areas> {
  const today = lagosDate(now);
  const monthStart = new Date(Date.UTC(today.year, today.month - 1, 1, -1)).toISOString(); // 00:00 Lagos (UTC+1)
  const camp = (withDeleted: boolean) => {
    let q = sb!.from('campaigns').select('id, subject, sent_started_at').neq('template', 'automatic').not('sent_started_at', 'is', null);
    if (withDeleted) q = q.is('deleted_at', null);
    return q.order('sent_started_at', { ascending: false }).limit(1);
  };
  const draftCount = (withDeleted: boolean) => {
    let q = sb!.from('campaigns').select('id', { count: 'exact', head: true }).in('status', ['draft', 'test_sent']).neq('template', 'automatic');
    if (withDeleted) q = q.is('deleted_at', null);
    return q;
  };

  const [latest, lastRes, draftRes, allowance, subs, people, seats] = await Promise.all([
    settle(client?.fetch<{ _id: string; _type: 'programme' | 'sermon'; title: string; _updatedAt: string }[]>(
      `*[_type in ["programme", "sermon"] && !(_id in path("drafts.**"))] | order(_updatedAt desc)[0...3]{ _id, _type, title, _updatedAt }`)),
    sb ? settle(camp(true)).then(async (r) => (r && !r.error ? r : settle(camp(false)))) : null,
    sb ? settle(draftCount(true)).then(async (r) => (r && !r.error ? r : settle(draftCount(false)))) : null,
    sb ? settle(sendingAllowance(sb)) : null,
    sb ? settle(sb.from('newsletter_subscribers').select('id', { count: 'exact', head: true }).eq('status', 'active').eq('on_newsletter', true).gte('created_at', monthStart)) : null,
    sb ? settle(sb.from('contacts').select('full_name, birthday_day, birthday_month').not('birthday_day', 'is', null).is('deleted_at', null).limit(5000)) : null,
    sb ? settle(loadContext(sb).then((ctx) => listSummaries(sb, ctx))) : null,
  ]);

  const last = ((lastRes?.data ?? []) as CampaignRow[])[0] ?? null;
  const stats = last && sb ? await settle(sb.from('campaign_stats').select(STATS_COLUMNS).eq('campaign_id', last.id).maybeSingle()) : null;
  const st = (stats?.data ?? null) as Stats | null;
  const SEAT_LISTS: Record<string, string> = { 'committee-of-presidents': 'CoP', 'committee-of-general-secretaries': 'CoGS' };

  return {
    latest: (latest ?? []).map((x) => ({ id: x._id, type: x._type, title: x.title, when: x._updatedAt ?? null })),
    lastSent: last ? { id: last.id, subject: last.subject?.trim() || 'Untitled message', sent: st?.sent ?? 0, views: st?.views ?? 0, at: last.sent_started_at } : null,
    drafts: draftRes && !draftRes.error ? draftRes.count ?? 0 : null,
    left: allowance?.left ?? null,
    subsThisMonth: subs && !subs.error ? subs.count ?? 0 : null,
    seats: (seats ?? []).filter((x) => SEAT_LISTS[x.list.slug] && x.seats != null).map((x) => ({ label: SEAT_LISTS[x.list.slug], filled: x.seats! - (x.empty ?? 0), total: x.seats! })),
    birthday: people && !people.error ? nextBirthday((people.data ?? []) as BirthdayPerson[], today) : null,
    ...opps,
  };
}
