import Link from 'next/link';
import { Icon } from '@/components/ui/Icon';
import { peopleWithRoles, type PersonWithRoles } from '@/lib/contacts/data';
import { needsAttention } from '@/lib/lists/attention';
import { currentSession, listSummaries, loadContext, type ListSummary } from '@/lib/lists/data';
import { fellowshipRefs } from '@/lib/lists/fellowships';
import { sessionTitle, type SessionRow } from '@/lib/lists/sessions';
import { LIST_KINDS } from '@/lib/newsletter/lists';
import { withoutDeleted } from '@/lib/soft-delete';
import { requireExecutive } from '../guard';
import { AdminButton, Empty, Notice, PageTitle, Panel } from '../ui';

/**
 * People → Lists: the seven private contact lists (who is on each now, the empty seats, the current
 * session), then the email lists, each marked “Email list”.
 */
export default async function ContactListsPage({ searchParams }: { searchParams: Promise<{ birthday?: string }> }) {
  const { sb } = await requireExecutive();
  const missingOnly = (await searchParams).birthday === 'missing';
  let missing: PersonWithRoles[] = [];
  let summaries: ListSummary[] = [];
  let session: SessionRow | null = null;
  let deleted = 0;
  let attention = { total: 0, seats: 0, unlinked: 0 };
  let problem = '';
  let emailLists: { id: string; name: string; count: number }[] = [];
  if (sb) {
    const aud = await withoutDeleted((alive) => {
      const q = sb.from('audiences').select('id, name, audience_members(count)').in('kind', [...LIST_KINDS]);
      return (alive ? q.is('deleted_at', null) : q).order('name');
    });
    emailLists = ((aud.data ?? []) as { id: string; name: string; audience_members: { count: number }[] }[]).map((l) => ({ id: l.id, name: l.name, count: l.audience_members[0]?.count ?? 0 }));
    try {
      const ctx = await loadContext(sb, await fellowshipRefs());
      session = currentSession(ctx);
      const bin = sb.from('contacts').select('id', { count: 'exact', head: true }).not('deleted_at', 'is', null);
      const [s, m, b] = await Promise.all([listSummaries(sb, ctx), missingOnly ? peopleWithRoles(sb, 'without') : [], bin]);
      [summaries, missing, deleted] = [s, m, b.count ?? 0];
      // Separate: before migration 0009's functions exist this fails, and the lists still show.
      const n = await needsAttention(sb, ctx).catch(() => null);
      if (n) attention = { total: n.total, seats: n.seats.length, unlinked: n.unlinked.length };
    } catch (e) {
      problem = (e as Error).message;
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageTitle
        title="Lists"
        intro="Contact lists are the people the Household keeps in touch with: presidents, general secretaries, alumni, school officials and more. They don’t have to be subscribers, and only executives can see them. Email lists, further down, are groups you send messages to."
      />
      {!sb && <Notice title="Supabase isn’t connected">Contact lists need Supabase and migrations 0006 and 0009 (SETUP.md §4).</Notice>}
      {problem && <Notice tone="warn" title="The lists couldn’t be loaded">{problem}. Run migration 0009 in Supabase (SETUP.md §4).</Notice>}

      {sb && !problem && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex flex-wrap items-center gap-x-2 text-body-lg">
            <Icon name="event" size={20} className="text-on-surface-variant" />
            {session
              ? <>Current session: <strong>{session.label}</strong> <span className="text-on-surface-variant">({sessionTitle(session)})</span></>
              : <span className="text-on-surface-variant">No current session yet.</span>}
          </p>
          <AdminButton href="/backoffice/settings/new-generation" variant="text" icon="arrow_forward">Start new session: Settings → New generation</AdminButton>
        </div>
      )}

      {attention.total > 0 && (
        <Link href="/backoffice/contacts/attention" className="state-layer flex items-start gap-3 rounded-xl bg-tertiary-container p-4 text-on-tertiary-container">
          <Icon name="warning" size={24} className="mt-px shrink-0" />
          <span className="flex flex-col">
            <span className="text-title-sm font-semibold">{attention.total} {attention.total === 1 ? 'thing needs' : 'things need'} your attention</span>
            <span className="text-body-md">
              {[attention.seats ? `${attention.seats} ${attention.seats === 1 ? 'seat has' : 'seats have'} more than one person` : '', attention.unlinked ? `${attention.unlinked} ${attention.unlinked === 1 ? 'entry' : 'entries'} couldn’t be matched to a session, fellowship, office or unit` : ''].filter(Boolean).join('; ')}. Open to settle them.
            </span>
          </span>
          <Icon name="arrow_forward" size={20} className="mt-0.5 ml-auto shrink-0" />
        </Link>
      )}

      {sb && !problem && (
        <nav aria-label="More" className="flex flex-wrap gap-2">
          <AdminButton href="/backoffice/contacts/deleted" variant="outlined" icon="delete">Recently deleted{deleted ? ` (${deleted})` : ''}</AdminButton>
          <AdminButton href="/backoffice/contacts/history" variant="outlined" icon="history">Change history</AdminButton>
        </nav>
      )}

      {missingOnly && sb && !problem && (
        <Panel title={`No birthday on file (${missing.length})`} action={<AdminButton href="/backoffice/contacts" variant="text" icon="close">Clear</AdminButton>}>
          {!missing.length ? <Empty>Everyone in contacts has a birthday.</Empty> : (
            <ul className="divide-y divide-outline-variant">
              {missing.map((p) => (
                <li key={p.id} className="flex flex-col py-2 text-body-md">
                  <Link href={`/backoffice/contacts/person/${p.id}`} className="font-semibold text-primary">{p.full_name}</Link>
                  <span className="text-on-surface-variant">{p.roles.map((r) => [r.position, r.list].filter(Boolean).join(', ') + (r.is_current ? '' : ' (past)')).join('; ') || 'Not on a list'}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}

      <ul className="grid gap-4 medium:grid-cols-2 expanded:grid-cols-3">
        {summaries.map(({ list, current, empty, seats }) => (
          <li key={list.id}>
            <Link href={`/backoffice/contacts/${list.slug}`}
              className="state-layer flex h-full flex-col gap-3 rounded-2xl border border-outline-variant bg-surface p-5 transition-colors hover:border-outline">
              <span className="flex items-start justify-between gap-3">
                <span className="text-title-md font-semibold">{list.name}</span>
                <Icon name="arrow_forward" size={20} className="mt-0.5 text-primary" />
              </span>
              <span className="mt-auto flex flex-wrap gap-x-6 gap-y-2 pt-2">
                <span className="flex flex-col">
                  <span className="text-title-lg font-semibold tabular-nums">{current}</span>
                  <span className="text-body-sm text-on-surface-variant">current {current === 1 ? 'member' : 'members'}</span>
                </span>
                {seats != null && empty != null && (
                  <span className="flex flex-col">
                    <span className={`text-title-lg font-semibold tabular-nums ${empty ? 'text-on-tertiary-container' : ''}`}>{empty}</span>
                    <span className="text-body-sm text-on-surface-variant">empty {empty === 1 ? 'seat' : 'seats'} of {seats}{session ? ` in ${session.label}` : ''}</span>
                  </span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>

      {sb && (
        <section aria-labelledby="email-lists" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="email-lists" className="text-title-lg font-semibold">Email lists</h2>
            <AdminButton href="/backoffice/lists" variant="text" icon="arrow_forward">New list or combine lists</AdminButton>
          </div>
          {!emailLists.length ? <Empty>No email lists yet.</Empty> : (
            <ul className="grid gap-3 medium:grid-cols-2 expanded:grid-cols-3">
              {emailLists.map((l) => (
                <li key={l.id}>
                  <Link href={`/backoffice/lists/${l.id}`} className="state-layer flex min-h-12 h-full flex-col gap-1 rounded-2xl border border-outline-variant bg-surface p-4 hover:border-outline">
                    <span className="w-fit rounded-full bg-surface-container-high px-2.5 py-0.5 text-label-md font-semibold text-on-surface-variant">Email list</span>
                    <span className="break-words text-title-sm font-semibold">{l.name}</span>
                    <span className="text-body-sm text-on-surface-variant tabular-nums">{l.count} {l.count === 1 ? 'person' : 'people'}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
