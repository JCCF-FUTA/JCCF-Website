/**
 * Settings → New generation (Group 9 B3): the eight steps of handing the back office and the lists to
 * the next generation. Each done step is stored in public.generation_handover_steps (migration 0019) with
 * who did it and when, and a line goes to History. Only admins can undo a step.
 *
 * Generations and sessions always come from the stored session record (public.sessions), never from the
 * year: strike sessions span two years.
 */
export type StepKey = 'session-name' | 'start-session' | 'household-executives' | 'committees' | 'automatic-emails' | 'give-page' | 'programmes' | 'remove-access';

export type Step = {
  key: StepKey;
  title: string;
  /** What to do, in a sentence. */
  what: string;
  /** Where it's done. Steps 1 and 8 are done on the checklist page itself. */
  href?: string;
  linkLabel?: string;
  adminOnly?: boolean;
};

export const STEPS: Step[] = [
  { key: 'session-name', title: 'Confirm the session name', what: 'Type the new session and generation exactly as the Household writes them, for example “2027/2028” and “30th generation”.' },
  { key: 'start-session', title: 'Start the new session', what: 'The new generation becomes the current one. Everyone on this session’s lists becomes past; nothing is deleted.', href: '/backoffice/settings/new-generation/start', linkLabel: 'Start new session' },
  { key: 'household-executives', title: 'Fill the Household Executive seats and send invites', what: 'All 10 seats, with each person’s email, so the invites and automatic emails reach them.', href: '/backoffice/contacts/household-executives', linkLabel: 'Open Household Executives' },
  { key: 'committees', title: 'Fill the Committee of Presidents and Committee of General Secretaries', what: '26 seats each, one per fellowship.', href: '/backoffice/contacts', linkLabel: 'Open the lists' },
  { key: 'automatic-emails', title: 'Check the automatic emails', what: 'Who gets what, and that test mode is off.', href: '/backoffice/automations', linkLabel: 'Open Automatic & sending' },
  { key: 'give-page', title: 'Review the Give page', what: 'The account details and the names on it.', href: '/backoffice/settings/give', linkLabel: 'Open the Give page' },
  { key: 'programmes', title: 'Set this year’s programmes from their types', what: 'Teaching Week, Prayer & Prophetic Week and the rest, with their dates.', href: '/backoffice/programmes/new', linkLabel: 'New programme' },
  { key: 'remove-access', title: 'Remove back office access for outgoing executives', what: 'Tick the accounts that should no longer sign in. Admins only.', adminOnly: true },
];

export const STEP_KEYS = STEPS.map((s) => s.key);
export const isStepKey = (k: unknown): k is StepKey => typeof k === 'string' && (STEP_KEYS as string[]).includes(k);

export type StepRow = { id: string; session_id: string; step_key: string; done_at: string; done_by: string | null; done_by_name: string | null; note: string | null; undone_at: string | null; undone_by: string | null };
export type SessionLite = { id: string; label: string; generation_number: number; generation_name: string | null; is_current: boolean; created_at?: string };

/**
 * Which session's handover is in progress: the newest session whose "Start the new session" step is
 * done but whose checklist isn't finished (the outgoing generation, after the new one has started);
 * otherwise the current session (before anything has started).
 */
export function handoverSession(sessions: SessionLite[], rows: StepRow[]): SessionLite | null {
  const live = rows.filter((r) => !r.undone_at);
  const doneFor = (id: string) => new Set(live.filter((r) => r.session_id === id).map((r) => r.step_key));
  const started = [...sessions]
    .sort((a, b) => b.generation_number - a.generation_number)
    .find((s) => !s.is_current && doneFor(s.id).has('start-session') && doneFor(s.id).size < STEPS.length);
  return started ?? sessions.find((s) => s.is_current) ?? null;
}

/** The live (not undone) row for each step of one session. */
export function doneSteps(rows: StepRow[], sessionId: string): Map<StepKey, StepRow> {
  const out = new Map<StepKey, StepRow>();
  for (const r of rows) if (r.session_id === sessionId && !r.undone_at && isStepKey(r.step_key) && !out.has(r.step_key)) out.set(r.step_key, r);
  return out;
}

/** "3 of 8 steps done". */
export const progressLine = (done: number, total = STEPS.length) => `${done} of ${total} steps done`;

/**
 * Home shows the checklist from 1 June to 31 July (Lagos), or within 30 days of a new session starting
 * while steps remain.
 */
export function showOnHome({ today, done, newSessionStartedAt, now }: { today: string; done: number; newSessionStartedAt: string | null; now: Date }): boolean {
  if (done >= STEPS.length) return false;
  const season = today.slice(5) >= '06-01' && today.slice(5) <= '07-31';
  const recent = !!newSessionStartedAt && now.getTime() - Date.parse(newSessionStartedAt) <= 30 * 86_400_000;
  return season || recent;
}
