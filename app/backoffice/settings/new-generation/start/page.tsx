import Link from 'next/link';
import { loadContext } from '@/lib/lists/data';
import { fellowshipRefs } from '@/lib/lists/fellowships';
import { planNewSession, type NewSessionPlan } from '@/lib/lists/new-session';
import type { SessionRow } from '@/lib/lists/sessions';
import { requireExecutive } from '../../../guard';
import { Notice, PageTitle } from '../../../ui';
import { NewSessionWizard } from '../../../contacts/new-session/NewSessionWizard';

/**
 * Start new session (step 2 of Settings → New generation; moved here from Contact lists in Group 9):
 * a new generation becomes the current one. Nothing is deleted.
 */
export default async function NewSessionPage() {
  const { sb } = await requireExecutive();
  let plan: NewSessionPlan | null = null;
  let sessions: SessionRow[] = [];
  let problem = '';
  if (sb) {
    try {
      const ctx = await loadContext(sb, await fellowshipRefs());
      sessions = ctx.sessions;
      plan = await planNewSession(sb, ctx);
    } catch (e) {
      problem = (e as Error).message;
    }
  }
  return (
    <div className="flex flex-col gap-6">
      <PageTitle title="Start new session"
        intro={<>Hand over to the next generation of the Household Executive. You’ll see exactly what changes before anything is saved. <Link href="/backoffice/settings/new-generation" className="font-semibold text-bo-brand-strong">Back to the checklist</Link></>} />
      {!sb && <Notice title="Supabase isn’t connected">Sessions need Supabase and migration 0009 (SETUP.md §4).</Notice>}
      {problem && <Notice tone="warn" title="The sessions couldn’t be loaded">{problem}. Run migration 0009 in Supabase (SETUP.md §4).</Notice>}
      {plan && <NewSessionWizard plan={plan} sessions={sessions} />}
    </div>
  );
}
