import 'server-only';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { findByToken, isToken } from './unsubscribe';

/**
 * The "Manage your emails" page (/unsubscribe?t=TOKEN, the link in every email). The private token in
 * the link is the only key: no sign-in, no Turnstile. Choices are saved on the subscriber row and on the
 * contact with the same address, so the automatic emails (lib/automations/people.ts) read them either way.
 * No name is asked for here (Dec 2026): names come only from the executives, in the backoffice.
 */
export type Pref = 'all' | 'fewer' | 'none';
export type Preferences = {
  reminders: Pref;
  greetings: boolean;
  /** null: not on a contact list with a birthday, so there's no birthday email to turn on or off. */
  birthday: boolean | null;
  newsletter: boolean;
  /** The Monday scholarships email. null before migration 0014 (the choice isn't shown). */
  scholarships: boolean | null;
};

const pref = (v: unknown): Pref => (v === 'fewer' || v === 'none' ? v : 'all');

export async function loadPreferences(token: string): Promise<Preferences | null> {
  const db = supabaseAdmin();
  if (!db || !isToken(token)) return null;
  const { data: s } = await db.from('newsletter_subscribers').select('email, status, on_newsletter, reminder_pref, greetings_opt_in').eq('unsubscribe_token', token).maybeSingle();
  if (!s) return null;
  const { data: c } = await db.rpc('contact_prefs_by_email', { p_email: s.email }).maybeSingle();
  // After migration 0014: the subscriber's own choice, or the contact's.
  const sch = await db.from('newsletter_subscribers').select('scholarships_opt_in').eq('unsubscribe_token', token).maybeSingle();
  const viaContact = sch.error ? null : await db.rpc('contact_scholarships_by_email', { p_email: s.email });
  const contact = c as { greeting_name: string | null; reminder_pref: string; greetings_opt_in: boolean; birthday_email: boolean; has_birthday: boolean } | null;
  return {
    reminders: pref(s.reminder_pref),
    greetings: s.on_newsletter ? s.greetings_opt_in !== false : !!contact?.greetings_opt_in,
    birthday: contact?.has_birthday ? contact.birthday_email !== false : null,
    newsletter: !!s.on_newsletter,
    scholarships: sch.error ? null : !!(sch.data as { scholarships_opt_in?: boolean } | null)?.scholarships_opt_in || viaContact?.data === true,
  };
}

/** Save the form. Returns false if the link isn't valid or the address has unsubscribed. */
export async function savePreferences(token: string, form: FormData): Promise<boolean> {
  const db = supabaseAdmin();
  const sub = await findByToken(token);
  if (!db || !sub || sub.status !== 'active') return false;
  const reminders = pref(form.get('reminders'));
  const greetings = form.get('greetings') === 'on';
  const newsletter = form.get('newsletter') === 'on';
  const birthday = form.has('birthday_shown') ? form.get('birthday') === 'on' : null;
  const { data: was } = await db.from('newsletter_subscribers').select('on_newsletter').eq('id', sub.id).maybeSingle();
  await db.from('newsletter_subscribers').update({
    reminder_pref: reminders, greetings_opt_in: greetings, on_newsletter: newsletter,
    // Turning newsletters on is their own consent.
    ...(newsletter && !was?.on_newsletter ? { consent_at: new Date().toISOString(), consent_note: 'Turned newsletters on from “Manage your emails”.' } : {}),
  }).eq('id', sub.id);
  await db.rpc('contact_set_prefs', { p_email: sub.email, p_reminder_pref: reminders, p_greetings: greetings, p_birthday: birthday, p_first_name: null });
  if (form.has('scholarships_shown')) {
    const on = form.get('scholarships') === 'on';
    await db.rpc('newsletter_set_scholarships', { p_email: sub.email, p_on: on });
    await db.rpc('contact_set_scholarships', { p_email: sub.email, p_on: on });
  }
  return true;
}
