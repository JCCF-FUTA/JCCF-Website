import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { destroyImage } from '@/lib/cloudinary';
import { audit, describe, people, type AuditEntry } from './audit';
import { MEMBER_FIELDS, pages, peopleById, type ListContext, type RawMember } from './data';
import { holderOf, vacate, type Holder } from './members';
import { seatKey } from './rules';

/**
 * Removing and deleting, safely.
 *
 *  - Remove from this list: only that entry; the person stays in contacts and on other lists. Undo for 10 s.
 *  - Delete person completely: the person and every entry they have move to Recently deleted (same moment,
 *    so a restore puts back exactly those entries). Kept 30 days.
 *  - Restore: back to the same lists and seats. A seat filled since is never overwritten: it comes back as a
 *    question (keep the new holder, or replace them), and nothing is restored for that person until answered.
 *  - Purge (daily, after 30 days, or “Delete permanently now”): photos deleted from Cloudinary, the person and
 *    their entries deleted, and their name, email and phone in the change history replaced by “Deleted person”.
 *    Needs the server client: signed-in executives can't delete rows or change the history.
 */

export const KEEP_DAYS = 30;
export const DELETED_PERSON = 'Deleted person';
const DAY = 86_400_000;

const chunks = <T>(xs: T[], n = 100) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
/** Timestamps compared as moments (Supabase sends text; the test database sends dates). */
const ms = (v: string | Date) => new Date(v).getTime();
const same = (a: string | null, b: string | null) => !!a && !!b && ms(a) === ms(b);

async function entries(sb: SupabaseClient, column: 'id' | 'contact_id', ids: string[]): Promise<RawMember[]> {
  const out: RawMember[] = [];
  for (const c of chunks([...new Set(ids)])) {
    const { data, error } = await sb.from('contact_list_members').select(MEMBER_FIELDS).in(column, c);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as RawMember[]));
  }
  return out;
}

/** “President, RCF, 2026/2027”: what an entry is, for questions and the history. */
export function entryParts(ctx: ListContext, m: RawMember): string[] {
  const list = ctx.lists.find((l) => l.id === m.list_id);
  const office = ctx.offices.find((o) => o.id === m.office_id)?.name;
  const unit = ctx.units.find((u) => u.id === m.unit_id)?.name;
  const session = ctx.sessions.find((s) => s.id === m.session_id)?.label ?? m.session;
  const fellowship = list?.slug.startsWith('committee')
    ? ctx.fellowships.find((f) => f.id === m.fellowship_id)?.short || m.fellowship_name
    : null;
  return [office ?? (unit ? `${unit} unit` : m.position), fellowship, session].filter(Boolean) as string[];
}

const listName = (ctx: ListContext, id: string) => ctx.lists.find((l) => l.id === id)?.name ?? 'a list';
const listSlug = (ctx: ListContext, id: string) => ctx.lists.find((l) => l.id === id)?.slug ?? '';

/** Is this entry on the public Leadership page now (a current Household Executive or Unit Assistant)? */
export function isPublic(ctx: ListContext, m: Pick<RawMember, 'list_id' | 'session_id' | 'deleted_at'>) {
  const slug = listSlug(ctx, m.list_id);
  const current = ctx.sessions.find((s) => s.is_current);
  return !m.deleted_at && !!current && m.session_id === current.id && (slug === 'household-executives' || slug === 'jccf-unit-assistants');
}

/* ───────────── Remove from this list ───────────── */

export type Removed = { ids: string[]; names: string[]; publicNames: string[] };

export async function removeEntries(sb: SupabaseClient, ctx: ListContext, actor: string, memberIds: string[]): Promise<Removed> {
  const live = (await entries(sb, 'id', memberIds)).filter((m) => !m.deleted_at);
  if (!live.length) return { ids: [], names: [], publicNames: [] };
  const who = await peopleById(sb, live.map((m) => m.contact_id));
  const at = new Date().toISOString();
  const done: string[] = [];
  for (const c of chunks(live.map((m) => m.id))) {
    const { data, error } = await sb.from('contact_list_members').update({ deleted_at: at, deleted_by: actor }).in('id', c).is('deleted_at', null).select('id');
    if (error) throw new Error(error.message);
    done.push(...(data ?? []).map((r) => r.id as string));
  }
  const gone = live.filter((m) => done.includes(m.id));
  const name = (m: RawMember) => who.get(m.contact_id)?.full_name ?? 'Someone';
  await audit(sb, actor, gone.map((m): AuditEntry => ({
    action: 'removed from list', list_slug: listSlug(ctx, m.list_id), contact_id: m.contact_id, member_id: m.id,
    summary: `Removed ${describe(name(m), entryParts(ctx, m))} from ${listName(ctx, m.list_id)}`,
    before: { full_name: name(m), list: listName(ctx, m.list_id), position: m.position, session: m.session, fellowship: m.fellowship_name },
  })));
  return { ids: gone.map((m) => m.id), names: gone.map(name), publicNames: gone.filter((m) => isPublic(ctx, { ...m, deleted_at: null })).map(name) };
}

/* ───────────── Putting entries back (Undo, and Restore) ───────────── */

export type SeatQuestion = { contactId: string; memberId: string; name: string; list: string; seat: string; holder: Holder };
export type Choice = 'keep' | 'replace';

/** Seats these removed entries would take back that someone else holds now. */
async function seatQuestions(sb: SupabaseClient, ctx: ListContext, gone: RawMember[], name: (m: RawMember) => string): Promise<SeatQuestion[]> {
  const out: SeatQuestion[] = [];
  for (const m of gone) {
    const slug = listSlug(ctx, m.list_id);
    const holder = await holderOf(sb, m.list_id, seatKey(slug, { ...m, deleted_at: null }));
    if (holder && holder.contactId !== m.contact_id) {
      out.push({ contactId: m.contact_id, memberId: m.id, name: name(m), list: listName(ctx, m.list_id), seat: entryParts(ctx, m).join(', '), holder });
    }
  }
  return out;
}

/** Put entries back. `choices`: the executive's answer for each seat question (by entry). Returns what came back. */
async function putBack(sb: SupabaseClient, ctx: ListContext, actor: string, gone: RawMember[], name: (m: RawMember) => string, choices: Record<string, Choice>) {
  let restored = 0;
  let kept = 0;
  let failed = 0;
  for (const m of gone) {
    const slug = listSlug(ctx, m.list_id);
    const holder = await holderOf(sb, m.list_id, seatKey(slug, { ...m, deleted_at: null }));
    if (holder && holder.contactId !== m.contact_id) {
      if (choices[m.id] !== 'replace') { kept++; continue; }
      await vacate(sb, actor, slug, holder, entryParts(ctx, m).join(', '), name(m));
    } else if (holder) {
      kept++; // they hold this seat again already (added back by hand)
      continue;
    }
    const { error } = await sb.from('contact_list_members').update({ deleted_at: null, deleted_by: null }).eq('id', m.id);
    if (error) { failed++; continue; } // already on the list the same way, or the seat was taken a moment ago
    restored++;
  }
  return { restored, kept, failed };
}

/** Undo “Remove from this list” (the snackbar). A seat filled in the meantime is left alone. */
export async function undoRemove(sb: SupabaseClient, ctx: ListContext, actor: string, memberIds: string[]) {
  const gone = (await entries(sb, 'id', memberIds)).filter((m) => m.deleted_at);
  const who = await peopleById(sb, gone.map((m) => m.contact_id));
  const back = gone.filter((m) => !who.get(m.contact_id)?.deleted_at);
  const name = (m: RawMember) => who.get(m.contact_id)?.full_name ?? 'Someone';
  const r = await putBack(sb, ctx, actor, back, name, {});
  if (r.restored) {
    await audit(sb, actor, [{ action: 'restored', list_slug: back[0] ? listSlug(ctx, back[0].list_id) : null, summary: `Undid removing ${people(r.restored)}${back.length === 1 ? ` (${name(back[0])})` : ''}` }]);
  }
  return r;
}

/* ───────────── Delete person completely ───────────── */

export type DeletePreview = { id: string; name: string; lists: number; isPublic: boolean }[];

/** For the question: how many lists each person is on, and who is on the public Leadership page now. */
export async function previewDelete(sb: SupabaseClient, ctx: ListContext, contactIds: string[]): Promise<DeletePreview> {
  const who = await peopleById(sb, contactIds);
  const live = (await entries(sb, 'contact_id', contactIds)).filter((m) => !m.deleted_at);
  return [...who.values()].filter((p) => !p.deleted_at).map((p) => {
    const mine = live.filter((m) => m.contact_id === p.id);
    return { id: p.id, name: p.full_name, lists: new Set(mine.map((m) => m.list_id)).size, isPublic: mine.some((m) => isPublic(ctx, m)) };
  });
}

export async function deletePeople(sb: SupabaseClient, ctx: ListContext, actor: string, contactIds: string[]) {
  const before = await previewDelete(sb, ctx, contactIds);
  if (!before.length) return { ids: [] as string[], names: [] as string[] };
  const at = new Date().toISOString();
  const ids: string[] = [];
  for (const c of chunks(before.map((p) => p.id))) {
    const { data, error } = await sb.from('contacts').update({ deleted_at: at, deleted_by: actor }).in('id', c).is('deleted_at', null).select('id');
    if (error) throw new Error(error.message);
    ids.push(...(data ?? []).map((r) => r.id as string));
    const { error: e } = await sb.from('contact_list_members').update({ deleted_at: at, deleted_by: actor }).in('contact_id', c).is('deleted_at', null);
    if (e) throw new Error(e.message);
  }
  const done = before.filter((p) => ids.includes(p.id));
  await audit(sb, actor, done.map((p): AuditEntry => ({
    action: 'deleted', contact_id: p.id,
    summary: `Deleted ${p.name}: removed from ${p.lists} ${p.lists === 1 ? 'list' : 'lists'} and moved to Recently deleted`,
    before: { full_name: p.name, lists: p.lists, on_leadership_page: p.isPublic },
  })));
  return { ids: done.map((p) => p.id), names: done.map((p) => p.name) };
}

/* ───────────── Recently deleted ───────────── */

export type DeletedPerson = {
  id: string; name: string; title: string | null; deletedAt: string; deletedBy: string | null;
  /** The entries that went with them (restored with them). */
  entries: { memberId: string; list: string; what: string }[];
  daysLeft: number;
};

export async function recentlyDeleted(sb: SupabaseClient, ctx: ListContext, now = new Date()): Promise<DeletedPerson[]> {
  const raw = await pages<{ id: string; full_name: string; title: string | null; deleted_at: string; deleted_by: string | null }>((f, t) =>
    sb.from('contacts').select('id, full_name, title, deleted_at, deleted_by').not('deleted_at', 'is', null).order('deleted_at', { ascending: false }).order('id').range(f, t));
  const all = raw.length ? await entries(sb, 'contact_id', raw.map((p) => p.id)) : [];
  return raw.map((p) => ({
    id: p.id, name: p.full_name, title: p.title, deletedAt: new Date(p.deleted_at).toISOString(), deletedBy: p.deleted_by,
    entries: all.filter((m) => m.contact_id === p.id && same(m.deleted_at, p.deleted_at))
      .map((m) => ({ memberId: m.id, list: listName(ctx, m.list_id), what: entryParts(ctx, m).join(', ') })),
    daysLeft: Math.max(0, Math.ceil((ms(p.deleted_at) + KEEP_DAYS * DAY - now.getTime()) / DAY)),
  }));
}

/**
 * Restore people to the same lists and seats. People with a seat filled since come back as questions (and
 * aren't restored) unless `choices` answers every one of their questions.
 */
export async function restorePeople(sb: SupabaseClient, ctx: ListContext, actor: string, contactIds: string[], choices: Record<string, Choice> = {}) {
  const who = [...(await peopleById(sb, contactIds)).values()].filter((p) => p.deleted_at);
  const all = who.length ? await entries(sb, 'contact_id', who.map((p) => p.id)) : [];
  const questions: SeatQuestion[] = [];
  const names: string[] = [];
  const blocked: string[] = [];
  let kept = 0;
  for (const p of who) {
    const gone = all.filter((m) => m.contact_id === p.id && same(m.deleted_at, p.deleted_at));
    const name = () => p.full_name;
    const asks = (await seatQuestions(sb, ctx, gone, name)).filter((q) => !choices[q.memberId]);
    if (asks.length) { questions.push(...asks); continue; }
    const { error } = await sb.from('contacts').update({ deleted_at: null, deleted_by: null }).eq('id', p.id);
    if (error) { blocked.push(p.full_name); continue; } // someone in contacts now has the same email
    const r = await putBack(sb, ctx, actor, gone, name, choices);
    kept += r.kept;
    names.push(p.full_name);
    await audit(sb, actor, [{
      action: 'restored', contact_id: p.id,
      summary: `Restored ${p.full_name} from Recently deleted, back on ${r.restored} ${r.restored === 1 ? 'list entry' : 'list entries'}${r.kept ? ` (${r.kept} seat${r.kept === 1 ? '' : 's'} kept by the person who holds it now)` : ''}`,
      after: { restored: r.restored, kept: r.kept },
    }]);
  }
  return { restored: names, questions, kept, blocked };
}

/* ───────────── Purging ───────────── */

/** Replace a person's name, email and phone everywhere in a value (text or nested JSON). */
export function scrub<T>(v: T, words: string[]): T {
  const ws = words.filter((w) => w && w.trim().length >= 3).sort((a, b) => b.length - a.length);
  const go = (x: unknown): unknown => {
    if (typeof x === 'string') return ws.reduce((s, w) => s.split(w).join(DELETED_PERSON), x);
    if (Array.isArray(x)) return x.map(go);
    if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, y]) => [k, go(y)]));
    return x;
  };
  return go(v) as T;
}

type AuditRow = { id: number; summary: string; before: unknown; after: unknown };

/** Wipe a purged person from the change history: their own entries, and seat replacements that name them. */
async function anonymise(admin: SupabaseClient, contactId: string, words: string[]) {
  const own = await pages<AuditRow>((f, t) => admin.from('audit_log').select('id, summary, before, after').eq('contact_id', contactId).order('id').range(f, t));
  const named = await pages<AuditRow>((f, t) => admin.from('audit_log').select('id, summary, before, after').eq('action', 'replaced in seat').order('id').range(f, t));
  const rows = [...new Map([...own, ...named].map((r) => [r.id, r])).values()];
  for (const r of rows) {
    const next = { summary: scrub(r.summary, words), before: scrub(r.before, words), after: scrub(r.after, words) };
    if (JSON.stringify(next) === JSON.stringify({ summary: r.summary, before: r.before, after: r.after })) continue;
    const { error } = await admin.from('audit_log').update(next).eq('id', r.id);
    if (error) throw new Error(error.message);
  }
}

export type PurgeOptions = { destroy?: (publicId: string) => Promise<boolean>; now?: Date };

/**
 * Delete people for good (they must be in Recently deleted). `admin`: the server client.
 * `onlyExpired`: just those deleted more than 30 days ago (the daily job).
 */
export async function purgePeople(admin: SupabaseClient, actor: string, contactIds: string[] | 'expired', opts: PurgeOptions = {}) {
  const destroy = opts.destroy ?? destroyImage;
  const cutoff = new Date((opts.now ?? new Date()).getTime() - KEEP_DAYS * DAY).toISOString();
  let raw: { id: string; full_name: string; email: string | null; phone: string | null; deleted_at: string }[];
  if (contactIds === 'expired') {
    raw = await pages((f, t) => admin.from('contacts').select('id, full_name, email, phone, deleted_at').not('deleted_at', 'is', null).lte('deleted_at', cutoff).order('id').range(f, t));
  } else {
    raw = [];
    for (const c of chunks([...new Set(contactIds)])) {
      const { data, error } = await admin.from('contacts').select('id, full_name, email, phone, deleted_at').in('id', c).not('deleted_at', 'is', null);
      if (error) throw new Error(error.message);
      raw.push(...((data ?? []) as typeof raw));
    }
  }
  let photos = 0;
  for (const p of raw) {
    const mine = await entries(admin, 'contact_id', [p.id]);
    for (const m of mine) if (m.photo_public_id && (await destroy(m.photo_public_id))) photos++;
    await anonymise(admin, p.id, [p.full_name, p.email ?? '', p.phone ?? '']);
    const { error } = await admin.from('contacts').delete().eq('id', p.id); // entries go with them (on delete cascade)
    if (error) throw new Error(error.message);
    await audit(admin, actor, [{
      action: 'deleted permanently', contact_id: p.id,
      summary: `Deleted a person permanently (in Recently deleted since ${new Date(p.deleted_at).toISOString().slice(0, 10)})`,
    }]);
  }
  return { people: raw.length, photos };
}

/** The daily job: people and removed entries older than 30 days. */
export async function purgeExpired(admin: SupabaseClient, opts: PurgeOptions = {}) {
  const destroy = opts.destroy ?? destroyImage;
  const cutoff = new Date((opts.now ?? new Date()).getTime() - KEEP_DAYS * DAY).toISOString();
  const people = await purgePeople(admin, 'daily clean-up', 'expired', opts);
  // Entries removed from a list (the person stays): deleted for good after 30 days, with their photo.
  const old = await pages<{ id: string; photo_public_id: string | null }>((f, t) =>
    admin.from('contact_list_members').select('id, photo_public_id').not('deleted_at', 'is', null).lte('deleted_at', cutoff).order('id').range(f, t));
  let photos = people.photos;
  for (const m of old) if (m.photo_public_id && (await destroy(m.photo_public_id))) photos++;
  for (const c of chunks(old.map((m) => m.id))) {
    const { error } = await admin.from('contact_list_members').delete().in('id', c);
    if (error) throw new Error(error.message);
  }
  return { people: people.people, entries: old.length, photos };
}
