'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getStaff, supabaseServer } from '@/lib/supabase/server';

/** Start "Sign in with Google". Google sends the person back to /backoffice/auth/callback. */
export async function signInWithGoogle(): Promise<{ error?: string } | undefined> {
  const sb = await supabaseServer();
  if (!sb) return { error: 'Supabase isn’t connected yet.' };
  const h = await headers();
  const origin = h.get('origin') ?? `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('x-forwarded-host') ?? h.get('host')}`;
  const { data, error } = await sb.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${origin}/backoffice/auth/callback`, queryParams: { prompt: 'select_account' } },
  });
  if (error || !data.url) return { error: 'Google sign-in isn’t available right now. Try again in a minute.' };
  redirect(data.url);
}

export async function signOut() {
  const sb = await supabaseServer();
  await sb?.auth.signOut();
  redirect('/backoffice/login');
}

export async function setPrayed(id: number, prayed: boolean) {
  const staff = await getStaff();
  if (!staff?.executive) return;
  await staff.sb.from('prayer_requests').update({ prayed_for: prayed, prayed_at: prayed ? new Date().toISOString() : null }).eq('id', id);
  revalidatePath('/backoffice/prayer');
}

export async function setHandled(id: number, handled: boolean) {
  const staff = await getStaff();
  if (!staff?.executive) return;
  await staff.sb.from('contact_messages').update({ handled }).eq('id', id);
  revalidatePath('/backoffice/messages');
}
