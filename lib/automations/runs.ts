import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * public.dispatcher_runs (migration 0013): one row per run of the daily job or "Plan now". Logging never
 * stops a run: if the table isn't there yet, the run goes ahead and the reason is written to the server log.
 */
export type RunKind = 'daily' | 'plan';
export type RunResult = { planned: number; sent: number; dropped: number; error?: string | null; details?: Record<string, unknown> };
export type RunRow = { id: number; kind: RunKind; started_at: string; finished_at: string | null; planned_count: number; sent_count: number; dropped_count: number; error: string | null; details: Record<string, unknown> | null };

/** A daily run older than this means the job has stopped. */
export const STALE_HOURS = 26;

export async function startRun(db: SupabaseClient, kind: RunKind, startedBy?: string): Promise<number | null> {
  const { data, error } = await db.from('dispatcher_runs').insert({ kind, started_by: startedBy ?? null }).select('id').single();
  if (error) { console.error(`[dispatcher_runs] couldn’t log the run (run migration 0013?): ${error.message}`); return null; }
  return (data as { id: number }).id;
}

export async function finishRun(db: SupabaseClient, id: number | null, r: RunResult) {
  if (id == null) return;
  const { error } = await db.from('dispatcher_runs').update({
    finished_at: new Date().toISOString(), planned_count: Math.max(0, r.planned), sent_count: Math.max(0, r.sent), dropped_count: Math.max(0, r.dropped),
    error: r.error ? r.error.slice(0, 2000) : null, details: r.details ?? {},
  }).eq('id', id);
  if (error) console.error(`[dispatcher_runs] couldn’t finish the log: ${error.message}`);
}

/** Is the last daily run (finished or not) more than STALE_HOURS old? No run at all counts as stale. */
export const isStale = (last: Pick<RunRow, 'started_at'> | null, now = new Date()) =>
  !last || now.getTime() - new Date(last.started_at).getTime() > STALE_HOURS * 3_600_000;
