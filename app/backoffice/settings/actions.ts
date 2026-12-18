'use server';

import { revalidatePath, updateTag } from 'next/cache';
import { redirect } from 'next/navigation';
import { settingsFor, type SettingsSpec } from '@/lib/admin-content/settings-specs';
import { applyChanges, convert, type Raw } from '@/lib/admin-content/values';
import { clean, recordPublish, undoPublish } from '@/lib/admin-content/versions';
import { sanityWriteClient } from '@/lib/sanity/write';
import { getAdmin } from '../guard';
import type { DocFormState } from '../[type]/actions';


function refresh() {
  updateTag('sanity');
  revalidatePath('/', 'layout');
}

function formRaw(spec: SettingsSpec, form: FormData): Raw {
  const raw: Raw = {};
  for (const f of spec.fields) raw[f.name] = f.kind === 'checks' ? form.getAll(f.name).map(String).join(',') : String(form.get(f.name) ?? '');
  return raw;
}

/**
 * Settings: Save draft, Preview (saves the draft, then opens the site showing it) or Publish (puts it on the
 * website, keeps the previous version for Undo, and refreshes the pages).
 */
export async function saveSettings(key: string, _: DocFormState, form: FormData): Promise<DocFormState> {
  const admin = await getAdmin();
  if (!admin) return { errors: ['Sign in with a backoffice Google account first.'] };
  const spec = settingsFor(key);
  const client = sanityWriteClient();
  if (!spec) return { errors: ['Unknown settings.'] };
  if (!client) return { errors: ['Saving needs Sanity and a write token (SANITY_API_WRITE_TOKEN). See the README.'] };
  const intent = String(form.get('intent') ?? 'draft');

  const [published, draft] = await Promise.all([client.getDocument(spec.docId), client.getDocument(`drafts.${spec.docId}`)]);
  const base = clean(draft ?? published) ?? { _id: spec.docId, _type: spec.type };
  const { set, unset, errors } = convert(spec, formRaw(spec, form), { mode: 'form', isNew: !published, existing: base });
  if (errors.length) return { errors };
  const next = { ...applyChanges(base, set, unset), _type: spec.type };

  try {
    if (intent !== 'publish') {
      await client.createOrReplace({ ...next, _id: `drafts.${spec.docId}` });
      return { done: intent === 'preview' ? 'preview' : 'draft', preview: intent === 'preview' ? `/api/preview?to=${encodeURIComponent(spec.previewPath)}` : undefined };
    }
    await client.transaction().createOrReplace({ ...next, _id: spec.docId }).delete(`drafts.${spec.docId}`).commit();
  } catch (err) {
    console.error(`[settings] ${spec.type} save failed`, err);
    return { errors: [`Sanity didn’t accept the change: ${err instanceof Error ? err.message : 'unknown error'}`] };
  }
  const problem = await recordPublish(admin, { docId: spec.docId, docType: spec.type, label: spec.label, before: published ?? null, after: { ...next, _id: spec.docId } });
  refresh();
  redirect(`/backoffice/settings/${key}?published=1${problem ? `&warn=${encodeURIComponent(problem)}` : ''}`);
}

/** Throw away the draft: the form goes back to what's published. */
export async function discardDraft(form: FormData) {
  const key = String(form.get('key') ?? '');
  const spec = settingsFor(key);
  const admin = await getAdmin();
  const client = sanityWriteClient();
  if (!spec || !admin || !client) redirect('/backoffice/settings');
  await client.delete(`drafts.${spec.docId}`).catch(() => null);
  redirect(`/backoffice/settings/${key}?discarded=1`);
}

/** History → Undo: put a document back as it was before its last publish (or bring back a deleted one). */
export async function undoVersion(form: FormData) {
  const id = Number(form.get('id'));
  const admin = await getAdmin();
  const client = sanityWriteClient();
  if (!admin?.sb || !client || !Number.isInteger(id)) redirect('/backoffice/settings/history?error=' + encodeURIComponent('Undo needs Supabase and Sanity connected.'));
  const r = await undoPublish({ sb: admin.sb, email: admin.email }, client, id).catch((e: Error) => ({ ok: false as const, error: e.message }));
  if (!r.ok) redirect('/backoffice/settings/history?error=' + encodeURIComponent(r.error));
  refresh();
  redirect('/backoffice/settings/history?undone=' + encodeURIComponent(r.label));
}
