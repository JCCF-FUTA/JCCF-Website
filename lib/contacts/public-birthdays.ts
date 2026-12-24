import 'server-only';
import { supabaseAdmin } from '@/lib/supabase/admin';

/** The public home banner only receives names and month/day for today's current Household and CoP members. */
export async function getPublicBirthdayBanners(now = new Date()) {
  const db = supabaseAdmin();
  if (!db) return [] as { name: string; dateWithoutYear: string }[];
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  const { data: lists, error: listError } = await db.from('contact_lists').select('id').in('slug', ['household-executives', 'committee-of-presidents']);
  if (listError || !lists?.length) return [] as { name: string; dateWithoutYear: string }[];
  const ids = (lists as { id: string }[]).map((x) => x.id);
  const { data: memberships, error: membersError } = await db.from('contact_list_members').select('contact_id').in('list_id', ids).eq('is_current', true).is('deleted_at', null);
  if (membersError || !memberships?.length) return [] as { name: string; dateWithoutYear: string }[];
  const contactIds = [...new Set((memberships as { contact_id: string }[]).map((m) => m.contact_id))];
  const { data, error } = await db.from('contacts').select('id, full_name, date_of_birth').in('id', contactIds).is('deleted_at', null);
  if (error) return [] as { name: string; dateWithoutYear: string }[];
  const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long' });
  return ((data ?? []) as { id: string; full_name: string; date_of_birth: string | null }[]).flatMap((p) => {
    const birthday = p.date_of_birth;
    return birthday && birthday.slice(5, 7) === month && birthday.slice(8, 10) === day
      ? [{ name: p.full_name, dateWithoutYear: fmt.format(new Date(`${birthday}T00:00:00Z`)) }]
      : [];
  });
}
