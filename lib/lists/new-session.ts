import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { audit, people } from '@/lib/lists/audit';
import { currentSession, listBySlug, pages, type ListContext } from '@/lib/lists/data';
import { copyToAlumni } from '@/lib/lists/members';
import { checkNewSession, nextSession, ordinal, sessionLabel, SESSION_COLUMNS, type NewSessionInput, type SessionRow } from '@/lib/lists/sessions';

export type { NewSessionInput };

/**
 * Starting a new session (a new generation). The new session becomes the current one; everyone on the
 * session lists of the old one becomes past. Nothing is deleted, and nobody is moved: the new session starts
 * with empty seats. Optionally, the outgoing Household Executives and Presidents are copied to Alumni with
 * their positions first.
 */

/** The lists whose entries belong to a session and switch to past (same as public.set_current_session()). */
export const SESSION_LISTS = ['committee-of-presidents', 'committee-of-general-secretaries', 'household-executives', 'jccf-unit-assistants'] as const;
/** Copied to Alumni when the executive ticks the box. */
const OUTGOING = ['household-executives', 'committee-of-presidents'] as const;

export type NewSessionPlan = {
  current: Pick<SessionRow, 'generation_number' | 'generation_name' | 'label'> | null;
  suggested: { number: number; start: number; end: number };
  /** Entries that become past, per list, in the order of SESSION_LISTS. */
  becomingPast: { slug: string; name: string; count: number }[];
  /** How many outgoing Household Executives and Presidents could be copied to Alumni. */
  outgoing: { hx: number; cop: number };
};

type Outgoing = { id: string; list_id: string };

async function outgoingEntries(sb: SupabaseClient, ctx: ListContext, slugs: readonly string[]): Promise<Outgoing[]> {
  const cur = currentSession(ctx);
  if (!cur) return [];
  const listIds = slugs.map((s) => listBySlug(ctx, s)?.id).filter((x): x is string => !!x);
  if (!listIds.length) return [];
  return pages<Outgoing>((from, to) =>
    sb.from('contact_list_members').select('id, list_id').in('list_id', listIds).eq('session_id', cur.id).is('deleted_at', null).order('id').range(from, to),
  );
}

export async function planNewSession(sb: SupabaseClient, ctx: ListContext): Promise<NewSessionPlan> {
  const cur = currentSession(ctx);
  const next = nextSession(cur);
  const entries = await outgoingEntries(sb, ctx, SESSION_LISTS);
  const count = (slug: string) => {
    const id = listBySlug(ctx, slug)?.id;
    return entries.filter((e) => e.list_id === id).length;
  };
  return {
    current: cur ? { generation_number: cur.generation_number, generation_name: cur.generation_name, label: cur.label } : null,
    suggested: { number: (cur?.generation_number ?? 0) + 1, start: next.start, end: next.end },
    becomingPast: SESSION_LISTS.map((slug) => ({ slug, name: listBySlug(ctx, slug)?.name ?? slug, count: count(slug) })),
    outgoing: { hx: count('household-executives'), cop: count('committee-of-presidents') },
  };
}

export type StartResult =
  | { ok: true; session: SessionRow; past: number; copied: number; alreadyAlumni: number; copyError?: string }
  | { ok: false; errors: Record<string, string>; error?: string };

/** Start it: create (or reuse) the session, make it current, then copy to Alumni if asked. */
export async function startNewSession(sb: SupabaseClient, ctx: ListContext, actor: string, input: NewSessionInput): Promise<StartResult> {
  const errors = checkNewSession(input, ctx.sessions);
  if (Object.keys(errors).length) return { ok: false, errors };
  const old = currentSession(ctx);
  const label = sessionLabel(input.start, input.end);
  const name = input.name.trim() || null;
  const theme = input.theme.trim() || null;

  // Captured before the switch: these are the outgoing entries.
  const leaving = await outgoingEntries(sb, ctx, SESSION_LISTS);
  const outgoingIds = new Set(OUTGOING.map((s) => listBySlug(ctx, s)?.id));
  const toCopy = leaving.filter((e) => outgoingIds.has(e.list_id)).map((e) => e.id);

  let session = ctx.sessions.find((s) => s.label === label && s.generation_number === input.number) ?? null;
  if (session) {
    const patch: Record<string, string> = {};
    if (name && name !== session.generation_name) patch.generation_name = name;
    if (theme && theme !== session.theme) patch.theme = theme;
    if (Object.keys(patch).length) {
      const { data, error } = await sb.from('sessions').update(patch).eq('id', session.id).select(SESSION_COLUMNS).single();
      if (error) return { ok: false, errors: {}, error: `The session couldn’t be saved: ${error.message}` };
      session = data as SessionRow;
    }
  } else {
    // With no session yet, the first one is current straight away (the database needs exactly one).
    const { data, error } = await sb.from('sessions')
      .insert({ generation_number: input.number, generation_name: name, theme, start_year: input.start, end_year: input.end, is_current: !old })
      .select(SESSION_COLUMNS).single();
    if (error) return { ok: false, errors: {}, error: `The session couldn’t be saved: ${error.message}` };
    session = data as SessionRow;
  }

  const { error: switchError } = await sb.rpc('set_current_session', { p_id: session.id });
  if (switchError) return { ok: false, errors: {}, error: `${label} was saved but couldn’t be made the current session: ${switchError.message}. Try again.` };
  session = { ...session, is_current: true };

  const title = `${ordinal(session.generation_number)} generation (${label})`;
  await audit(sb, actor, [{
    action: 'changed', list_slug: null,
    summary: old
      ? `Started the ${title} as the current session. ${people(leaving.length)} on the ${old.label} lists became past.`
      : `Started the ${title} as the current session.`,
    before: old ? { current_session: old.label, generation: old.generation_number } : null,
    after: { current_session: label, generation: session.generation_number, name, theme, became_past: leaving.length },
  }]);

  let copied = 0;
  let alreadyAlumni = 0;
  let copyError: string | undefined;
  if (input.copy && toCopy.length) {
    try {
      ({ copied, already: alreadyAlumni } = await copyToAlumni(sb, ctx, actor, toCopy));
    } catch (e) {
      copyError = (e as Error).message;
    }
  }
  return { ok: true, session, past: leaving.length, copied, alreadyAlumni, copyError };
}
