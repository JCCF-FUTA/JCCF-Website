import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { doneSteps, handoverSession, type SessionLite, type StepKey, type StepRow } from './steps';

export type Handover = {
  /** False until migration 0019 is in (the table doesn't exist yet). */
  ready: boolean;
  error?: string;
  session: SessionLite | null;
  done: Map<StepKey, StepRow>;
  /** Every row for that session, newest first, undone ones included (for History). */
  rows: StepRow[];
  /** When "Start the new session" was done for this handover. */
  newSessionStartedAt: string | null;
};

/** The handover in progress and its done steps, read as the signed-in executive (RLS applies). */
export async function loadHandover(sb: SupabaseClient): Promise<Handover> {
  const [sRes, rRes] = await Promise.all([
    sb.from('sessions').select('id, label, generation_number, generation_name, is_current, created_at').order('generation_number', { ascending: false }).limit(50),
    sb.from('generation_handover_steps').select('id, session_id, step_key, done_at, done_by, done_by_name, note, undone_at, undone_by').order('done_at', { ascending: false }).limit(500),
  ]);
  const sessions = (sRes.data ?? []) as SessionLite[];
  if (rRes.error) return { ready: false, error: rRes.error.message, session: sessions.find((s) => s.is_current) ?? null, done: new Map(), rows: [], newSessionStartedAt: null };
  const all = (rRes.data ?? []) as StepRow[];
  const session = handoverSession(sessions, all);
  const done = session ? doneSteps(all, session.id) : new Map<StepKey, StepRow>();
  return { ready: true, session, done, rows: all.filter((r) => r.session_id === session?.id), newSessionStartedAt: done.get('start-session')?.done_at ?? null };
}
