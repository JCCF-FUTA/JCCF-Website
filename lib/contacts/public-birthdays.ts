import 'server-only';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { getLeaders } from '@/lib/data';
import { renderActiveEmail } from '@/lib/email-templates/render-server';

/** The public home banner only receives names and month/day for today's current Household and CoP members. */
export async function getPublicBirthdayBanners(now = new Date()) {
  const db = supabaseAdmin();
  if (!db) return [] as { name: string; dateWithoutYear: string; message: string }[];
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  const { data: lists, error: listError } = await db.from('contact_lists').select('id').in('slug', ['household-executives', 'committee-of-presidents']);
  if (listError || !lists?.length) return decorate(await leaderBanners(db, month ?? '', day ?? ''));
  const ids = (lists as { id: string }[]).map((x) => x.id);
  const { data: memberships, error: membersError } = await db.from('contact_list_members').select('contact_id').in('list_id', ids).eq('is_current', true).is('deleted_at', null);
  if (membersError || !memberships?.length) return decorate(await leaderBanners(db, month ?? '', day ?? ''));
  const contactIds = [...new Set((memberships as { contact_id: string }[]).map((m) => m.contact_id))];
  const { data, error } = await db.from('contacts').select('id, full_name, date_of_birth').in('id', contactIds).is('deleted_at', null);
  if (error) return decorate(await leaderBanners(db, month ?? '', day ?? ''));
  const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long' });
  const contacts = ((data ?? []) as { id: string; full_name: string; date_of_birth: string | null }[]).flatMap((p) => {
    const birthday = p.date_of_birth;
    return birthday && birthday.slice(5, 7) === month && birthday.slice(8, 10) === day
      ? [{ name: p.full_name, dateWithoutYear: fmt.format(new Date(`${birthday}T00:00:00Z`)) }]
      : [];
  });
  const all = [...contacts, ...await leaderBanners(db, month ?? '', day ?? '')];
  return decorate(all);
}

async function decorate(items: { name: string; dateWithoutYear: string }[]) {
  return Promise.all(items.map(async (p) => ({
    ...p,
    message: (await renderActiveEmail('home_birthday_banner', { subject: 'Happy birthday', text: 'We thank God for your life and pray He gives you wisdom, strength and joy in the year ahead.' }, { first_name: p.name.split(/\s+/)[0] || p.name, date_without_year: p.dateWithoutYear })).text,
  })));
}

async function leaderBanners(db: NonNullable<ReturnType<typeof supabaseAdmin>>, month: string, day: string) {
  const leaders = await getLeaders().catch(() => []);
  const eligible = leaders.filter((l) => l.group === 'adviser' && l._id);
  const { data, error } = await db.from('leader_birthday_details').select('leader_id,date_of_birth').in('leader_id', eligible.map((l) => l._id!));
  if (error || !data?.length) return [] as { name: string; dateWithoutYear: string }[];
  const names = new Map(eligible.map((l) => [l._id!, l.name]));
  const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long' });
  return (data as { leader_id: string; date_of_birth: string | null }[]).flatMap((r) => r.date_of_birth && r.date_of_birth.slice(5, 7) === month && r.date_of_birth.slice(8, 10) === day
    ? [{ name: names.get(r.leader_id) ?? '', dateWithoutYear: fmt.format(new Date(`${r.date_of_birth}T00:00:00Z`)) }]
    : []);
}
