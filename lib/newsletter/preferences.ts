import 'server-only';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { tidyFirstName } from './greeting';
import { findByToken, isToken } from './unsubscribe';

/**
 * The "Manage your emails" page (/unsubscribe?t=TOKEN, the link in every email). The private token in
 * the link is the only key: no sign-in, no Turnstile. Choices are saved on the subscriber row and on the
 * contact with the same address, so the automatic emails (lib/automations/people.ts) read them either way.
 */
export type Pref = 'all' | 'fewer' | 'none';
export type Preferences = {
  firstName: string;
  reminders: Pref;
  greetings: boolean;
  /** null: not on a contact list with a birthday, so there's no birthday email to turn on or off. */
  birthday: boolean | null;
  newsletter: boolean;
};

const pref = (v: unknown): Pref => (v === 'fewer' || v === 'none' ? v : 'all');

export async function loadPreferences(token: string): Promise<Preferences | null> {
  const db = supabaseAdmin();
  if (!db || !isToken(token)) return null;
  const { data: s } = await db.from('newsletter_subscribers').select('email, status, on_newsletter, first_name, reminder_pref, greetings_opt_in').eq('unsubscribe_token', token).maybeSingle();
  if (!s) return null;
  const { data: c } = await db.rpc('contact_prefs_by_email', { p_email: s.email }).maybeSingle();
  const contact = c as { greeting_name: string | null; reminder_pref: string; greetings_opt_in: boolean; birthday_email: boolean; has_birthday: boolean } | null;
  return {
    firstName: s.first_name ?? contact?.greeting_name ?? '',
    reminders: pref(s.reminder_pref),
    greetings: s.on_newsletter ? s.greetings_opt_in !== false : !!contact?.greetings_opt_in,
    birthday: contact?.has_birthday ? contact.birthday_email !== false : null,
    newsletter: !!s.on_newsletter,
  };
}

/** Save the form. Returns false if the link isn't valid or the address has unsubscribed. */
export async function savePreferences(token: string, form: FormData): Promise<boolean> {
  const db = supabaseAdmin();
  const sub = await findByToken(token);
  if (!db || !sub || sub.status !== 'active') return false;
  const firstName = tidyFirstName(form.get('first_name'));
  const reminders = pref(form.get('reminders'));
  const greetings = form.get('greetings') === 'on';
  const newsletter = form.get('newsletter') === 'on';
  const birthday = form.has('birthday_shown') ? form.get('birthday') === 'on' : null;
  const { data: was } = await db.from('newsletter_subscribers').select('on_newsletter').eq('id', sub.id).maybeSingle();
  await db.from('newsletter_subscribers').update({
    reminder_pref: reminders, greetings_opt_in: greetings, on_newsletter: newsletter,
    ...(firstName ? { first_name: firstName } : {}),
    // Turning newsletters on is their own consent.
    ...(newsletter && !was?.on_newsletter ? { consent_at: new Date().toISOString(), consent_note: 'Turned newsletters on from “Manage your emails”.' } : {}),
  }).eq('id', sub.id);
  await db.rpc('contact_set_prefs', { p_email: sub.email, p_reminder_pref: reminders, p_greetings: greetings, p_birthday: birthday, p_first_name: firstName });
  return true;
}
