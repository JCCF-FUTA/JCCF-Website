'use server';

import { sessionLabel } from '@/lib/lists/sessions';
import { revalidatePath } from 'next/cache';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cloudinaryConfig, destroyImage, signedUpload } from '@/lib/cloudinary';
import { keepInSeat, matchAgain } from '@/lib/lists/attention';
import { audit, describe } from '@/lib/lists/audit';
import { listBySlug, loadContext, MEMBER_FIELDS, type ListContext, type RawMember } from '@/lib/lists/data';
import { deletePeople, previewDelete, purgePeople, removeEntries, restorePeople, undoRemove, type Choice, type DeletePreview, type SeatQuestion } from '@/lib/lists/delete';
import { recordListExport } from '@/lib/lists/export-run';
import { fellowshipRefs } from '@/lib/lists/fellowships';
import { addEntry, changeEntries, changeEntry, copyToAlumni, type BulkChange, type EntryInput, type SaveResult } from '@/lib/lists/members';
import { startNewSession, type StartResult } from '@/lib/lists/new-session';
import type { NewSessionInput } from '@/lib/lists/sessions';
import { ruleFor } from '@/lib/lists/rules';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { getAdmin } from '../guard';

/**
 * Actions for the contact list screens (migration 0009). Each one checks the signed-in executive and writes
 * with their own Supabase session, so row-level security applies too, and records what it did in the change
 * history. Nothing is logged to the server: names, emails, phones and birthdays never reach the logs.
 */

const SIGNED_OUT = 'You were signed out. Sign in again in another tab, then try again.';
const NO_DB = 'Connect Supabase and run migration 0009 first (SETUP.md §4).';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (s: unknown): s is string => typeof s === 'string' && UUID.test(s);
const MAX_BULK = 5000;
const PHOTO_FOLDER = 'jccf/leadership';

export type ActionResult = { ok: true; message: string } | { ok: false; error: string };

type Session = { sb: SupabaseClient; email: string; ctx: ListContext };

async function signedIn(): Promise<Session | { error: string }> {
  const admin = await getAdmin();
  if (!admin) return { error: SIGNED_OUT };
  if (!admin.sb) return { error: NO_DB };
  try {
    return { sb: admin.sb, email: admin.email, ctx: await loadContext(admin.sb, await fellowshipRefs()) };
  } catch (e) {
    return { error: `The lists couldn’t be loaded: ${(e as Error).message}` };
  }
}

/** The list screens, and the public Leadership page (it shows the current Household Executives and Unit Assistants). */
function refresh() {
  revalidatePath('/backoffice/contacts', 'layout');
  revalidatePath('/leadership');
  revalidatePath('/');
}

const ids = (raw: unknown) => (Array.isArray(raw) ? [...new Set(raw.filter(isId))].slice(0, MAX_BULK) : []);
const text = (v: unknown, max = 200) => (typeof v === 'string' ? v.slice(0, max) : v == null ? null : String(v).slice(0, max));

export type EntryPayload = {
  slug: string;
  /** Change this entry… */
  memberId?: string;
  /** …or add someone already in contacts… */
  contactId?: string;
  /** …or someone new. */
  person?: Record<string, string>;
  input: EntryInput;
  /** The executive chose “Replace” for a seat someone else holds. */
  replace?: boolean;
};

/** Add a person to a list, or change one entry. A filled seat comes back as a question unless `replace` is set. */
export async function saveEntry(p: EntryPayload): Promise<SaveResult> {
  const s = await signedIn();
  if ('error' in s) return { ok: false, error: s.error };
  if (!ruleFor(p.slug)) return { ok: false, error: 'That list doesn’t exist.' };
  const input: EntryInput = {
    sessionId: isId(p.input.sessionId) ? p.input.sessionId : null,
    fellowshipId: text(p.input.fellowshipId, 120),
    officeId: isId(p.input.officeId) ? p.input.officeId : null,
    unitId: isId(p.input.unitId) ? p.input.unitId : null,
    position: text(p.input.position, 120),
    isCurrent: p.input.isCurrent !== false,
  };
  let res: SaveResult;
  if (p.memberId) {
    if (!isId(p.memberId)) return { ok: false, error: 'That entry doesn’t exist.' };
    res = await changeEntry(s.sb, s.ctx, s.email, p.memberId, input, !!p.replace);
  } else if (p.contactId) {
    if (!isId(p.contactId)) return { ok: false, error: 'Choose who to add.' };
    res = await addEntry(s.sb, s.ctx, s.email, p.slug, { contactId: p.contactId }, input, !!p.replace);
  } else {
    const person = Object.fromEntries(Object.entries(p.person ?? {}).map(([k, v]) => [k, text(v, 2000)]));
    // A new person's fellowship, when it wasn't typed: the one chosen for the entry.
    if (!person.fellowship && input.fellowshipId) {
      const f = s.ctx.fellowships.find((x) => x.id === input.fellowshipId);
      if (f) person.fellowship = f.name;
    }
    res = await addEntry(s.sb, s.ctx, s.email, p.slug, { person }, input, !!p.replace);
  }
  if (res.ok) refresh();
  return res;
}

export type BulkChangeResult = { ok: true; message: string; skipped: { name: string; why: string }[] } | { ok: false; error: string };

/** “Change selected”: set the session, fellowship, position or current/past on every ticked entry of one list. */
export async function changeSelected(slug: string, memberIds: string[], raw: BulkChange): Promise<BulkChangeResult> {
  const s = await signedIn();
  if ('error' in s) return { ok: false, error: s.error };
  const rule = ruleFor(slug);
  const list = listBySlug(s.ctx, slug);
  if (!rule || !list) return { ok: false, error: 'That list doesn’t exist.' };
  const chosen = ids(memberIds);
  if (!chosen.length) return { ok: false, error: 'Tick the people to change first.' };
  // Only what this list records can be changed; office and unit seats are changed one by one.
  const change: BulkChange = {};
  if (rule.usesSession && 'sessionId' in raw) {
    if (raw.sessionId != null && !isId(raw.sessionId)) return { ok: false, error: 'That session doesn’t exist.' };
    change.sessionId = raw.sessionId ?? null;
  }
  if (rule.usesFellowship && 'fellowshipId' in raw) {
    const fellowship = text(raw.fellowshipId, 120);
    if (fellowship) {
      if (isId(fellowship)) change.fellowshipId = fellowship;
      else {
        change.fellowshipId = null;
        change.fellowshipName = fellowship;
      }
    } else {
      change.fellowshipId = null;
      change.fellowshipName = null;
    }
  }
  if (rule.usesPosition && !rule.fixedPosition && 'position' in raw) change.position = text(raw.position, 120);
  if (rule.ownCurrentFlag && 'isCurrent' in raw) change.isCurrent = raw.isCurrent !== false;
  if (!Object.keys(change).length) return { ok: false, error: 'Choose what to change.' };
  // Only entries on this list: a stale tick from another screen can't change another list.
  const mine: string[] = [];
  for (let i = 0; i < chosen.length; i += 200) {
    const { data, error } = await s.sb.from('contact_list_members').select('id').eq('list_id', list.id).in('id', chosen.slice(i, i + 200)).is('deleted_at', null);
    if (error) return { ok: false, error: `Couldn’t load them: ${error.message}` };
    mine.push(...(data ?? []).map((m) => m.id as string));
  }
  let r;
  try {
    r = await changeEntries(s.sb, s.ctx, s.email, mine, change);
  } catch (e) {
    return { ok: false, error: `Couldn’t finish: ${(e as Error).message}. Some may have changed; reload to see.` };
  }
  if (r.changed) refresh();
  const parts = [`Changed ${r.changed} ${r.changed === 1 ? 'entry' : 'entries'}`];
  if (r.unchanged) parts.push(`${r.unchanged} already had that`);
  if (r.skipped.length) parts.push(`${r.skipped.length} skipped`);
  return { ok: true, message: `${parts.join(' · ')}.`, skipped: r.skipped };
}

/** “Copy to Alumni”: the chosen entries go on Alumni with the position they held, their session and fellowship. */
export async function copyEntriesToAlumni(memberIds: string[]): Promise<ActionResult> {
  const s = await signedIn();
  if ('error' in s) return { ok: false, error: s.error };
  const chosen = ids(memberIds);
  if (!chosen.length) return { ok: false, error: 'Tick the people to copy first.' };
  try {
    const { copied, already } = await copyToAlumni(s.sb, s.ctx, s.email, chosen);
    refresh();
    const n = (k: number) => `${k} ${k === 1 ? 'person' : 'people'}`;
    if (!copied) return { ok: true, message: `Nobody copied: ${already === 1 ? 'they are' : 'all of them are'} already on Alumni with that position.` };
    return { ok: true, message: `Copied ${n(copied)} to Alumni with their positions.${already ? ` ${n(already)} ${already === 1 ? 'was' : 'were'} already there.` : ''}` };
  } catch (e) {
    return { ok: false, error: `Couldn’t copy them: ${(e as Error).message}` };
  }
}

/** The selection bar’s “Export CSV” is built in the browser; this records it in the change history. */
export async function noteListExport(slug: string, count: number, contact: boolean): Promise<ActionResult> {
  const s = await signedIn();
  if ('error' in s) return { ok: false, error: s.error };
  const list = listBySlug(s.ctx, slug);
  if (!list) return { ok: false, error: 'That list doesn’t exist.' };
  const error = await recordListExport(s.sb, s.email, slug, list.name, Math.max(0, Math.min(Number(count) || 0, 100000)), !!contact);
  return error ? { ok: false, error: `The export couldn’t be recorded: ${error}` } : { ok: true, message: 'Recorded.' };
}

/* ---------- Household Executive photos ---------- */

async function householdEntry(s: Session, memberId: string) {
  if (!isId(memberId)) return null;
  const list = listBySlug(s.ctx, 'household-executives');
  const { data } = await s.sb.from('contact_list_members').select(MEMBER_FIELDS).eq('id', memberId).is('deleted_at', null).maybeSingle();
  const m = data as RawMember | null;
  if (!list || !m || m.list_id !== list.id) return null;
  const { data: p } = await s.sb.from('contacts').select('full_name').eq('id', m.contact_id).maybeSingle();
  const office = s.ctx.offices.find((o) => o.id === m.office_id)?.name ?? m.position;
  const session = s.ctx.sessions.find((x) => x.id === m.session_id)?.label ?? m.session;
  return { m, name: (p?.full_name as string | undefined) ?? 'This person', label: [office, session].filter(Boolean).join(', ') };
}

export type PhotoTicket = { ok: true; url: string; fields: Record<string, string> } | { ok: false; error: string };

/** A signed ticket for one portrait upload, straight from the browser to Cloudinary (never through this server). */
export async function photoTicket(memberId: string): Promise<PhotoTicket> {
  const s = await signedIn();
  if ('error' in s) return { ok: false, error: s.error };
  if (!(await householdEntry(s, memberId))) return { ok: false, error: 'Photos are only for the Household Executives list.' };
  const t = signedUpload('image', { folder: PHOTO_FOLDER, allowed_formats: 'jpg,png,webp' });
  if (!t) return { ok: false, error: 'Photo uploads need Cloudinary to be set up (SETUP.md, Cloudinary).' };
  return { ok: true, url: t.url, fields: t.fields };
}

/** Keep the uploaded portrait on the entry; the photo it replaces is deleted from Cloudinary. */
export async function savePhoto(memberId: string, publicId: string): Promise<ActionResult> {
  const s = await signedIn();
  if ('error' in s) return { ok: false, error: s.error };
  const e = await householdEntry(s, memberId);
  if (!e) return { ok: false, error: 'That entry doesn’t exist any more.' };
  const cfg = cloudinaryConfig();
  if (!cfg) return { ok: false, error: 'Cloudinary isn’t set up.' };
  if (typeof publicId !== 'string' || !publicId.startsWith(`${PHOTO_FOLDER}/`) || !/^[\w/-]{1,200}$/.test(publicId)) {
    return { ok: false, error: 'That upload didn’t come from this page. Try again.' };
  }
  const url = `https://res.cloudinary.com/${cfg.cloudName}/image/upload/${publicId}`;
  const old = e.m.photo_public_id;
  const { error } = await s.sb.from('contact_list_members').update({ photo_public_id: publicId, photo_url: url }).eq('id', memberId);
  if (error) return { ok: false, error: `Couldn’t save the photo: ${error.message}` };
  if (old && old !== publicId) await destroyImage(old);
  await audit(s.sb, s.email, [{
    action: 'changed', list_slug: 'household-executives', contact_id: e.m.contact_id, member_id: memberId,
    summary: `${old ? 'Changed' : 'Added'} the photo of ${describe(e.name, [e.label])}`,
    before: { photo: old ? 'yes' : 'none' }, after: { photo: 'yes' },
  }]);
  refresh();
  return { ok: true, message: `Photo saved for ${e.name}.` };
}

/** Remove a portrait: from the entry, and from Cloudinary. */
export async function removePhoto(memberId: string): Promise<ActionResult> {
  const s = await signedIn();
  if ('error' in s) return { ok: false, error: s.error };
  const e = await householdEntry(s, memberId);
  if (!e) return { ok: false, error: 'That entry doesn’t exist any more.' };
  if (!e.m.photo_url) return { ok: true, message: 'There was no photo to remove.' };
  const { error } = await s.sb.from('contact_list_members').update({ photo_public_id: null, photo_url: null }).eq('id', memberId);
  if (error) return { ok: false, error: `Couldn’t remove the photo: ${error.message}` };
  await destroyImage(e.m.photo_public_id);
  await audit(s.sb, s.email, [{
    action: 'changed', list_slug: 'household-executives', contact_id: e.m.contact_id, member_id: memberId,
    summary: `Removed the photo of ${describe(e.name, [e.label])}`, before: { photo: 'yes' }, after: { photo: 'none' },
  }]);
  refresh();
  return { ok: true, message: `Photo removed for ${e.name}.` };
}

/* ---------- Removing, deleting, restoring (Part 4) ---------- */

const n = (k: number) => `${k} ${k === 1 ? 'person' : 'people'}`;
const theList = (name: string) => (/^(Committee|Household|JCCF)/.test(name) ? `the ${name}` : name);

export type RemoveResult = { ok: true; message: string; ids: string[] } | { ok: false; error: string };

/** “Remove from this list”: only these entries. The snackbar offers Undo with the ids returned. */
export async function removeFromList(memberIds: string[]): Promise<RemoveResult> {
  const s = await signedIn();
  if ('error' in s) return { ok: false, error: s.error };
  const chosen = ids(memberIds);
  if (!chosen.length) return { ok: false, error: 'Tick the people to remove first.' };
  try {
    const { data } = await s.sb.from('contact_list_members').select('list_id').eq('id', chosen[0]).maybeSingle();
    const list = s.ctx.lists.find((l) => l.id === data?.list_id);
    const r = await removeEntries(s.sb, s.ctx, s.email, chosen);
    refresh();
    if (!r.ids.length) return { ok: false, error: 'Nobody was removed: they were already off the list.' };
    const where = list ? ` from ${theList(list.name)}` : '';
    return { ok: true, ids: r.ids, message: r.ids.length === 1 ? `Removed ${r.names[0]}${where}.` : `Removed ${n(r.ids.length)}${where}.` };
  } catch (e) {
    return { ok: false, error: `Couldn’t remove them: ${(e as Error).message}` };
  }
}

export async function undoRemoval(memberIds: string[]): Promise<ActionResult> {
  const s = await signedIn();
  if ('error' in s) return { ok: false, error: s.error };
  try {
    const r = await undoRemove(s.sb, s.ctx, s.email, ids(memberIds));
    refresh();
    if (!r.restored) return { ok: false, error: r.kept ? 'Nothing was put back: someone else holds that seat now.' : 'Nothing was put back.' };
    return { ok: true, message: `Put back ${n(r.restored)}.${r.kept ? ` ${n(r.kept)} not put back: someone else holds the seat now.` : ''}` };
  } catch (e) {
    return { ok: false, error: `Couldn’t undo: ${(e as Error).message}` };
  }
}

/** For the delete question: how many lists each person is on, and who is on the public Leadership page. */
export async function deleteQuestion(contactIds: string[]): Promise<{ ok: true; people: DeletePreview } | { ok: false; error: string }> {
  const s = await signedIn();
  if ('error' in s) return { ok: false, error: s.error };
  try {
    return { ok: true, people: await previewDelete(s.sb, s.ctx, ids(contactIds)) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** “Delete person completely”: off every list, into Recently deleted for 30 days. */
export async function deleteCompletely(contactIds: string[]): Promise<RemoveResult> {
  const s = await signedIn();
  if ('error' in s) return { ok: false, error: s.error };
  const chosen = ids(contactIds);
  if (!chosen.length) return { ok: false, error: 'Tick the people to delete first.' };
  try {
    const r = await deletePeople(s.sb, s.ctx, s.email, chosen);
    refresh();
    if (!r.ids.length) return { ok: false, error: 'Nobody was deleted: they were already in Recently deleted.' };
    return { ok: true, ids: r.ids, message: `${r.ids.length === 1 ? `Deleted ${r.names[0]}` : `Deleted ${n(r.ids.length)}`}. They’re in Recently deleted for 30 days.` };
  } catch (e) {
    return { ok: false, error: `Couldn’t delete them: ${(e as Error).message}` };
  }
}

export type RestoreResult = { ok: true; message: string } | { ok: false; error: string; questions?: SeatQuestion[] };

/** Restore from Recently deleted. A seat filled since comes back as a question unless answered in `choices`. */
export async function restore(contactIds: string[], choices: Record<string, Choice> = {}): Promise<RestoreResult> {
  const s = await signedIn();
  if ('error' in s) return { ok: false, error: s.error };
  const answers = Object.fromEntries(Object.entries(choices ?? {}).filter(([k, v]) => isId(k) && (v === 'keep' || v === 'replace')));
  try {
    const r = await restorePeople(s.sb, s.ctx, s.email, ids(contactIds), answers);
    if (r.restored.length || r.blocked.length) refresh();
    const blocked = r.blocked.length ? ` Not restored: ${r.blocked.join(', ')} (someone in contacts has the same email now; change one of them first).` : '';
    if (r.questions.length) {
      return { ok: false, questions: r.questions, error: `${r.restored.length ? `Restored ${n(r.restored.length)}. ` : ''}Some seats were filled while they were deleted. Choose what to do with each.${blocked}` };
    }
    if (!r.restored.length) return { ok: false, error: blocked.trim() || 'Nobody was restored.' };
    const kept = r.kept ? ` ${r.kept === 1 ? 'One seat stays' : `${r.kept} seats stay`} with the person who holds it now.` : '';
    return { ok: true, message: `Restored ${r.restored.length === 1 ? r.restored[0] : n(r.restored.length)} to the same lists.${kept}${blocked}` };
  } catch (e) {
    return { ok: false, error: `Couldn’t restore them: ${(e as Error).message}` };
  }
}

/** “Delete permanently now” (typed DELETE): photos, the person and their name in the history, for good. */
export async function deletePermanently(contactIds: string[], typed: string): Promise<ActionResult> {
  if (typed !== 'DELETE') return { ok: false, error: 'Type DELETE in capitals to confirm.' };
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: SIGNED_OUT };
  if (!admin.sb) return { ok: false, error: NO_DB };
  const server = supabaseAdmin();
  if (!server) return { ok: false, error: 'Deleting permanently needs SUPABASE_SECRET_KEY on the server (SETUP.md §4).' };
  try {
    const r = await purgePeople(server, admin.email, ids(contactIds));
    refresh();
    return r.people
      ? { ok: true, message: `Deleted ${n(r.people)} permanently.` }
      : { ok: false, error: 'Nobody was deleted: only people in Recently deleted can be deleted permanently.' };
  } catch (e) {
    return { ok: false, error: `Couldn’t delete them: ${(e as Error).message}` };
  }
}

/* ---------- Needs your attention ---------- */

/** A seat with more than one person: this entry keeps it; the others come off this seat only. */
export async function settleSeat(keepMemberId: string): Promise<ActionResult> {
  const s = await signedIn();
  if ('error' in s) return { ok: false, error: s.error };
  if (!isId(keepMemberId)) return { ok: false, error: 'Choose who keeps the seat.' };
  try {
    const r = await keepInSeat(s.sb, s.ctx, s.email, keepMemberId);
    refresh();
    return r;
  } catch (e) {
    return { ok: false, error: `Couldn’t settle it: ${(e as Error).message}` };
  }
}

/** Match typed sessions, fellowships, offices and units again. */
export async function matchTypedAgain(): Promise<ActionResult> {
  const s = await signedIn();
  if ('error' in s) return { ok: false, error: s.error };
  try {
    const n = await matchAgain(s.sb);
    refresh();
    return { ok: true, message: n ? `Matched ${n} more ${n === 1 ? 'entry' : 'entries'}.` : 'Nothing new could be matched. Use Change on each one below.' };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/* ---------- Start new session ---------- */

const year = (v: unknown) => (typeof v === 'number' ? v : Number.parseInt(String(v ?? ''), 10));

/** Make a new session the current one. Everyone on the old session's lists becomes past; nothing is deleted. */
export async function startSession(raw: NewSessionInput): Promise<StartResult> {
  const s = await signedIn();
  if ('error' in s) return { ok: false, errors: {}, error: s.error };
  const input: NewSessionInput = {
    number: year(raw?.number), start: year(raw?.start), end: year(raw?.end),
    name: text(raw?.name, 200)?.trim() ?? '', theme: text(raw?.theme, 400)?.trim() ?? '', copy: raw?.copy === true,
  };
  try {
    const outgoing = s.ctx.sessions.find((x) => x.is_current) ?? null;
    const r = await startNewSession(s.sb, s.ctx, s.email, input);
    if (r.ok) {
      // Step 2 of Settings → New generation is done for the outgoing session (ignored before migration 0019).
      if (outgoing) {
        const { data: me } = await s.sb.from('executives').select('id').eq('email', s.email).maybeSingle();
        const { error } = await s.sb.from('generation_handover_steps').insert({ session_id: outgoing.id, step_key: 'start-session', done_by: (me as { id?: string } | null)?.id ?? null, done_by_name: s.email, note: `Started ${sessionLabel(input.start ?? 0, input.end ?? 0)}` });
        if (!error) await s.sb.from('audit_log').insert({ actor: s.email, action: 'changed', area: 'handover', summary: `Marked “Start the new session” done for ${outgoing.label}` });
      }
      refresh();
    }
    return r;
  } catch (e) {
    return { ok: false, errors: {}, error: `The new session couldn’t be started: ${(e as Error).message}` };
  }
}
