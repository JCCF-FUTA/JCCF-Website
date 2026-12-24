'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getAdmin } from '../guard';
import { isEmail } from '@/lib/validate';

export async function saveLeaderBirthday(form: FormData) {
  const a = await getAdmin();
  if (!a?.sb) redirect('/backoffice/birthdays?error=Sign%20in%20again');
  const leaderId = String(form.get('leader_id') ?? '').slice(0, 180);
  const fullName = String(form.get('full_name') ?? '').trim().slice(0, 120);
  const email = String(form.get('email') ?? '').trim().toLowerCase();
  const date = String(form.get('date_of_birth') ?? '').trim();
  if (!leaderId || !fullName) redirect('/backoffice/birthdays?error=Invalid%20adviser%20record');
  if (email && !isEmail(email)) redirect('/backoffice/birthdays?error=Enter%20a%20valid%20private%20email');
  if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`)))) redirect('/backoffice/birthdays?error=Enter%20a%20valid%20date');
  const { error } = await a.sb.from('leader_birthday_details').upsert({ leader_id: leaderId, full_name: fullName, email: email || null, date_of_birth: date || null, updated_by: a.email, updated_at: new Date().toISOString() }, { onConflict: 'leader_id' });
  if (error) redirect(`/backoffice/birthdays?error=${encodeURIComponent(error.message)}`);
  revalidatePath('/backoffice/birthdays');
  revalidatePath('/');
  redirect('/backoffice/birthdays?saved=1');
}
