import Link from 'next/link';
import { Icon } from '@/components/ui/Icon';
import { getLists, listCounts, peopleWithRoles, type PersonWithRoles } from '@/lib/contacts/data';
import type { ContactList } from '@/lib/contacts/fields';
import { requireExecutive } from '../guard';
import { AdminButton, Empty, Notice, PageTitle, Panel } from '../ui';

/** The seven private contact lists: how many people are on each, current and in total. */
export default async function ContactListsPage({ searchParams }: { searchParams: Promise<{ birthday?: string }> }) {
  const { sb } = await requireExecutive();
  const missingOnly = (await searchParams).birthday === 'missing';
  let missing: PersonWithRoles[] = [];
  let lists: ContactList[] = [];
  let count: Awaited<ReturnType<typeof listCounts>> = () => ({ current: 0, total: 0 });
  let problem = '';
  if (sb) {
    try {
      [lists, count, missing] = await Promise.all([getLists(sb), listCounts(sb), missingOnly ? peopleWithRoles(sb, 'without') : []]);
    } catch (e) {
      problem = (e as Error).message;
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageTitle
        title="Contact lists"
        intro="People the Household keeps in touch with: presidents, general secretaries, alumni, school officials and more. They don’t have to be newsletter subscribers. Only executives can see these lists."
        actions={<AdminButton href="/backoffice/contacts/import" icon="upload" variant="outlined">Import a spreadsheet</AdminButton>}
      />
      {!sb && <Notice title="Supabase isn’t connected">Contact lists need Supabase and migration 0006 (SETUP.md §4).</Notice>}
      {problem && <Notice tone="warn" title="The lists couldn’t be loaded">{problem}. Run migration 0006 in Supabase (SETUP.md §4).</Notice>}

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
        {lists.map((l) => {
          const n = count(l.id);
          return (
            <li key={l.id}>
              <Link href={`/backoffice/contacts/${l.slug}`}
                className="state-layer flex h-full flex-col gap-3 rounded-2xl border border-outline-variant bg-surface p-5 transition-colors hover:border-outline">
                <span className="flex items-start justify-between gap-3">
                  <span className="text-title-md font-semibold">{l.name}</span>
                  <Icon name="arrow_forward" size={20} className="mt-0.5 text-primary" />
                </span>
                {l.description && <span className="text-body-md text-on-surface-variant">{l.description}</span>}
                <span className="mt-auto flex gap-6 pt-2">
                  <span className="flex flex-col">
                    <span className="text-title-lg font-semibold tabular-nums">{n.current}</span>
                    <span className="text-body-sm text-on-surface-variant">current</span>
                  </span>
                  <span className="flex flex-col">
                    <span className="text-title-lg font-semibold tabular-nums">{n.total}</span>
                    <span className="text-body-sm text-on-surface-variant">in total</span>
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
