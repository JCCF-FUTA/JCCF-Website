import { NextResponse } from 'next/server';
import { purgeExpired } from '@/lib/lists/delete';
import { processNewsletterQueue } from '@/lib/newsletter/queue';
import { supabaseAdmin } from '@/lib/supabase/admin';

// One daily run can send a few batches; give Brevo time to answer.
export const maxDuration = 60;

/**
 * THE daily job (vercel.json, `0 5 * * *`: between 6 and 7 AM Lagos; AUTOMATIONS.md). Sends the next newsletter batches within the daily cap
 * (NEWSLETTER_DAILY_CAP), starts scheduled campaigns, keeps the free Supabase project from pausing, and
 * empties Recently deleted of contacts deleted more than 30 days ago (with their photos; their name, email
 * and phone in the change history become "Deleted person").
 * Vercel sends `Authorization: Bearer CRON_SECRET`; anything else is refused.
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
  const run = process.env.BREVO_API_KEY ? await processNewsletterQueue({ maxBatches: 8 }) : { sent: 0, batches: 0, left: 0, error: 'BREVO_API_KEY not set' };
  if (run.error) console.error('[cron/daily]', run.error);
  // Counts only: never names or contact details in the logs.
  const purge = await purgeExpired(db).catch((e: Error) => ({ error: e.message }));
  if ('error' in purge) console.error('[cron/daily] contacts clean-up:', purge.error);
  return NextResponse.json({ ok: !pingError && !run.error && !('error' in purge), sent: run.sent, batches: run.batches, leftToday: run.left, purged: 'error' in purge ? null : purge, at: new Date().toISOString() });
}
