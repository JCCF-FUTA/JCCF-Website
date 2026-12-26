import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SITE } from '@/lib/site';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { isEmail } from '@/lib/api';
import { brevoSend, MAX_VERSIONS_PER_CALL, type Version } from './brevo-send';
import { sendingAllowance } from './allowance';
import { lagosDay } from './config';
import { REASON_TEXT, type Reason } from './content';
import { greetablesByEmail } from './greetables';
import { tidyFirstName } from './greeting';
import { fillNames, hasNameToken, nameParams } from './personalise';

export const unsubscribeUrl = (token: string) => `${SITE.url}/unsubscribe?t=${token}`;

type Claimed = { id: number; campaign_id: string; email: string; name: string | null; reason: Reason; unsubscribe_token: string | null };
export type QueueRun = { sent: number; batches: number; error?: string; left: number };

/** Emails left in today's allowance (Lagos date). `cap` is the day's real limit (allowance.ts). */
export async function budgetLeft(db: SupabaseClient) {
  const a = await sendingAllowance(db);
  return { cap: a.limit, used: a.used, left: a.left };
}

/**
 * Send queued newsletter emails, as many as today's allowance allows (NEWSLETTER_DAILY_CAP).
 * Called by "Send now" (first batch straight away), "Send next batch now", and the daily cron.
 * Each batch is claimed in the database first, so two runs at once never send the same email twice.
 */
export async function processNewsletterQueue({ maxBatches = 5, reserve = 0 }: { maxBatches?: number; reserve?: number } = {}): Promise<QueueRun> {
  const db = supabaseAdmin();
  if (!db) return { sent: 0, batches: 0, left: 0, error: 'Supabase isn’t connected.' };
  // The daily job keeps `reserve` free for alerts that fall back to Brevo (newsletters come last).
  const cap = Math.max(0, (await sendingAllowance(db)).limit - reserve);
  let sent = 0;
  let batches = 0;
  let error: string | undefined;

  // Scheduled campaigns due today (Lagos) start now. Emails for a later time today are handed to Brevo
  // with that time (scheduledAt), so they go out on time even though this only runs once a morning.
  const endOfToday = new Date(`${lagosDay()}T23:59:59+01:00`).toISOString();
  const { data: due } = await db.from('campaigns').select('id, scheduled_at').eq('status', 'scheduled').lte('scheduled_at', endOfToday);
  for (const d of due ?? []) {
    await db.from('campaigns').update({ status: 'sending', sent_started_at: d.scheduled_at }).eq('id', d.id).eq('status', 'scheduled');
  }

  for (; batches < maxBatches; batches++) {
    const { data, error: claimError } = await db.rpc('newsletter_claim_batch', { p_cap: cap, p_max: MAX_VERSIONS_PER_CALL });
    if (claimError) { error = claimError.message; break; }
    const rows = (data ?? []) as Claimed[];
    if (!rows.length) break;
    const campaignId = rows[0].campaign_id;

    const { data: c, error: campaignReadError } = await db.from('campaigns')
      .select('status, template, subject, html_snapshot, text_snapshot, scheduled_at')
      .eq('id', campaignId).maybeSingle();
    if (campaignReadError) {
      await db.rpc('newsletter_release', { p_ids: rows.map((r) => r.id), p_error: 'Campaign status could not be verified.' });
      error = `Campaign status could not be verified: ${campaignReadError.message}`;
      break;
    }
    if (!c || c.status !== 'sending') {
      const why = `Campaign status is ${c?.status ?? 'missing'}; the sender stopped.`;
      const recipientStatus = c?.status === 'failed' ? 'failed' : 'cancelled';
      await db.rpc('newsletter_release', { p_ids: rows.map((r) => r.id), p_error: why });
      await db.from('campaign_recipients').update({ status: recipientStatus, error: why })
        .eq('campaign_id', campaignId).in('id', rows.map((r) => r.id)).eq('status', 'queued');
      if (c) await db.from('campaigns').update({ sent_finished_at: new Date().toISOString() })
        .eq('id', campaignId).eq('status', c.status);
      error = why;
      break;
    }
    if (!c?.html_snapshot) {
      await db.rpc('newsletter_release', { p_ids: rows.map((r) => r.id), p_error: 'The frozen email is missing.' });
      error = 'A sending campaign has no frozen email.';
      break;
    }

    // Every recipient has a subscriber row (made when the campaign was queued); one without a token
    // was deleted since, so it isn't sent. An address Brevo would refuse is failed here, not sent:
    // one bad address makes Brevo refuse the whole batch.
    const orphans = rows.filter((r) => !r.unsubscribe_token);
    const invalid = rows.filter((r) => r.unsubscribe_token && !isEmail(r.email));
    const ok = rows.filter((r) => r.unsubscribe_token && isEmail(r.email));
    await failRows(db, orphans.map((r) => r.id), 'Removed from subscribers before sending');
    await failRows(db, invalid.map((r) => r.id), 'Not a valid email address');
    if (!ok.length) { await finishIfDone(db, campaignId); continue; }

    // The campaign greeting uses only a confirmed first-name value; otherwise it says "Friend".
    const greet = await greetablesByEmail(db, ok.map((r) => r.email)).catch(() => new Map());
    const who = (r: Claimed) => greet.get(r.email.toLowerCase()) ?? { full_name: r.name };
    const later = c.scheduled_at && Date.parse(c.scheduled_at) > Date.now() + 120_000 ? (c.scheduled_at as string) : undefined;
    const res = await sendSplitting({
      scheduledAt: later,
      subject: c.subject,
      html: c.html_snapshot,
      text: c.text_snapshot ?? '',
      templateKey: `${c.template || 'campaign'}:${campaignId}`,
      tags: [`campaign:${campaignId}`],
    }, ok, (r) => {
      const confirmedFirstName = tidyFirstName(who(r).first_name) ?? 'Friend';
      const manageUrl = unsubscribeUrl(r.unsubscribe_token!);
      const params = {
        ...nameParams({ ...who(r), first_name: confirmedFirstName, greeting_name: null, title: null }),
        first_name: confirmedFirstName,
        greeting: `Dear ${confirmedFirstName},`,
        manage_url: manageUrl,
        unsubscribe_url: `${manageUrl}#everything`,
        reason: REASON_TEXT[r.reason] ?? REASON_TEXT.subscribed,
      };
      return {
        email: r.email,
        name: r.name,
        recipientId: String(r.id),
        params,
        ...(hasNameToken(c.subject) ? { subject: fillNames(c.subject, { ...who(r), first_name: confirmedFirstName, greeting_name: null, title: null }) } : {}),
      };
    }, async () => {
      const { data: current, error: statusError } = await db.from('campaigns').select('status').eq('id', campaignId).maybeSingle();
      if (statusError) return { allowed: false, stopStatus: null, error: `Campaign status could not be verified: ${statusError.message}` };
      if (current?.status === 'sending') return { allowed: true };
      return { allowed: false, stopStatus: current?.status ?? null, error: `Campaign status is ${current?.status ?? 'missing'}; the sender stopped.` };
    });

    if (res.sent.length) {
      await db.rpc('newsletter_mark_sent', { p_ids: res.sent.map((x) => x.row.id), p_message_ids: res.sent.map((x) => x.id) });
      if (later) await db.from('campaign_recipients').update({ sent_at: later }).in('id', res.sent.map((x) => x.row.id));
      sent += res.sent.length;
    }
    if (res.stopped) {
      const stoppedIds = res.failed.map((r) => r.id);
      await db.rpc('newsletter_release', { p_ids: stoppedIds, p_error: res.error ?? 'Campaign stopped.' });
      if (res.stopStatus) {
        const recipientStatus = res.stopStatus === 'failed' ? 'failed' : 'cancelled';
        await db.from('campaign_recipients').update({ status: recipientStatus, error: res.error ?? 'Campaign stopped.' })
          .eq('campaign_id', campaignId).in('id', stoppedIds).eq('status', 'queued');
        await db.from('campaigns').update({ sent_finished_at: new Date().toISOString() })
          .eq('id', campaignId).eq('status', res.stopStatus);
      } else {
        await db.from('campaigns').update({ last_error: res.error }).eq('id', campaignId);
      }
      error = res.error;
      break;
    }
    await failRows(db, res.refused.map((r) => r.id), 'Brevo refused this address');
    if (res.failed.length) {
      if (res.error && /has unfilled merge tag\(s\)/i.test(res.error)) {
        await failRows(db, res.failed.map((r) => r.id), res.error);
        await db.from('campaigns').update({
          status: 'failed',
          last_error: res.error,
          sent_finished_at: new Date().toISOString(),
        }).eq('id', campaignId).eq('status', 'sending');
        await db.from('campaign_recipients').update({ status: 'failed', error: res.error })
          .eq('campaign_id', campaignId).eq('status', 'queued');
      } else {
        await db.rpc('newsletter_release', { p_ids: res.failed.map((r) => r.id), p_error: res.error });
      }
      await db.from('campaigns').update({ last_error: res.error }).eq('id', campaignId);
      error = res.error;
      break;
    }
    await db.from('campaigns').update({ last_error: null }).eq('id', campaignId);
    await finishIfDone(db, campaignId);
  }

  const { left } = await budgetLeft(db);
  return { sent, batches, left, error };
}

/** Rows that won't be sent: give the allowance back, then mark them failed with the reason. */
async function failRows(db: SupabaseClient, ids: number[], why: string) {
  if (!ids.length) return;
  await db.rpc('newsletter_release', { p_ids: ids, p_error: why });
  await db.from('campaign_recipients').update({ status: 'failed', error: why }).in('id', ids);
}

const REFUSED_ADDRESS = /not valid in to|invalid email|email is not valid/i;
type Gate = { allowed: true } | { allowed: false; stopStatus: string | null; error: string };
type Split = {
  sent: { row: Claimed; id: string | null }[];
  refused: Claimed[];
  failed: Claimed[];
  error?: string;
  stopped?: boolean;
  stopStatus?: string | null;
};

/**
 * Send a batch. If Brevo refuses it over an address, send each half separately until the address
 * (or addresses) it refuses are found, so everyone else still gets the email.
 */
export async function sendSplitting(
  base: Omit<Parameters<typeof brevoSend>[0], 'versions'>,
  rows: Claimed[],
  version: (r: Claimed) => Version,
  checkStatus: () => Promise<Gate>,
): Promise<Split> {
  const gate = await checkStatus();
  if (!gate.allowed) return { sent: [], refused: [], failed: rows, error: gate.error, stopped: true, stopStatus: gate.stopStatus };
  const res = await brevoSend({ ...base, versions: rows.map(version) });
  if (res.ok) {
    const ids = res.messageIds.length === rows.length ? res.messageIds : rows.map(() => null);
    return { sent: rows.map((row, i) => ({ row, id: ids[i] })), refused: [], failed: [] };
  }
  if (res.retryable || !REFUSED_ADDRESS.test(res.error)) return { sent: [], refused: [], failed: rows, error: res.error };
  if (rows.length === 1) return { sent: [], refused: rows, failed: [] };
  const mid = Math.ceil(rows.length / 2);
  const a = await sendSplitting(base, rows.slice(0, mid), version, checkStatus);
  if (a.stopped) {
    return {
      sent: a.sent, refused: a.refused, failed: [...a.failed, ...rows.slice(mid)],
      error: a.error, stopped: true, stopStatus: a.stopStatus,
    };
  }
  const b = a.failed.length
    ? { sent: [], refused: [], failed: rows.slice(mid), error: a.error }
    : await sendSplitting(base, rows.slice(mid), version, checkStatus);
  return {
    sent: [...a.sent, ...b.sent], refused: [...a.refused, ...b.refused], failed: [...a.failed, ...b.failed],
    error: a.error ?? b.error, ...(b.stopped ? { stopped: true, stopStatus: b.stopStatus } : {}),
  };
}

/** Mark a campaign sent once nothing is queued or in flight. */
export async function finishIfDone(db: SupabaseClient, campaignId: string) {
  const { count } = await db.from('campaign_recipients').select('id', { count: 'exact', head: true })
    .eq('campaign_id', campaignId).in('status', ['queued', 'sending']);
  if (count === 0) {
    await db.from('campaigns').update({ status: 'sent', sent_finished_at: new Date().toISOString() }).eq('id', campaignId).eq('status', 'sending');
  }
}
