'use server';

import { revalidatePath, updateTag } from 'next/cache';
import { headers } from 'next/headers';
import { slugify, validateRow, type SheetRow } from '@/lib/content/fellowship-sheet';
import { sanityWriteClient } from '@/lib/sanity/write';
import { getAdmin } from '../guard';
import type { ImportCheck, ImportResult } from '../[type]/actions';

const NO_SANITY = 'Needs Sanity and SANITY_API_WRITE_TOKEN (see the README).';

async function plan(rows: SheetRow[]) {
  const client = sanityWriteClient()!;
  const existing = await client.fetch<{ _id: string; name: string }[]>(`*[_type == "fellowship" && !(_id in path("drafts.**"))]{ _id, name }`);
  const byName = new Map(existing.map((e) => [e.name.trim().toLowerCase(), e._id]));
  const seen = new Set<string>();
  return rows.map((values, i) => {
    const { doc, errors } = validateRow(values);
    const k = doc.name.trim().toLowerCase();
    if (k && seen.has(k)) errors.push('The same fellowship is in the sheet twice.');
    seen.add(k);
    return { row: i + 2, values, doc, errors, id: byName.get(k) };
  });
}

const tidy = (rows: unknown): SheetRow[] | string => {
  if (!Array.isArray(rows) || !rows.length) return 'The sheet has no rows.';
  if (rows.length > 500) return 'Import up to 500 fellowships at a time.';
  return rows.map((r) => Object.fromEntries(Object.entries((r ?? {}) as Record<string, unknown>).map(([k, v]) => [k, String(v ?? '').trim().slice(0, 5000)])));
};

/** What importing the fellowship sheet would do. Same format as content/fellowships.csv and the Studio import. */
export async function checkFellowshipSheet(rows: SheetRow[]): Promise<{ ok: true; rows: ImportCheck[] } | { ok: false; error: string }> {
  if (!(await getAdmin())) return { ok: false, error: 'Sign in again.' };
  if (!sanityWriteClient()) return { ok: false, error: NO_SANITY };
  const clean = tidy(rows);
  if (typeof clean === 'string') return { ok: false, error: clean };
  return { ok: true, rows: (await plan(clean)).map((p) => ({ row: p.row, title: p.doc.name || `Row ${p.row}`, action: p.errors.length ? 'error' : p.id ? 'update' : 'add', errors: p.errors })) };
}

/** Add or update fellowships by name. Blank cells leave what's there. Logos from logo_url are fetched here. */
export async function commitFellowshipSheet(rows: SheetRow[]): Promise<ImportResult> {
  if (!(await getAdmin())) return { ok: false, error: 'Sign in again.' };
  const client = sanityWriteClient();
  if (!client) return { ok: false, error: NO_SANITY };
  const clean = tidy(rows);
  if (typeof clean === 'string') return { ok: false, error: clean };
  const h = await headers();
  const origin = `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('host')}`;
  let added = 0, updated = 0, skipped = 0;
  try {
    for (const p of await plan(clean)) {
      if (p.errors.length) { skipped++; continue; }
      const fields: Record<string, unknown> = JSON.parse(JSON.stringify({ ...p.doc, meetings: p.doc.meetings.length ? p.doc.meetings.map((m) => ({ _type: 'meeting', ...m })) : undefined }));
      if (!p.values.meetings) delete fields.meetings; // blank cell: keep the meetings already there
      if (!p.values.status) delete fields.status;
      if (p.values.logo_url) {
        try {
          const res = await fetch(p.values.logo_url.startsWith('/') ? `${origin}${p.values.logo_url}` : p.values.logo_url);
          if (res.ok) {
            const asset = await client.assets.upload('image', Buffer.from(await res.arrayBuffer()), { filename: p.values.logo_url.split('/').pop() || 'logo' });
            fields.logo = { _type: 'image', asset: { _type: 'reference', _ref: asset._id }, alt: `${p.doc.name} logo` };
          }
        } catch { /* a dead logo link: keep the row, skip the logo */ }
      }
      if (p.id) { await client.patch(p.id).set(fields).commit({ autoGenerateArrayKeys: true }); updated++; }
      else {
        const slug = slugify(String(p.doc.shortName || p.doc.name));
        await client.createIfNotExists({ _id: `fellowship-${slug}`, _type: 'fellowship', slug: { _type: 'slug', current: slug }, type: 'fellowship', status: 'active', ...fields }, { autoGenerateArrayKeys: true });
        added++;
      }
    }
  } catch (err) {
    console.error('[admin] fellowship sheet import failed', err);
    return { ok: false, error: `Stopped part-way (${err instanceof Error ? err.message : 'unknown error'}). Rows before it were saved; import again to finish.` };
  }
  updateTag('sanity');
  revalidatePath('/', 'layout');
  return { ok: true, added, updated, skipped };
}
