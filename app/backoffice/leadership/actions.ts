'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath, updateTag } from 'next/cache';
import { checkLeadershipRows, MAX_IMPORT_ROWS, photoKey, type ExistingGeneration, type ImportPreview, type ImportRow } from '@/lib/leadership/import';
import { sanityWriteClient } from '@/lib/sanity/write';
import { getAdmin } from '../guard';

const NO_SANITY = 'Importing needs Sanity and a write token (SANITY_API_WRITE_TOKEN). See SETUP.md.';
const EXISTING = `*[_type == "executiveGeneration" && defined(number) && !(_id in path("drafts.**"))]{
  _id, number, name, session, "members": coalesce(members[]{ _key, office, fullName, "hasPhoto": defined(photo.asset) }, []) }`;

export type CheckResult = { ok: true; preview: ImportPreview } | { ok: false; error: string };
export type CommitResult = { ok: true; created: number[]; added: number; updated: number; skipped: number } | { ok: false; error: string };

/** Only the seven known columns, as short strings: nothing else from the browser reaches Sanity. */
function cleanRows(rows: unknown): ImportRow[] | null {
  if (!Array.isArray(rows) || rows.length > MAX_IMPORT_ROWS) return null;
  const keys = ['generation', 'generation_name', 'session', 'office', 'full_name', 'fellowship', 'photo_file'] as const;
  return rows.map((r) => {
    const out: ImportRow = {};
    for (const k of keys) {
      const v = (r as Record<string, unknown>)?.[k];
      if (typeof v === 'string' || typeof v === 'number') out[k] = String(v).slice(0, 200);
    }
    return out;
  });
}

async function load() {
  const client = sanityWriteClient();
  if (!client) return { client: null, existing: [] as ExistingGeneration[] };
  return { client, existing: await client.fetch<ExistingGeneration[]>(EXISTING) };
}

/** Step 1: check every row (nothing is written). */
export async function checkLeadershipImport(rows: unknown, photoNames: string[]): Promise<CheckResult> {
  if (!(await getAdmin())) return { ok: false, error: 'Sign in with a backoffice Google account first.' };
  const clean = cleanRows(rows);
  if (!clean) return { ok: false, error: `Send at most ${MAX_IMPORT_ROWS} rows at a time.` };
  try {
    const { client, existing } = await load();
    if (!client) return { ok: false, error: NO_SANITY };
    return { ok: true, preview: checkLeadershipRows(clean, Array.isArray(photoNames) ? photoNames.map(String) : [], existing) };
  } catch (err) {
    console.error('[leadership import] check failed', err instanceof Error ? err.message : 'unknown error');
    return { ok: false, error: 'Sanity couldn’t be reached. Try again in a minute.' };
  }
}

/**
 * Step 2: write the good rows. `photos` maps each uploaded file name to the Sanity image it became
 * (uploaded one at a time beforehand, so no request carries many photos).
 * Re-checks against Sanity as it is now; creates missing generations (never marked current); adds or
 * updates officers; changes only what the sheet fills in. Never deletes, never touches "current".
 */
export async function commitLeadershipImport(rows: unknown, photos: Record<string, string>): Promise<CommitResult> {
  if (!(await getAdmin())) return { ok: false, error: 'Sign in with a backoffice Google account first.' };
  const clean = cleanRows(rows);
  if (!clean) return { ok: false, error: `Send at most ${MAX_IMPORT_ROWS} rows at a time.` };
  const refs = new Map(Object.entries(photos ?? {})
    .filter(([, ref]) => typeof ref === 'string' && /^image-[\w-]+$/.test(ref))
    .map(([name, ref]) => [photoKey(name), ref]));

  try {
    const { client, existing } = await load();
    if (!client) return { ok: false, error: NO_SANITY };
    const preview = checkLeadershipRows(clean, [...refs.keys()], existing);
    const byNumber = new Map(existing.map((g) => [g.number, g]));
    const tx = client.transaction();
    const created: number[] = [];
    let added = 0, updated = 0;

    for (const g of preview.generations) {
      const good = g.rows.filter((r) => r.action !== 'error');
      if (!good.length) continue;
      const photoOf = (r: (typeof good)[number]) => {
        const ref = r.photoFile ? refs.get(photoKey(r.photoFile)) : undefined;
        return ref ? { _type: 'image', asset: { _type: 'reference', _ref: ref }, alt: `Portrait of ${r.fullName}` } : undefined;
      };
      const newMembers = good.filter((r) => r.action === 'add').map((r) => ({
        _key: randomUUID().slice(0, 12), _type: 'executiveMember', office: r.office, fullName: r.fullName,
        ...(r.fellowship && { fellowship: r.fellowship }),
        ...(photoOf(r) && { photo: photoOf(r) }),
      }));
      const prior = byNumber.get(g.number);
      if (!prior) {
        tx.createIfNotExists({
          _id: `executive-generation-${g.number}`, _type: 'executiveGeneration', number: g.number,
          ...(g.name && { name: g.name }), ...(g.session && { session: g.session }),
          members: newMembers,
        });
        created.push(g.number);
        added += newMembers.length;
        continue;
      }
      const set: Record<string, unknown> = {};
      if (g.name) set.name = g.name;
      if (g.session) set.session = g.session;
      for (const r of good.filter((r) => r.action === 'update' && r.key)) {
        const at = `members[_key=="${r.key}"]`;
        if (r.fellowship) set[`${at}.fellowship`] = r.fellowship;
        const p = photoOf(r);
        if (p) set[`${at}.photo`] = p;
        updated++;
      }
      let patch = client.patch(prior._id);
      if (Object.keys(set).length) patch = patch.set(set);
      if (newMembers.length) patch = patch.setIfMissing({ members: [] }).append('members', newMembers);
      if (Object.keys(set).length || newMembers.length) tx.patch(patch);
      added += newMembers.length;
    }

    if (!created.length && !added && !updated) return { ok: false, error: 'Nothing to import: every row has a problem.' };
    await tx.commit({ visibility: 'sync' });
    updateTag('sanity');
    revalidatePath('/leadership');
    revalidatePath('/');
    return { ok: true, created, added, updated, skipped: preview.problems };
  } catch (err) {
    console.error('[leadership import] commit failed', err instanceof Error ? err.message : 'unknown error');
    return { ok: false, error: 'Sanity didn’t accept the import. Nothing was changed; try again.' };
  }
}
