'use server';

import { revalidatePath } from 'next/cache';
import { loadContext } from '@/lib/lists/data';
import { fellowshipRefs } from '@/lib/lists/fellowships';
import { MAX_ROWS, type Facts } from '@/lib/lists/import';
import { importFacts, runListImport, type ImportInput, type ImportResult } from '@/lib/lists/import-run';
import { ruleFor } from '@/lib/lists/rules';
import { getAdmin } from '../../../guard';

/** A list's spreadsheet import, server side (the work is in lib/lists/import-run.ts). Nothing about a row is logged. */

const SIGNED_OUT = 'You were signed out. Sign in again in another tab, then try again.';
const NO_DB = 'Connect Supabase and run migration 0009 first (SETUP.md §4).';

async function session() {
  const admin = await getAdmin();
  if (!admin) return { error: SIGNED_OUT };
  if (!admin.sb) return { error: NO_DB };
  return { sb: admin.sb, email: admin.email, ctx: await loadContext(admin.sb, await fellowshipRefs()) };
}

/**
 * For the review: who the rows' look-up keys find in contacts (names only), and who holds each seat on the
 * list. Keys are sent in the request body, never in a URL.
 */
export async function importLookups(slug: string, keys: string[]): Promise<{ ok: true; facts: Facts } | { ok: false; error: string }> {
  if (!ruleFor(slug)) return { ok: false, error: 'That list doesn’t exist.' };
  try {
    const s = await session();
    if ('error' in s) return { ok: false, error: s.error! };
    return { ok: true, facts: await importFacts(s.sb, s.ctx, slug, (Array.isArray(keys) ? keys : []).slice(0, MAX_ROWS * 2)) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function importRows(slug: string, input: ImportInput): Promise<ImportResult> {
  if (!ruleFor(slug)) return { ok: false, error: 'That list doesn’t exist.' };
  try {
    const s = await session();
    if ('error' in s) return { ok: false, error: s.error! };
    const res = await runListImport(s.sb, s.ctx, s.email, slug, input);
    if (res.ok) {
      revalidatePath('/backoffice/contacts', 'layout');
      revalidatePath('/leadership');
      revalidatePath('/');
    }
    return res;
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
