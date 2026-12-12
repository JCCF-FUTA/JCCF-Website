import 'server-only';
import { after, NextResponse } from 'next/server';
import { overFormLimit, RATE_LIMITED } from './rate-limit';
import { checkTurnstile } from './turnstile';
import { TURNSTILE_ACTIONS } from './turnstile-config';
import { supabaseAdmin } from './supabase/admin';

export const ok = (extra: Record<string, unknown> = {}) => NextResponse.json({ ok: true, ...extra });
export const fail = (error: string, status = 400, fields?: Record<string, string>) =>
  NextResponse.json({ ok: false, error, fields }, { status });

export async function readJson(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await req.json();
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export const str = (v: unknown, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
export { isEmail, isPhone } from './validate';

/** For logs: what kind of failure it was, never its details (an error message can quote what was sent). */
export const errorKind = (e: unknown) => (e instanceof Error ? e.name : typeof e);

/**
 * Shared steps for every public form: Turnstile check, per-connection limit, then insert with the service role.
 * Supabase is always written FIRST. Follow-up work (staff alerts, Brevo, confirmation emails) runs
 * after the response through `after`, so a slow or failing email service never loses a submission
 * or delays the reply.
 * Without Supabase: development succeeds without saving (so the UI can be tried); production refuses,
 * so nothing a student sends is silently lost.
 * Logs never contain what was submitted: only the table name and an error code or kind.
 */
export async function storeSubmission(
  req: Request,
  token: unknown,
  table: string,
  row: Record<string, unknown>,
  then: {
    /** After a new row is saved. Gets the new row's id when the table has one. */
    saved?: (id: number | null) => Promise<unknown>;
    /** When the row already exists (unique clash), e.g. someone subscribing twice */
    duplicate?: () => Promise<unknown>;
    /** Runs after the spam check, before saving: return a response to stop (e.g. a rate limit). */
    guard?: (db: NonNullable<ReturnType<typeof supabaseAdmin>>, ip: string | null) => Promise<Response | null>;
    /** The row to save instead if the database hasn't had a newer migration yet (unknown column). */
    legacyRow?: Record<string, unknown>;
  } = {},
) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null;
  // 1. Spam check, on the server, before anything is saved or sent (fails closed: lib/turnstile.ts).
  const human = await checkTurnstile(token, ip, TURNSTILE_ACTIONS[table as keyof typeof TURNSTILE_ACTIONS]);
  if (!human.ok) return fail(human.error, human.status);
  // 2. At most 5 from one connection in 10 minutes, per form (lib/rate-limit.ts).
  const db = supabaseAdmin();
  if (await overFormLimit(db, table, ip)) return fail(RATE_LIMITED, 429);
  if (!db) {
    if (process.env.NODE_ENV !== 'production') {
      console.info(`[dev] Supabase not configured: a row for ${table} was not saved (contents not logged).`);
      return ok({ stored: false });
    }
    return fail('This form isn’t switched on yet. Please try again later or reach us on WhatsApp.', 503);
  }
  if (then.guard) {
    const stop = await then.guard(db, ip);
    if (stop) return stop;
  }
  const insert = (r: Record<string, unknown>) => db.from(table).insert(r).select('id').maybeSingle();
  let { data, error } = await insert(row);
  if (error && then.legacyRow && (error.code === '42703' || error.code === 'PGRST204')) {
    console.warn(`[${table}] newer columns missing; saved in the old shape. Run the latest Supabase migration.`);
    ({ data, error } = await insert(then.legacyRow));
  }
  if (error) {
    if (error.code === '23505') { // already there (e.g. already subscribed)
      if (then.duplicate) after(() => then.duplicate!().catch((e) => console.error(`[${table}] follow-up failed (${errorKind(e)})`)));
      return ok({ duplicate: true });
    }
    console.error(`[${table}] insert failed (code ${error.code ?? 'unknown'})`);
    return fail('We couldn’t save that just now. Please try again in a minute.', 500);
  }
  const rawId = (data as { id?: unknown } | null)?.id;
  const id = rawId != null && Number.isFinite(Number(rawId)) ? Number(rawId) : null;
  if (then.saved) after(() => then.saved!(id).catch((e) => console.error(`[${table}] follow-up failed (${errorKind(e)})`)));
  return ok();
}
