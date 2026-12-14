import { NextResponse } from 'next/server';
import { runDaily } from '@/lib/automations/dispatch';
import { BACKUP_RESERVE } from '@/lib/automations/config';
import { purgeExpired } from '@/lib/lists/delete';
import { processNewsletterQueue } from '@/lib/newsletter/queue';
import { supabaseAdmin } from '@/lib/supabase/admin';

// Plans the day, renders and hands the emails to Brevo, then the newsletter queue: give it time.
export const maxDuration = 60;

/**
 * THE daily job (vercel.json, `0 5 * * *`: between 6 and 7 AM Lagos; AUTOMATIONS.md):
 * 1. the automatic emails (lib/automations/dispatch.ts), which also runs the newsletter queue and starts
 *    "Send later" messages within the day's limit;
 * 2. keeps the free Supabase project from pausing;
 * 3. empties Recently deleted of contacts deleted more than 30 days ago (with their photos; their name,
 *    email and phone in the change history become "Deleted person").
 * Vercel sends `Authorization: Bearer CRON_SECRET`; anything else is refused.
 * The answer has counts only: never names, addresses or subjects.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return new NextResponse(secret ? 'Unauthorized' : 'CRON_SECRET is not set', { status: secret ? 401 : 503 });
  }
  const db = supabaseAdmin();
  if (!db) return NextResponse.json({ ok: false, reason: 'supabase not configured' });

  // Keep-alive: one tiny query a day keeps the free project awake.
  const { error: pingError } = await db.from('newsletter_subscribers').select('id', { count: 'exact', head: true });

  const auto = await runDaily({ db });
  for (const e of auto.errors) console.error('[cron/daily] automatic emails:', e);
  // If the automatic emails couldn't run (migration 0012 not run yet, or an error), newsletters still go.
  const run = auto.newsletter ?? (process.env.BREVO_API_KEY ? await processNewsletterQueue({ maxBatches: 8, reserve: BACKUP_RESERVE }) : { sent: 0, batches: 0, left: 0, error: 'BREVO_API_KEY not set' });
  if (run.error) console.error('[cron/daily] newsletters:', run.error);

  const purge = await purgeExpired(db).catch((e: Error) => ({ error: e.message }));
  if ('error' in purge) console.error('[cron/daily] contacts clean-up:', purge.error);

  const count = (s: string) => auto.outcomes.filter((o) => o.status === s).length;
  return NextResponse.json({
    ok: !pingError && !run.error && !('error' in purge) && !auto.errors.length,
    automatic: { day: auto.day, testMode: auto.test, paused: auto.paused, planned: auto.planned, sent: count('sent'), dropped: count('dropped'), skipped: count('skipped'), failed: count('failed'), emails: auto.envelopes.reduce((n, e) => n + e.granted, 0) },
    newsletters: { sent: run.sent, batches: run.batches, leftToday: run.left },
    purged: 'error' in purge ? null : purge,
    at: new Date().toISOString(),
  });
}
