'use server';

import { revalidatePath } from 'next/cache';
import { byKey, everyone, runImport, type ImportInput, type ImportResult } from '@/lib/contacts/import-run';
import { MAX_IMPORT_ROWS } from '@/lib/contacts/import';
import { getAdmin } from '../../guard';

/** The spreadsheet import's server side. The work is in lib/contacts/import-run.ts; nothing about a row is logged. */

const SIGNED_OUT = 'You were signed out. Sign in again in another tab, then try again.';

export type Match = { id: string; name: string } | null;

/** For the preview: who each row would update. Takes match keys (see lib/contacts/import.ts), returns names only. */
export async function findMatches(keys: (string | null)[]): Promise<{ ok: true; matches: Match[] } | { ok: false; error: string }> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: SIGNED_OUT };
  if (!admin.sb) return { ok: true, matches: keys.map(() => null) };
  try {
    const map = byKey(await everyone(admin.sb));
    return { ok: true, matches: (Array.isArray(keys) ? keys : []).slice(0, MAX_IMPORT_ROWS).map((k) => {
      const p = typeof k === 'string' ? map.get(k) : undefined;
      return p ? { id: p.id, name: p.full_name } : null;
    }) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Import the checked rows as the signed-in executive. */
export async function commitImport(input: ImportInput): Promise<ImportResult> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: SIGNED_OUT };
  if (!admin.sb) return { ok: false, error: 'Connect Supabase and run migration 0006 first (SETUP.md §4).' };
  const res = await runImport(admin.sb, input, admin.email);
  if (res.ok) revalidatePath('/backoffice/contacts', 'layout');
  return res;
}
