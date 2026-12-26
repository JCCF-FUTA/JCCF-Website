'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getSiteSettings } from '@/lib/data';
import { executiveAccounts } from '@/lib/email';
import { daysToSend, parseOneOffs, resolveAudience, type Tally } from '@/lib/newsletter/audience';
import { brevoSend } from '@/lib/newsletter/brevo-send';
import { docText, normaliseDraft, PRESIDENTS_LIST, REASON_TEXT, type Audience } from '@/lib/newsletter/content';
import { draftHash } from '@/lib/newsletter/hash';
import { greetablesByEmail } from '@/lib/newsletter/greetables';
import { hasGreetingName, tidyFirstName } from '@/lib/newsletter/greeting';
import { fillNames, hasNameToken, nameParams } from '@/lib/newsletter/personalise';
import { budgetLeft, finishIfDone, processNewsletterQueue } from '@/lib/newsletter/queue';
import { renderCampaign } from '@/lib/newsletter/render';
import { lagosToUtc, lagosToday, scheduleProblem } from '@/lib/newsletter/schedule';
import { SITE } from '@/lib/site';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { getAdmin } from '../guard';

type Fail = { ok: false; error: string };
const NO_DB: Fail = { ok: false, error: 'Connect Supabase and run migration 0003 first.' };
const SIGNED_OUT: Fail = { ok: false, error: 'You were signed out. Sign in again in another tab, then try again.' };

function refresh(id?: string) {
  revalidatePath('/backoffice/newsletters');
  if (id) revalidatePath(`/backoffice/newsletters/${id}`);
}

const reasonFor = (a: Audience) => (a.subscribers ? REASON_TEXT.subscribed
  : a.contactLists.some((c) => c.slug === PRESIDENTS_LIST) ? REASON_TEXT.president
  : a.lists.length || a.contactLists.length ? REASON_TEXT.imported : REASON_TEXT.direct);

/** unnamed: people we have no name for (a [First name] greets them as “friend”). removed: who was left out and why. */
export type AudienceInfo = { ok: true; count: number; removed: Tally; unnamed: number; invalid: string[]; tooMany: boolean; cap: number; left: number; days: number } | Fail;

/** Live recipient count for the audience picker and the confirm dialog. Nothing is changed. */
export async function audienceInfo(audience: Audience): Promise<AudienceInfo> {
  const admin = await getAdmin();
  if (!admin) return SIGNED_OUT;
  const db = supabaseAdmin();
  if (!admin.sb || !db) return NO_DB;
  try {
    const a = normaliseDraft({ audience }).audience;
    const removed: Tally = { duplicates: 0, unsubscribed: 0, bounced: 0 };
    const people = await resolveAudience(admin.sb, a, { tally: removed });
    const { invalid, tooMany } = parseOneOffs(audience.emails);
    const { cap, left } = await budgetLeft(db);
    const greet = await greetablesByEmail(db, people.map((p) => p.email)).catch(() => new Map());
    const unnamed = people.filter((p) => !hasGreetingName(greet.get(p.email.toLowerCase()) ?? { full_name: p.name })).length;
    return { ok: true, count: people.length, removed, unnamed, invalid, tooMany, cap, left, days: daysToSend(people.length, cap, left) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** skipped: rows in public.executives that aren't real addresses (fix them in Supabase). */
export type TestResult = { ok: true; to: string[]; skipped: string[] } | Fail;

/**
 * Send the current version to every backoffice account (public.executives), subject prefixed [TEST].
 * Optional: the editor says whether this exact version was tested, but sending doesn't require it.
 */
export async function sendTest(id: string): Promise<TestResult> {
  const admin = await getAdmin();
  if (!admin) return SIGNED_OUT;
  const db = supabaseAdmin();
  if (!db) return NO_DB;
  const { data: c, error } = await db.from('campaigns').select('*').eq('id', id).in('status', ['draft', 'test_sent']).maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!c) return { ok: false, error: 'This message has already been sent.' };
  const d = normaliseDraft(c);
  if (!d.subject.trim()) return { ok: false, error: 'Write a subject first.' };

  const { valid: to, invalid: skipped } = await executiveAccounts();
  if (!to.length) return { ok: false, error: skipped.length ? `No valid addresses in public.executives (found: ${skipped.join(', ')}).` : 'No backoffice accounts found in public.executives to send the test to.' };
  const { cap } = await budgetLeft(db);
  const { data: room } = await db.rpc('newsletter_use_budget', { p_cap: cap, p_n: to.length });
  if (room !== true) return { ok: false, error: `Today’s allowance of ${cap} emails is used up. Try again tomorrow.` };

  const { socials } = await getSiteSettings();
  const { html, text } = await renderCampaign(d, { socials });
  // Executives who are also subscribers or contacts get their own greeting in the test; the rest see “friend”.
  const greet = await greetablesByEmail(db, to).catch(() => new Map());
  const res = await brevoSend({
    subject: `[TEST] ${d.subject}`,
    html,
    text,
    templateKey: `campaign-test:${d.template}:${id}`,
    tags: [`campaign:${id}`, 'test'],
    versions: to.map((email) => {
      const name = greet.get(email.toLowerCase()) ?? null;
      const firstName = tidyFirstName(name?.first_name) ?? 'Friend';
      const manageUrl = `${SITE.url}/unsubscribe?t=test`;
      return {
        email,
        params: {
          ...nameParams({ ...name, first_name: firstName, greeting_name: null, title: null }),
          first_name: firstName,
          greeting: `Dear ${firstName},`,
          manage_url: manageUrl,
          unsubscribe_url: `${manageUrl}#everything`,
          reason: reasonFor(d.audience),
        },
        ...(hasNameToken(d.subject) ? { subject: `[TEST] ${fillNames(d.subject, { ...name, first_name: firstName, greeting_name: null, title: null })}` } : {}),
      };
    }),
  });
  if (!res.ok) {
    await db.rpc('newsletter_use_budget', { p_cap: cap, p_n: -to.length }); // give the allowance back
    return { ok: false, error: res.error };
  }
  await db.from('campaigns').update({ status: 'test_sent', test_hash: draftHash(d), tested_at: new Date().toISOString() }).eq('id', id);
  refresh(id);
  return { ok: true, to, skipped };
}

export type SendResult = { ok: true; total: number; sent: number; left: number; scheduled?: string; error?: string } | Fail;

/**
 * Send for real, now or at a set time (Lagos). Freezes the email (html_snapshot/text_snapshot) and queues
 * every recipient. "Now" sends the first batch straight away; the daily cron (and "Send next batch now")
 * sends the rest within the cap. A schedule waits as 'scheduled' until its day (lib/newsletter/schedule.ts).
 */
export async function sendNow(id: string, typedCount: number, schedule?: { date: string; time: string }): Promise<SendResult> {
  const admin = await getAdmin();
  if (!admin) return SIGNED_OUT;
  const db = supabaseAdmin();
  if (!db) return NO_DB;
  if (schedule) {
    const problem = scheduleProblem(schedule.date, schedule.time);
    if (problem) return { ok: false, error: problem };
  }
  const at = schedule ? lagosToUtc(schedule.date, schedule.time)!.toISOString() : null;
  const { data: c, error } = await db.from('campaigns').select('*').eq('id', id).maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!c || !['draft', 'test_sent'].includes(c.status)) return { ok: false, error: 'This message has already been sent.' };
  const d = normaliseDraft(c);
  if (!d.subject.trim()) return { ok: false, error: 'Write a subject first.' };
  if (!docText(d.content.doc).trim() && d.template !== 'announcement') return { ok: false, error: 'The message is empty.' };

  let people;
  try {
    people = await resolveAudience(db, d.audience, { commit: true, createdBy: admin.email });
  } catch (e) {
    return { ok: false, error: `Couldn’t build the recipient list: ${(e as Error).message}` };
  }
  if (!people.length) return { ok: false, error: 'Nobody to send to. Under “Who gets it”, tick a list or add addresses.' };
  if (typedCount !== people.length) return { ok: false, error: `The list now has ${people.length} people. Type ${people.length} to confirm.` };

  const { socials } = await getSiteSettings();
  const { html, text } = await renderCampaign(d, { socials, date: at ? new Date(at) : new Date() });

  // Queue everyone first. The queue only sends for campaigns marked 'sending', so nothing goes out yet.
  for (let i = 0; i < people.length; i += 500) {
    const { error: e } = await db.from('campaign_recipients').upsert(
      people.slice(i, i + 500).map((p) => ({ campaign_id: id, email: p.email, name: p.name, subscriber_id: p.subscriber_id, reason: p.reason })),
      { onConflict: 'campaign_id,email', ignoreDuplicates: true },
    );
    if (e) return { ok: false, error: `Couldn’t queue the recipients: ${e.message}` };
  }
  // Only one click wins: the update matches only while the campaign is still a draft (tested or not).
  const { data: started } = await db.from('campaigns').update({
    status: at ? 'scheduled' : 'sending', scheduled_at: at, html_snapshot: html, text_snapshot: text, total_recipients: people.length,
    sent_started_at: at ? null : new Date().toISOString(), last_error: null,
  }).eq('id', id).in('status', ['draft', 'test_sent']).select('id');
  if (!started?.length) return { ok: false, error: 'This message is already sending.' };

  // Now, or a schedule for later today: hand the first batch over straight away (Brevo holds a scheduled one).
  if (!at || schedule!.date === lagosToday()) {
    const run = await processNewsletterQueue({ maxBatches: 6 });
    refresh(id);
    return { ok: true, total: people.length, sent: run.sent, left: run.left, scheduled: at ?? undefined, error: run.error };
  }
  refresh(id);
  return { ok: true, total: people.length, sent: 0, left: 0, scheduled: at };
}

/** "Send next batch now": same as the daily run, within today's allowance. */
export async function sendNextBatch(id: string) {
  const admin = await getAdmin();
  if (!admin) return;
  const run = await processNewsletterQueue({ maxBatches: 6 });
  if (run.error) console.error('[newsletter] manual batch:', run.error);
  refresh(id);
}

/** Stop a sending or scheduled campaign: everyone still queued is cancelled. Sent emails stay sent. */
export async function cancelCampaign(id: string) {
  const admin = await getAdmin();
  const db = supabaseAdmin();
  if (!admin || !db) return;
  const { error: campaignError } = await db.from('campaigns')
    .update({ status: 'cancelled', sent_finished_at: new Date().toISOString() })
    .eq('id', id).in('status', ['sending', 'scheduled']);
  if (campaignError) return backToCampaign(id, campaignError.message);
  const { error: recipientError } = await db.from('campaign_recipients')
    .update({ status: 'cancelled' }).eq('campaign_id', id).eq('status', 'queued');
  if (recipientError) return backToCampaign(id, recipientError.message);
  await finishIfDone(db, id);
  refresh(id);
}

const backToCampaign = (id: string, error: string): never => redirect(`/backoffice/newsletters/${id}?error=${encodeURIComponent(error)}`);
