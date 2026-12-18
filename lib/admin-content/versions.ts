import 'server-only';
import type { sanityWriteClient } from '@/lib/sanity/write';

type SanityClient = NonNullable<ReturnType<typeof sanityWriteClient>>;
import type { SupabaseClient } from '@supabase/supabase-js';
import { audit } from '@/lib/lists/audit';

/**
 * Publish history (public.content_versions, migration 0017). Before the backoffice publishes a Sanity
 * document it keeps a copy of the published one, so the last publish can be undone. A readable line goes in
 * the audit log too (area 'content'). Only public website content is copied: the dataset is public anyway.
 */

type Doc = Record<string, unknown>;
type Who = { sb: SupabaseClient | null; email: string };
export type Version = {
  id: number; doc_id: string; doc_type: string; label: string; actor: string; created_at: string;
  undone_at: string | null; undone_by: string | null; before: Doc | null; after: Doc | null;
};

/** Sanity's own bookkeeping, left out of the copy (it sets these again on write). */
export function clean(doc: Doc | null | undefined): Doc | null {
  if (!doc) return null;
  const { _rev, _updatedAt, _createdAt, ...rest } = doc;
  void _rev; void _updatedAt; void _createdAt;
  return rest;
}

/** Note a publish. Returns a problem in words (the publish itself has already happened), or null. */
export async function recordPublish(who: Who, v: { docId: string; docType: string; label: string; before: Doc | null; after: Doc | null; deleted?: boolean }): Promise<string | null> {
  if (!who.sb) return null;
  const { error } = await who.sb.from('content_versions').insert({
    doc_id: v.docId, doc_type: v.docType, label: v.label.slice(0, 300), before: clean(v.before), after: clean(v.after), actor: who.email.slice(0, 254) || 'unknown',
  });
  const problem = await audit(who.sb, who.email, [v.deleted
    ? { action: 'deleted', area: 'content', summary: `Deleted ${v.label} (a copy is kept in Settings → History)` }
    : { action: v.before ? 'changed' : 'added', area: 'content', summary: `Published ${v.label}` }]);
  if (error) console.error('[content] history not saved:', error.message);
  return error ? `Published, but the history couldn’t be saved (${error.message}). Run supabase/migrations/0017_content_versions.sql.` : problem;
}

export async function listVersions(sb: SupabaseClient, limit = 60): Promise<{ list: Version[]; error?: string }> {
  const { data, error } = await sb.from('content_versions').select('*').order('created_at', { ascending: false }).limit(limit);
  return { list: (data ?? []) as Version[], error: error?.message };
}

/** The publish that "Undo" would reverse for a document: its newest one not undone yet. */
export function undoable(list: Version[]): Set<number> {
  const seen = new Set<string>();
  const out = new Set<number>();
  for (const v of list) {
    if (seen.has(v.doc_id)) continue;
    seen.add(v.doc_id);
    if (!v.undone_at) out.add(v.id);
  }
  return out;
}

/**
 * Put a document back as it was before one publish (only the newest publish of that document, so an older
 * one can't overwrite later work). A publish that created the document can't be undone here: delete it instead.
 */
export async function undoPublish(who: Who & { sb: SupabaseClient }, client: SanityClient, id: number): Promise<{ ok: true; label: string } | { ok: false; error: string }> {
  const { data: v } = await who.sb.from('content_versions').select('*').eq('id', id).maybeSingle<Version>();
  if (!v) return { ok: false, error: 'That publish wasn’t found.' };
  if (v.undone_at) return { ok: false, error: 'That publish was already undone.' };
  const { data: newer } = await who.sb.from('content_versions').select('id').eq('doc_id', v.doc_id).is('undone_at', null).gt('created_at', v.created_at).limit(1);
  if (newer?.length) return { ok: false, error: 'Something newer was published since. Undo that first.' };
  if (!v.before) return { ok: false, error: 'This publish created it, so there’s nothing earlier to go back to. Delete it from its list instead.' };

  const current = await client.getDocument(v.doc_id);
  const before = { ...v.before, _id: v.doc_id, _type: v.doc_type } as Doc & { _id: string; _type: string };
  await client.createOrReplace(before);
  await who.sb.from('content_versions').update({ undone_at: new Date().toISOString(), undone_by: who.email.slice(0, 254) }).eq('id', v.id);
  await who.sb.from('content_versions').insert({ doc_id: v.doc_id, doc_type: v.doc_type, label: `${v.label} (undo)`.slice(0, 300), before: clean(current as Doc | undefined), after: clean(before), actor: who.email.slice(0, 254), undone_at: new Date().toISOString(), undone_by: who.email.slice(0, 254) });
  await audit(who.sb, who.email, [{ action: 'restored', area: 'content', summary: `Undid the publish of ${v.label} (from ${new Date(v.created_at).toLocaleString('en-GB', { timeZone: 'Africa/Lagos' })})` }]);
  return { ok: true, label: v.label };
}
