import 'server-only';
import { Resend } from 'resend';
import { isEmail } from './api';
import { brevoSend } from './newsletter/brevo-send';
import { fillMergeTags, remainingMergeTags } from './email-templates/merge-tags';
import { sendingAllowance } from './newsletter/allowance';
import { supabaseAdmin } from './supabase/admin';

/**
 * THE way the site sends a one-off email (alerts to the executives, thank-you notes, the birthday digest):
 * Resend first; Brevo as the backup when Resend's free limit (100 a day, 3,000 a month) is reached or it
 * fails three times (the first try and two retries). A Brevo backup email counts against the daily
 * newsletter allowance like any other.
 *
 * Logged in notification_log: the kind, the service and whether it went. Never the address, subject or
 * text (a subject can carry a sender's name). The rules on WHAT an email may say live with the callers:
 * prayer requests are never emailed; counselling and report alerts carry the sender's name only.
 */
export type Notification = { kind: string; to: string[]; subject: string; text: string; html?: string; replyTo?: string; recipientIds?: string[] };
export type NotifyResult = { ok: boolean; provider: 'resend' | 'brevo' | null; error?: string };

export const RESEND_DAILY = () => Math.max(1, Number(process.env.RESEND_DAILY_LIMIT) || 100);
export const RESEND_MONTHLY = () => Math.max(1, Number(process.env.RESEND_MONTHLY_LIMIT) || 3000);

let client: Resend | null = null;
let clientKey = '';
function resend() {
  const key = process.env.RESEND_API_KEY;
  if (!key || !process.env.RESEND_FROM) return null;
  if (!client || clientKey !== key) { client = new Resend(key); clientKey = key; }
  return client;
}

const utcDay = (d = new Date()) => d.toISOString().slice(0, 10);
/** A date column as YYYY-MM-DD (PostgREST gives a string; a direct Postgres driver a Date). */
export const dayOf = (v: string | Date) => (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10);

/** What Resend has sent today and this month (UTC), and whether either limit is reached. */
export async function resendUsage(now = new Date()) {
  const db = supabaseAdmin();
  const day = utcDay(now);
  const empty = { today: 0, month: 0, dailyLimit: RESEND_DAILY(), monthlyLimit: RESEND_MONTHLY(), full: false, why: '' };
  if (!db) return empty;
  const { data, error } = await db.from('resend_usage').select('day, sent, day_full, month_full').gte('day', `${day.slice(0, 7)}-01`).lte('day', day);
  if (error || !data) return empty;
  const rows = data as { day: string | Date; sent: number; day_full: boolean; month_full: boolean }[];
  const todayRow = rows.find((r) => dayOf(r.day) === day);
  const today = todayRow?.sent ?? 0;
  const month = rows.reduce((n, r) => n + (r.sent ?? 0), 0);
  const dayFull = !!todayRow?.day_full || today >= empty.dailyLimit;
  const monthFull = rows.some((r) => r.month_full) || month >= empty.monthlyLimit;
  return { ...empty, today, month, full: dayFull || monthFull, why: monthFull ? 'this month’s limit' : dayFull ? 'today’s limit' : '' };
}

async function log(kind: string, provider: NotifyResult['provider'], ok: boolean) {
  const db = supabaseAdmin();
  if (!db) return;
  await db.from('notification_log').insert({ kind: kind.slice(0, 60), provider, status: ok ? 'sent' : 'failed' });
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const textToHtml = (t: string) => `<!doctype html><html lang="en"><body style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#1f1a1a">${esc(t).replace(/\n/g, '<br>')}</body></html>`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Resend's answer, sorted: sent, a limit reached (go to Brevo now), or another failure (retry). */
type Try = { ok: true } | { ok: false; limit: 'day' | 'month' | null; error: string };

async function tryResend(r: Resend, n: Notification, to: string[]): Promise<Try> {
  try {
    const { error } = await r.emails.send({
      from: process.env.RESEND_FROM!,
      to,
      subject: n.subject,
      text: n.text,
      ...(n.html && { html: n.html }),
      ...(n.replyTo && { replyTo: n.replyTo }),
    });
    if (!error) return { ok: true };
    const name = String((error as { name?: string }).name ?? 'error');
    return { ok: false, limit: name === 'daily_quota_exceeded' ? 'day' : name === 'monthly_quota_exceeded' ? 'month' : null, error: name };
  } catch (e) {
    return { ok: false, limit: null, error: e instanceof Error ? e.name : 'error' };
  }
}

export async function sendNotification(n: Notification, { retryDelayMs = 800 }: { retryDelayMs?: number } = {}): Promise<NotifyResult> {
  const to = [...new Set(n.to.map((e) => e.trim()).filter(isEmail))];
  if (!to.length) {
    console.error(`[notify] ${n.kind} not sent: no address to send it to`);
    await log(n.kind, null, false);
    return { ok: false, provider: null, error: 'No address to send it to.' };
  }
  const message = {
    ...n,
    subject: fillMergeTags(n.subject, { first_name: 'Friend' }),
    text: fillMergeTags(n.text, { first_name: 'Friend' }),
    html: n.html ? fillMergeTags(n.html, { first_name: 'Friend' }) : undefined,
  };
  const tags = remainingMergeTags(message.subject, message.text, message.html ?? '');
  if (tags.length) {
    const ids = [...new Set(n.recipientIds ?? [])];
    const error = `Template ${n.kind} has unfilled merge tag(s): ${tags.map((tag) => `{{${tag}}}`).join(', ')}.${ids.length ? ` Recipient ID(s): ${ids.join(', ')}.` : ''}`;
    console.error(`[notify] blocked ${error}`);
    await log(n.kind, null, false);
    return { ok: false, provider: null, error };
  }
  const db = supabaseAdmin();
  let why = '';

  const r = resend();
  const usage = r ? await resendUsage() : null;
  if (r && usage && !usage.full) {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt) await sleep(retryDelayMs * attempt);
      const res = await tryResend(r, message, to);
      if (res.ok) {
        await db?.rpc('resend_usage_add', { p_n: to.length });
        await log(n.kind, 'resend', true);
        return { ok: true, provider: 'resend' };
      }
      why = res.error;
      if (res.limit) {
        await db?.rpc('resend_usage_add', { p_n: 0, p_day_full: res.limit === 'day', p_month_full: res.limit === 'month' });
        break;
      }
    }
  } else {
    why = !r ? 'Resend isn’t set up' : `Resend reached ${usage?.why}`;
  }

  // Brevo backup: one copy per person, from today's allowance.
  if (process.env.BREVO_API_KEY && db) {
    const { limit: cap } = await sendingAllowance(db);
    const { data: room } = await db.rpc('newsletter_use_budget', { p_cap: cap, p_n: to.length });
    if (room === true) {
      const res = await brevoSend({
        subject: message.subject, html: message.html ?? textToHtml(message.text), text: message.text,
        versions: to.map((email, index) => ({
          email, params: {}, ...(n.recipientIds?.[index] ? { recipientId: n.recipientIds[index] } : {}),
        })),
        tags: [`notification:${n.kind}`.slice(0, 60)],
        ...(n.replyTo ? { replyTo: n.replyTo } : {}),
        templateKey: n.kind,
      });
      if (res.ok) {
        await log(n.kind, 'brevo', true);
        return { ok: true, provider: 'brevo' };
      }
      await db.rpc('newsletter_release_budget', { p_n: to.length });
      why = `${why}; Brevo: ${res.error.slice(0, 120)}`;
    } else {
      why = `${why}; Brevo: today’s limit is used up`;
    }
  }
  console.error(`[notify] ${n.kind} not sent (${why})`);
  await log(n.kind, null, false);
  return { ok: false, provider: null, error: why };
}
