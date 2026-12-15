import { NextResponse } from 'next/server';
import { dailyJob } from '@/lib/automations/job';
import { supabaseAdmin } from '@/lib/supabase/admin';

// Plans the day, renders and hands the emails to Brevo, then the newsletter queue: give it time.
export const maxDuration = 60;

/**
 * THE daily job (vercel.json, `0 5 * * *`: between 6 and 7 AM Lagos). What it does is in
 * lib/automations/job.ts; every run is logged in dispatcher_runs and shown on /backoffice/automations.
 * Vercel sends `Authorization: Bearer CRON_SECRET` (the CRON_SECRET environment variable); anything else
 * is refused, so nobody else can start it. The answer has counts only: never names, addresses or subjects.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return new NextResponse(secret ? 'Unauthorized' : 'CRON_SECRET is not set', { status: secret ? 401 : 503 });
  }
  const db = supabaseAdmin();
  if (!db) {
    console.error('[cron/daily] Supabase isn’t configured (NEXT_PUBLIC_SUPABASE_URL and the secret key).');
    return NextResponse.json({ ok: false, reason: 'supabase not configured' }, { status: 503 });
  }
  return NextResponse.json(await dailyJob({ db }));
}
