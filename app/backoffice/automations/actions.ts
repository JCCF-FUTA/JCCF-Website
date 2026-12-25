'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { planOnly, runDaily } from '@/lib/automations/dispatch';
import { addDays, lagosDayOf } from '@/lib/automations/dates';
import { KIND_SWITCH, KINDS } from '@/lib/automations/config';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { getAdmin } from '../guard';

/**
 * Automations page actions. Settings and the plan are changed with the executive's own session (RLS:
 * is_executive()). "Send me a test now" uses the server key, like the daily job, and sends only to the
 * executive who pressed it.
 */
const back = (q: string) => redirect(`/backoffice/automations${q}`);
const done = (q: string) => { revalidatePath('/backoffice/automations'); revalidatePath('/backoffice', 'layout'); back(q); };

export async function saveSwitches(form: FormData) {
  const admin = await getAdmin();
  if (!admin?.sb) return back('?error=' + encodeURIComponent('Sign in, and run migration 0012 first.'));
  const on = (k: string) => form.get(k) === 'on';
  // scholarships_on exists once migration 0014 is in (the form says so).
  const keys = [...new Set(KINDS.map((k) => KIND_SWITCH[k]).filter(Boolean))].filter((k) => k !== 'scholarships_on' || form.get('has_scholarships') === '1');
  const switches = Object.fromEntries(keys.map((k) => [k!, on(k!)]));
  const { error } = await admin.sb.from('automation_settings').update({
    ...switches, paused_all: on('paused_all'), test_mode: on('test_mode'), updated_by: admin.email, updated_at: new Date().toISOString(),
  }).eq('id', true);
  if (error) return back(`?error=${encodeURIComponent(error.message)}`);
  done('?saved=switches');
}

export async function saveTexts(form: FormData) {
  const admin = await getAdmin();
  if (!admin?.sb) return back('?error=' + encodeURIComponent('Sign in, and run migration 0012 first.'));
  const { error } = await admin.sb.from('automation_settings').update({
    gs_weekly_note: String(form.get('gs_weekly_note') ?? '').trim().slice(0, 1000),
    new_month_message: String(form.get('new_month_message') ?? '').trim().slice(0, 2000),
    updated_by: admin.email, updated_at: new Date().toISOString(),
  }).eq('id', true);
  if (error) return back(`?error=${encodeURIComponent(error.message)}`);
  done('?saved=texts#texts');
}

/** Change one planned email's subject or text, or put it back to the standard words (empty). */
export async function editMessage(form: FormData) {
  const admin = await getAdmin();
  if (!admin?.sb) return back('');
  const id = Number(form.get('id'));
  const subject = String(form.get('subject') ?? '').trim().slice(0, 150);
  const body = String(form.get('body') ?? '').trim().slice(0, 4000);
  const { error } = await admin.sb.from('scheduled_messages').update({ subject_override: subject || null, body_override: body || null, updated_at: new Date().toISOString() })
    .eq('id', id).in('status', ['planned', 'ready']);
  if (error) return back(`?error=${encodeURIComponent(error.message)}`);
  done('?saved=edited#upcoming');
}

export async function skipMessage(form: FormData) {
  const admin = await getAdmin();
  if (!admin?.sb) return back('');
  const { error } = await admin.sb.from('scheduled_messages').update({ status: 'skipped', error: `Skipped by ${admin.email}.`, updated_at: new Date().toISOString() })
    .eq('id', Number(form.get('id'))).in('status', ['planned', 'ready']);
  if (error) return back(`?error=${encodeURIComponent(error.message)}`);
  done('?saved=skipped#upcoming');
}

export async function resendMessage(form: FormData) {
  const admin = await getAdmin();
  if (!admin?.sb) return back('');
  const date = String(form.get('date') ?? '').trim();
  const time = String(form.get('time') ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) {
    return back('?error=' + encodeURIComponent('Choose a date and time in Africa/Lagos.'));
  }
  const local = new Date(`${date}T${time}:00+01:00`);
  if (!Number.isFinite(local.getTime()) || local.getTime() <= Date.now()) {
    return back('?error=' + encodeURIComponent('The resend time must be in the future.'));
  }
  const { error } = await admin.sb.from('scheduled_messages').update({
    due_date: date, send_at: time, status: 'planned', error: null, updated_at: new Date().toISOString(),
  }).eq('id', Number(form.get('id'))).eq('status', 'skipped');
  if (error) return back(`?error=${encodeURIComponent(error.message)}#upcoming`);
  done('?saved=unskipped#upcoming');
}

/**
 * "Send me a test now": today's automatic emails, each as a [TEST] copy to the executive who pressed it.
 * Nothing is recorded and nobody else gets anything. If nothing is due today, the next day that has
 * something (within 30 days) is used.
 */
export async function sendTestNow() {
  const admin = await getAdmin();
  const db = supabaseAdmin();
  if (!admin || admin.preview || !db) return back('?error=' + encodeURIComponent('Sign in first.'));
  if (!process.env.BREVO_API_KEY) return back('?error=' + encodeURIComponent('Brevo isn’t connected (BREVO_API_KEY).'));
  const today = lagosDayOf();
  const { data } = await db.from('scheduled_messages').select('due_date').in('status', ['planned', 'ready']).gte('due_date', today).lte('due_date', addDays(today, 30))
    .not('kind', 'in', '(custom,birthday_admin_digest)').order('due_date').limit(1);
  const day = data?.[0] ? String(data[0].due_date).slice(0, 10) : today;
  const r = await runDaily({ db, date: day, previewTo: [admin.email] });
  const sent = r.envelopes.filter((e) => e.granted > 0).length;
  if (r.errors.length) return back(`?error=${encodeURIComponent(r.errors[0])}`);
  done(sent ? `?tested=${sent}&day=${day}` : '?tested=0');
}

/**
 * "Plan now": works out the next 30 days and saves the plan, as the daily job does first thing. Never sends
 * anything and doesn't use the day's allowance. Uses the server key, like the daily job.
 */
export async function planNow() {
  const admin = await getAdmin();
  const db = supabaseAdmin();
  if (!admin || admin.preview || !db) return back('?error=' + encodeURIComponent('Sign in first.'));
  const r = await planOnly({ db, startedBy: admin.email });
  if (r.errors.length) return back(`?error=${encodeURIComponent(r.errors.join(' '))}#upcoming`);
  done(`?planned=${r.inPlan}&added=${r.added}#upcoming`);
}
