'use server';

import { revalidatePath } from 'next/cache';
import { addToBrevo } from '@/lib/brevo';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { can, getAdmin } from '../guard';

export type SyncState = { error?: string; ok?: string } | undefined;

/** Send Brevo every subscriber it doesn't have yet (sign-ups whose Brevo call failed), 200 at a time. */
export async function syncToBrevo(_: SyncState): Promise<SyncState> {
  const admin = await getAdmin();
  if (!admin || !can(admin.role, 'newsletters')) return { error: 'You don’t have access to newsletters.' };
  // Staff can read subscribers (RLS) but only the service role marks them synced.
  const db = supabaseAdmin();
  if (!admin.sb || !db) return { error: 'Connect Supabase first.' };

  const { data, error } = await admin.sb.from('newsletter_subscribers').select('id, email').is('brevo_synced_at', null).order('id').limit(200);
  if (error) return { error: `Couldn’t read subscribers: ${error.message}. Has supabase/migrations/0002_newsletters.sql been run?` };

  let added = 0;
  let firstError = '';
  for (const row of data) {
    const res = await addToBrevo(String(row.email));
    if (!res.ok) { firstError ||= res.error; continue; }
    await db.from('newsletter_subscribers').update({ brevo_synced_at: new Date().toISOString() }).eq('id', row.id);
    added++;
  }
  revalidatePath('/backoffice/newsletters');
  revalidatePath('/backoffice');
  if (firstError && !added) return { error: `Brevo refused: ${firstError}` };
  return { ok: `Sent ${added} to Brevo.${firstError ? ` Some failed: ${firstError}` : ''}${data.length === 200 ? ' Press again for the next 200.' : ''}` };
}
