/**
 * Sessions (one session = one generation of the Household Executive). Pure: the import, the admin screens,
 * the migration script and the tests read session labels the same way. The SQL twin is
 * public.normalise_session_label() in migration 0009.
 *
 * A session usually spans one year ("2026/2027"), but some ran two or three because of strikes
 * ("2019/2021"), so the end year may be 1, 2 or 3 after the start.
 */

export type SessionYears = { start: number; end: number; label: string };

export const MAX_SPAN = 3;

/**
 * "2026/27", "2026-2027", "2026 / 2027", "2019/2021", "2026/2027 session" → { 2026, 2027, "2026/2027" }.
 * null when it isn't a session (no years, end before start, more than three years).
 */
export function normaliseSession(raw: unknown): SessionYears | null {
  const s = String(raw ?? '').replace(/session|academic|year/gi, ' ').replace(/[–—]/g, '-').trim();
  const m = /^(\d{4})\s*[/\-\\ ]\s*(\d{2}|\d{4})$/.exec(s);
  if (!m) return null;
  const start = Number(m[1]);
  let end = Number(m[2]);
  if (m[2].length === 2) {
    end = Math.floor(start / 100) * 100 + end;
    if (end <= start) end += 100; // 1999/00
  }
  if (start < 1990 || start > 2100) return null;
  const span = end - start;
  if (span < 1 || span > MAX_SPAN) return null;
  return { start, end, label: `${start}/${end}` };
}

export const sessionLabel = (start: number, end: number) => `${start}/${end}`;

/** The session after this one, a one-year span by default ("2026/2027" → "2027/2028"). */
export function nextSession(current: { end_year: number } | null, span = 1): SessionYears {
  const start = current?.end_year ?? new Date().getFullYear();
  return { start, end: start + span, label: sessionLabel(start, start + span) };
}

export type SessionRow = {
  id: string;
  generation_number: number;
  generation_name: string | null;
  theme: string | null;
  start_year: number;
  end_year: number;
  label: string;
  is_current: boolean;
};

export const SESSION_COLUMNS = 'id, generation_number, generation_name, theme, start_year, end_year, label, is_current';

/** Newest first. */
export const byNewest = (a: SessionRow, b: SessionRow) => b.generation_number - a.generation_number;

/** A session from what someone typed or a cell: its label in any of the usual spellings. */
export function findSession(raw: unknown, sessions: SessionRow[]): SessionRow | null {
  const n = normaliseSession(raw);
  if (n) return sessions.find((s) => s.label === n.label) ?? null;
  // "29", "29th", "29th generation"
  const g = /^(\d{1,3})(?:st|nd|rd|th)?(?:\s+generation)?$/i.exec(String(raw ?? '').trim());
  return g ? sessions.find((s) => s.generation_number === Number(g[1])) ?? null : null;
}

/** "29th generation · The Lord’s Watchmen · 2026/2027" */
export function sessionTitle(s: Pick<SessionRow, 'generation_number' | 'generation_name' | 'label'>) {
  return [`${ordinal(s.generation_number)} generation`, s.generation_name, s.label].filter(Boolean).join(' · ');
}

export function ordinal(n: number) {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
  return `${n}${suffix}`;
}

/** What the executive types in “Start new session”. */
export type NewSessionInput = { number: number; start: number; end: number; name: string; theme: string; copy: boolean };

/** Plain-word problems with what was typed, by field. Empty when it can go ahead. */
export function checkNewSession(input: NewSessionInput, sessions: SessionRow[]): Record<string, string> {
  const errors: Record<string, string> = {};
  const cur = sessions.find((s) => s.is_current) ?? null;
  const { number, start, end } = input;
  if (!Number.isInteger(number) || number < 1 || number > 500) errors.number = 'Type the generation as a number, like 30.';
  else if (cur && number <= cur.generation_number) errors.number = `The current generation is the ${ordinal(cur.generation_number)}. The new one has to come after it.`;
  if (!Number.isInteger(start) || start < 1990 || start > 2100) errors.start = 'Type the first year, like 2027.';
  else if (cur && start <= cur.start_year) errors.start = `The current session is ${cur.label}. The new one has to start after ${cur.start_year}.`;
  if (!errors.start && (!Number.isInteger(end) || end - start < 1 || end - start > MAX_SPAN)) {
    errors.end = `The session ends 1 to ${MAX_SPAN} years after it starts (${start + 1} to ${start + MAX_SPAN}).`;
  }
  if (input.name.length > 120) errors.name = 'Keep the name under 120 characters.';
  if (input.theme.length > 300) errors.theme = 'Keep the theme under 300 characters.';
  if (!errors.number && !errors.start && !errors.end) {
    const label = sessionLabel(start, end);
    const byNumber = sessions.find((s) => s.generation_number === number);
    const byLabel = sessions.find((s) => s.label === label);
    // A session typed in by an import earlier, but never made current: that one is used.
    const same = byNumber && byNumber === byLabel;
    if (!same && byNumber) errors.number = `The ${ordinal(number)} generation is already ${byNumber.label}. Choose another number, or type ${byNumber.label} as the session.`;
    else if (!same && byLabel) errors.start = `${label} is already the ${ordinal(byLabel.generation_number)} generation. Choose other years, or type ${byLabel.generation_number} as the generation.`;
  }
  return errors;
}
