import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { purgeExpired } from '@/lib/lists/delete';
import { isEmptyDraft } from '@/lib/newsletter/drafts';
import { processNewsletterQueue } from '@/lib/newsletter/queue';
import { watchStep } from '@/lib/opportunities/digest';
import { scholarshipsStep } from '@/lib/scholarships/run';
import { BACKUP_RESERVE } from './config';
import { runDaily } from './dispatch';
import { finishRun, startRun } from './runs';
import type { AutoProgramme } from './types';

/**
 * THE daily job (vercel.json, `0 5 * * *`: between 6 and 7 AM Lagos; AUTOMATIONS.md), run by
 * /api/cron/daily after it has checked CRON_SECRET:
 * 1. the automatic emails (lib/automations/dispatch.ts), which also runs the newsletter queue and starts
 *    "Send later" messages within the day's limit;
 * 2. keeps the free Supabase project from pausing;
 * 3. empties Recently deleted of contacts deleted more than 30 days ago;
 * 4. scholarships: expires closed opportunities, checks up to 5 sources for new ones, and on the 1st and
 *    15th reminds the executives which watchlist scholarships usually open this month (lib/scholarships/run.ts);
 * 5. the "is it open?" watcher: up to 15 sponsor pages, then one digest to the executives if anything
 *    opened, changed or needs checking by hand (lib/opportunities/).
 * Every run is logged in dispatcher_runs (migration 0013) with its counts or its error in plain words, so
 * the backoffice can show when it last ran. Errors are caught, logged and returned: never swallowed.
 * The result has counts only: never names, addresses or subjects.
 */
export async function dailyJob({ db, now = new Date(), programmes, fetchImpl }: { db: SupabaseClient; now?: Date; programmes?: AutoProgramme[]; fetchImpl?: typeof fetch }) {
  const jobStarted = Date.now();
  const runId = await startRun(db, 'daily');
  const errors: string[] = [];
  try {
    // Keep-alive: one tiny query a day keeps the free project awake.
    const { error: pingError } = await db.from('newsletter_subscribers').select('id', { count: 'exact', head: true });
    if (pingError) errors.push(`The database didn’t answer: ${pingError.message}`);

    const auto = await runDaily({ db, now, programmes });
    errors.push(...auto.errors);
    // If the automatic emails couldn't run (a migration not run yet, or an error), newsletters still go.
    const run = auto.newsletter ?? (process.env.BREVO_API_KEY ? await processNewsletterQueue({ maxBatches: 8, reserve: BACKUP_RESERVE }) : { sent: 0, batches: 0, left: 0, error: undefined });
    if (run.error) errors.push(`Newsletters: ${run.error}`);

    const purge = await purgeExpired(db).catch((e: Error) => ({ error: e.message }));
    if ('error' in purge) errors.push(`Clean-up of deleted contacts: ${purge.error}`);
    const testimoniesPurged = await purgeTestimonies(db, now);
    const emptyDrafts = await tidyEmptyDrafts(db, now);

    const scholarships = await scholarshipsStep(db, now, fetchImpl);
    errors.push(...scholarships.errors);

    // The watcher gets what's left of the minute (each check it starts can take up to 8 seconds more).
    const watch = await watchStep(db, now, fetchImpl, Math.max(5_000, 40_000 - (Date.now() - jobStarted)));
    errors.push(...watch.errors);

    const count = (s: string) => auto.outcomes.filter((o) => o.status === s).length;
    const sent = auto.outcomes.reduce((n, o) => n + o.sent, 0);
    const dropped = auto.outcomes.reduce((n, o) => n + o.dropped, 0);
    const testCopies = auto.test ? auto.envelopes.filter((e) => e.granted > 0).length : 0;
    const result = {
      ok: !errors.length,
      automatic: { day: auto.day, testMode: auto.test, paused: auto.paused, planned: auto.planned, sent: count('sent'), dropped: count('dropped'), skipped: count('skipped'), failed: count('failed'), emails: sent, testCopies },
      newsletters: { sent: run.sent, batches: run.batches, leftToday: run.left },
      purged: 'error' in purge ? null : purge,
      scholarships: { expired: scholarships.expired, sourcesChecked: scholarships.checked, newSuggestions: scholarships.found, watchlistReminders: scholarships.nudged },
      watch: { checked: watch.checked, opened: watch.opened, changed: watch.changed, byHand: watch.byHand, leftForTomorrow: watch.left, emailed: watch.emailed },
      errors,
      at: new Date().toISOString(),
    };
    await finishRun(db, runId, {
      planned: auto.planned, sent, dropped, error: errors.join(' · ') || null,
      details: {
        testMode: auto.test, paused: auto.paused, testCopies, newsletters: run.sent, skipped: count('skipped'), failed: count('failed'), testimoniesPurged, emptyDrafts,
        scholarships: { expired: scholarships.expired, sourcesChecked: scholarships.checked, newSuggestions: scholarships.found, watchlistReminders: scholarships.nudged, results: scholarships.results },
        watch: { checked: watch.checked, opened: watch.opened, changed: watch.changed, byHand: watch.byHand, leftForTomorrow: watch.left, emailed: watch.emailed },
      },
    });
    for (const e of errors) console.error('[cron/daily]', e);
    return result;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    errors.push(message);
    console.error('[cron/daily]', message);
    await finishRun(db, runId, { planned: 0, sent: 0, dropped: 0, error: errors.join(' · ') });
    return { ok: false, errors, at: new Date().toISOString() };
  }
}

/**
 * Testimonies moved to Recently deleted more than 30 days ago are removed for good (like contacts), with
 * one line in the change history. Before migration 0016 there is nothing to do.
 */
async function purgeTestimonies(db: SupabaseClient, now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - 30 * 86_400_000).toISOString();
  const { data, error } = await db.from('testimonies').delete().not('deleted_at', 'is', null).lte('deleted_at', cutoff).select('id');
  if (error || !data?.length) return 0;
  await db.from('audit_log').insert({ actor: 'daily clean-up', action: 'deleted permanently', area: 'testimonies', summary: `Removed ${data.length} testimon${data.length === 1 ? 'y' : 'ies'} that had been in Recently deleted for 30 days` });
  return data.length;
}

/**
 * Drafts with no subject and no message, untouched for 24 hours, are soft-deleted (Recently deleted, 30
 * days to restore). "New message" no longer saves an empty draft, so these are older leftovers.
 * Before migration 0019 there is nothing to do.
 */
export async function tidyEmptyDrafts(db: SupabaseClient, now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - 86_400_000).toISOString();
  const { data, error } = await db.from('campaigns').select('id, subject, content').in('status', ['draft', 'test_sent']).neq('template', 'automatic')
    .is('deleted_at', null).lt('updated_at', cutoff).limit(200);
  if (error || !data?.length) return 0;
  const ids = (data as { id: string; subject: string | null; content: unknown }[]).filter(isEmptyDraft).map((d) => d.id);
  if (!ids.length) return 0;
  const { data: done } = await db.from('campaigns').update({ deleted_at: now.toISOString(), deleted_by: 'daily clean-up' }).in('id', ids).is('deleted_at', null).select('id');
  return done?.length ?? 0;
}
