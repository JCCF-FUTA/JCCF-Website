import 'server-only';
// Backfill is a proposal only. It writes review entries; it never sends or writes public.contacts.first_name.
import { supabaseAdmin } from '../lib/supabase/admin.ts';

function propose(fullName) {
  const words = String(fullName ?? '').trim().replace(/\s+/g, ' ').split(/\s+/);
  if (!words.length) return null;
  if (words.length === 1) return words[0];
  if (words[0].endsWith(',')) return words[1] ?? null;
  return words[0];
}

const db = supabaseAdmin();
if (!db) throw new Error('Supabase is not configured');
const { data, error } = await db.from('contacts').select('id,full_name,first_name').is('deleted_at', null).is('first_name', null).order('full_name');
if (error) throw error;
const proposed = (data ?? []).map((c) => ({ id: c.id, full_name: c.full_name, proposed_first_name: propose(c.full_name), status: 'review' }));
console.log(JSON.stringify({ count: proposed.length, review: proposed.map(({id, full_name, proposed_first_name}) => ({ id, full_name, proposed_first_name })) }, null, 2));
