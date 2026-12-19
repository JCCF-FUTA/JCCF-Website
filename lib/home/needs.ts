/**
 * Home → "Needs you" (Group 9 B2): everything waiting on an executive, oldest first, one action each.
 * Pure: the page loads the rows (app/backoffice/home-data.ts) and this decides what to show.
 *
 * Privacy: a prayer request shows as "Prayer request from a student" and a counselling message as
 * "Counselling message", never with what was written.
 */
export type NeedKind = 'prayer' | 'message' | 'counselling' | 'testimony' | 'suggestions' | 'closing' | 'sermons' | 'fellowships' | 'draft' | 'handover' | 'join-dates';
export type Need = {
  key: string;
  kind: NeedKind;
  chip: string;
  title: string;
  /** When it started waiting (ISO). Null: no date (fellowship gaps); these sort last. */
  since: string | null;
  /** Shown instead of how long it has waited, e.g. "Closes in 3 days". */
  note?: string;
  action: { label: string; href: string };
};

export type NeedsInput = {
  now: Date;
  /** Lagos calendar day, YYYY-MM-DD. */
  today: string;
  prayers: { id: number | string; created_at: string }[];
  messages: { id: number | string; created_at: string; category: string; subject: string | null; name: string | null }[];
  testimonies: { id: string; created_at: string; name: string | null }[];
  suggestions: { count: number; oldest: string | null };
  closing: { id: string; title: string; deadline: string; approved_at: string | null }[];
  sermons: { programmeId: string; programme: string; date: string }[];
  fellowshipGaps: { kind: 'times' | 'contact' | 'logo' | 'photos'; count: number }[];
  staleDrafts: { id: string; subject: string | null; updated_at: string }[];
  handover: { show: boolean; done: number; total: number };
  joinDatesChanged: string | null | undefined;
};

const DAY = 86_400_000;
/** "Check this semester's dates" once the Join guide's dates are over 5 months old. */
export const JOIN_DATES_STALE_DAYS = 152;

/** "just now", "5 hours", "3 days". */
export function waited(since: string, now: Date): string {
  const ms = now.getTime() - Date.parse(since);
  if (ms < 3_600_000) return 'Just now';
  if (ms < DAY) { const h = Math.floor(ms / 3_600_000); return `${h} hour${h === 1 ? '' : 's'}`; }
  const d = Math.floor(ms / DAY);
  return `${d} day${d === 1 ? '' : 's'}`;
}

const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const GAP_TITLE: Record<NeedsInput['fellowshipGaps'][number]['kind'], (n: number) => string> = {
  times: (n) => `${plural(n, 'fellowship')} ${n === 1 ? 'has' : 'have'} no meeting times`,
  contact: (n) => `${plural(n, 'fellowship')} ${n === 1 ? 'has' : 'have'} no contact details`,
  logo: (n) => `${plural(n, 'fellowship')} ${n === 1 ? 'has' : 'have'} no logo`,
  photos: (n) => `${plural(n, 'fellowship')} ${n === 1 ? 'has' : 'have'} no photos`,
};

/** Is it handover season (1 June to 31 July, Lagos)? */
export const inHandoverSeason = (today: string) => today.slice(5) >= '06-01' && today.slice(5) <= '07-31';

export function buildNeeds(i: NeedsInput): Need[] {
  const out: Need[] = [];
  for (const p of i.prayers) out.push({ key: `prayer-${p.id}`, kind: 'prayer', chip: 'Prayer', title: 'Prayer request from a student', since: p.created_at, action: { label: 'Pray', href: '/backoffice/prayer' } });
  for (const m of i.messages) {
    const counselling = m.category === 'counselling';
    out.push({
      key: `message-${m.id}`, kind: counselling ? 'counselling' : 'message', chip: counselling ? 'Counselling' : 'Message',
      title: counselling ? 'Counselling message' : `${m.subject?.trim() || 'Message'}${m.name ? ` · from ${m.name}` : ''}`,
      since: m.created_at, action: { label: 'Read', href: `/backoffice/messages/${m.id}` },
    });
  }
  for (const t of i.testimonies) out.push({ key: `testimony-${t.id}`, kind: 'testimony', chip: 'Testimony', title: `Testimony from ${t.name?.trim() || 'a student'}`, since: t.created_at, action: { label: 'Review', href: '/backoffice/testimonies' } });
  if (i.suggestions.count) {
    out.push({ key: 'suggestions', kind: 'suggestions', chip: 'Opportunities', title: `${plural(i.suggestions.count, 'opportunity suggestion')} to review`, since: i.suggestions.oldest, action: { label: 'Review', href: '/backoffice/scholarships?tab=review' } });
  }
  for (const o of i.closing) {
    const left = daysBetween(i.today, o.deadline.slice(0, 10));
    out.push({
      key: `closing-${o.id}`, kind: 'closing', chip: 'Closing soon', title: o.title, since: o.approved_at,
      note: left <= 0 ? 'Closes today' : left === 1 ? 'Closes tomorrow' : `Closes in ${left} days`,
      action: { label: 'Check it', href: '/backoffice/scholarships?tab=live' },
    });
  }
  // Sermons to add: one row per programme.
  const byProgramme = new Map<string, { programme: string; n: number; oldest: string }>();
  for (const s of i.sermons) {
    const g = byProgramme.get(s.programmeId);
    if (g) { g.n++; if (s.date < g.oldest) g.oldest = s.date; } else byProgramme.set(s.programmeId, { programme: s.programme, n: 1, oldest: s.date });
  }
  for (const [id, g] of byProgramme) {
    out.push({ key: `sermons-${id}`, kind: 'sermons', chip: 'Sermons', title: `${g.programme}: ${plural(g.n, 'sermon')} to add`, since: `${g.oldest}T12:00:00+01:00`, action: { label: 'Add', href: `/backoffice/programmes/${id}` } });
  }
  for (const d of i.staleDrafts) out.push({ key: `draft-${d.id}`, kind: 'draft', chip: 'Draft', title: d.subject?.trim() || 'Untitled message', since: d.updated_at, action: { label: 'Open', href: `/backoffice/newsletters/${d.id}` } });
  if (i.handover.show && i.handover.done < i.handover.total) {
    out.push({ key: 'handover', kind: 'handover', chip: 'Handover', title: 'Hand over to the next generation', since: null, note: `${i.handover.done} of ${i.handover.total} steps done`, action: { label: 'Open checklist', href: '/backoffice/settings/new-generation' } });
  }
  if (i.joinDatesChanged !== undefined && (!i.joinDatesChanged || i.now.getTime() - Date.parse(i.joinDatesChanged) > JOIN_DATES_STALE_DAYS * DAY)) {
    out.push({ key: 'join-dates', kind: 'join-dates', chip: 'Join guide', title: 'Check this semester’s dates', since: i.joinDatesChanged ?? null, action: { label: 'Check', href: '/backoffice/settings/join' } });
  }
  for (const g of i.fellowshipGaps) {
    if (g.count > 0) out.push({ key: `fellowships-${g.kind}`, kind: 'fellowships', chip: 'Fellowships', title: GAP_TITLE[g.kind](g.count), since: null, action: { label: 'Fix', href: '/backoffice/fellowships' } });
  }
  // Oldest first; undated rows keep their order at the end.
  return out.map((n, idx) => ({ n, idx })).sort((a, b) => {
    if (a.n.since && b.n.since) return Date.parse(a.n.since) - Date.parse(b.n.since) || a.idx - b.idx;
    if (a.n.since) return -1;
    if (b.n.since) return 1;
    return a.idx - b.idx;
  }).map((x) => x.n);
}
