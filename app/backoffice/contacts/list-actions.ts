'use server';

import { revalidatePath } from 'next/cache';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cloudinaryConfig, destroyImage, signedUpload } from '@/lib/cloudinary';
import { audit, describe } from '@/lib/lists/audit';
import { listBySlug, loadContext, MEMBER_FIELDS, type ListContext, type RawMember } from '@/lib/lists/data';
import { recordListExport } from '@/lib/lists/export-run';
import { fellowshipRefs } from '@/lib/lists/fellowships';
import { addEntry, changeEntry, copyToAlumni, type EntryInput, type SaveResult } from '@/lib/lists/members';
import { ruleFor } from '@/lib/lists/rules';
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
