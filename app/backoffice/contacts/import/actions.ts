'use server';

import { revalidatePath } from 'next/cache';
import { everyone, lookup, runImport, type ImportInput, type ImportResult } from '@/lib/contacts/import-run';
import { MAX_IMPORT_ROWS, type Found } from '@/lib/contacts/import';
import { getAdmin } from '../../guard';

/** The spreadsheet import's server side. The work is in lib/contacts/import-run.ts; nothing about a row is logged. */

const SIGNED_OUT = 'You were signed out. Sign in again in another tab, then try again.';

/**
 * For the preview: who each row would update, or (for rows with no email and no phone) who has the same
 * name. Takes lookup keys (lookupKey in lib/contacts/import.ts), returns names only.
 */
export async function findMatches(keys: (string | null)[]): Promise<{ ok: true; matches: Found[] } | { ok: false; error: string }> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: SIGNED_OUT };
  if (!admin.sb) return { ok: true, matches: keys.map(() => null) };
  try {
    return { ok: true, matches: lookup(await everyone(admin.sb), (Array.isArray(keys) ? keys : []).slice(0, MAX_IMPORT_ROWS)) };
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
