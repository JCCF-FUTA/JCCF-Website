import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SITE } from '@/lib/site';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { brevoSend, MAX_VERSIONS_PER_CALL } from './brevo-send';
import { lagosDay, newsletterConfig } from './config';
import { REASON_TEXT, type Reason } from './content';

export const unsubscribeUrl = (token: string) => `${SITE.url}/unsubscribe?t=${token}`;

type Claimed = { id: number; campaign_id: string; email: string; name: string | null; reason: Reason; unsubscribe_token: string | null };
export type QueueRun = { sent: number; batches: number; error?: string; left: number };

/** Emails left in today's allowance (Lagos date). */
export async function budgetLeft(db: SupabaseClient) {
  const { cap } = newsletterConfig();
  const { data } = await db.from('send_budget').select('sent').eq('day', lagosDay()).maybeSingle();
  const used = data?.sent ?? 0;
  return { cap, used, left: Math.max(0, cap - used) };
}

/**
 * Send queued newsletter emails, as many as today's allowance allows (NEWSLETTER_DAILY_CAP).
 * Called by "Send now" (first batch straight away), "Send next batch now", and the daily cron.
 * Each batch is claimed in the database first, so two runs at once never send the same email twice.
 */
export async function processNewsletterQueue({ maxBatches = 5 }: { maxBatches?: number } = {}): Promise<QueueRun> {
  const db = supabaseAdmin();
  if (!db) return { sent: 0, batches: 0, left: 0, error: 'Supabase isn’t connected.' };
  const { cap } = newsletterConfig();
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

    const { data: c } = await db.from('campaigns').select('subject, html_snapshot, text_snapshot, scheduled_at').eq('id', campaignId).maybeSingle();
    if (!c?.html_snapshot) {
      await db.rpc('newsletter_release', { p_ids: rows.map((r) => r.id), p_error: 'The frozen email is missing.' });
      error = 'A sending campaign has no frozen email.';
      break;
    }

    // Every recipient has a subscriber row (made when the campaign was queued); one without a token
    // was deleted since, so it isn't sent.
    const ok = rows.filter((r) => r.unsubscribe_token);
    const orphans = rows.filter((r) => !r.unsubscribe_token);
    if (orphans.length) {
      const ids = orphans.map((r) => r.id);
      await db.rpc('newsletter_release', { p_ids: ids, p_error: 'Removed from subscribers before sending' }); // gives the allowance back
      await db.from('campaign_recipients').update({ status: 'failed' }).in('id', ids);
    }
    if (!ok.length) { await finishIfDone(db, campaignId); continue; }

    const later = c.scheduled_at && Date.parse(c.scheduled_at) > Date.now() + 120_000 ? (c.scheduled_at as string) : undefined;
    const res = await brevoSend({
      scheduledAt: later,
      subject: c.subject,
      html: c.html_snapshot,
      text: c.text_snapshot ?? '',
      tags: [`campaign:${campaignId}`],
      versions: ok.map((r) => ({ email: r.email, name: r.name, params: { unsubscribe_url: unsubscribeUrl(r.unsubscribe_token!), reason: REASON_TEXT[r.reason] ?? REASON_TEXT.subscribed } })),
    });

    if (!res.ok) {
      await db.rpc('newsletter_release', { p_ids: ok.map((r) => r.id), p_error: res.error });
      await db.from('campaigns').update({ last_error: res.error }).eq('id', campaignId);
      error = res.error;
      break;
    }
    const ids = res.messageIds.length === ok.length ? res.messageIds : ok.map(() => null);
    await db.rpc('newsletter_mark_sent', { p_ids: ok.map((r) => r.id), p_message_ids: ids });
    if (later) await db.from('campaign_recipients').update({ sent_at: later }).in('id', ok.map((r) => r.id));
    await db.from('campaigns').update({ last_error: null }).eq('id', campaignId);
    sent += ok.length;
    await finishIfDone(db, campaignId);
  }

  const { left } = await budgetLeft(db);
  return { sent, batches, left, error };
}

/** Mark a campaign sent once nothing is queued or in flight. */
export async function finishIfDone(db: SupabaseClient, campaignId: string) {
  const { count } = await db.from('campaign_recipients').select('id', { count: 'exact', head: true })
    .eq('campaign_id', campaignId).in('status', ['queued', 'sending']);
  if (count === 0) {
    await db.from('campaigns').update({ status: 'sent', sent_finished_at: new Date().toISOString() }).eq('id', campaignId).eq('status', 'sending');
  }
}
