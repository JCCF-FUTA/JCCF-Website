'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import type { Member } from '@/lib/lists/data';
import { Empty, StatusPill } from '../../../ui';
import { DeleteDialog, RemoveDialog } from '../../Danger';
import { useSnack } from '../../Snackbar';
import { field } from '../../Fields';
import { EntryDialog, type EntryMode } from '../../[slug]/EntryDialog';
import type { ScreenOptions } from '../../[slug]/shared';

const PUBLIC = new Set(['household-executives', 'jccf-unit-assistants']);

export type PersonList = Pick<ScreenOptions, 'slug' | 'listId' | 'listName' | 'rule' | 'positions'>;
type Base = Omit<ScreenOptions, 'slug' | 'listId' | 'listName' | 'rule' | 'positions' | 'contacts'>;

/** What the entry is: “President · RCF · 2026/2027”. */
function what(m: Member, slug: string) {
  const seat = slug === 'household-executives' ? m.office : slug === 'jccf-unit-assistants' ? (m.unit ? `${m.unit} unit` : null) : m.position;
  return [seat, m.fellowship, m.session].filter(Boolean).join(' · ');
}

/** A person’s lists: each entry with Change and Remove, and “Add to a list” (seat rules apply, as on the lists). */
export function PersonLists({ person, base, lists, entries }: { person: { id: string; name: string }; base: Base; lists: PersonList[]; entries: { slug: string; member: Member }[] }) {
  const [open, setOpen] = useState<{ list: PersonList; mode: EntryMode } | null>(null);
  const [pick, setPick] = useState('');
  const [removing, setRemoving] = useState<{ m: Member; list: string; slug: string } | null>(null);
  const { say, snackbar } = useSnack();
  const o = (l: PersonList): ScreenOptions => ({ ...base, ...l, contacts: [] });
  const listOf = (slug: string) => lists.find((l) => l.slug === slug);

  return (
    <div className="flex flex-col gap-5">
      {!entries.length ? <Empty>Not on any list.</Empty> : (
        <ul className="flex flex-col divide-y divide-bo-line rounded-bo-md border border-bo-line">
          {entries.map(({ slug, member: m }) => {
            const list = listOf(slug);
            return (
              <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3">
                <span className="flex min-w-0 flex-1 flex-col">
                  <Link href={`/backoffice/contacts/${slug}`} className="font-semibold text-bo-brand-strong">{list?.listName ?? 'A list'}</Link>
                  <span className="text-bo-body">{what(m, slug) || <span className="text-bo-ink-muted">No position or session</span>}</span>
                </span>
                <StatusPill tone={m.isCurrent ? 'ok' : 'off'}>{m.isCurrent ? 'Current' : 'Past'}</StatusPill>
                {list && (
                  <button type="button" onClick={() => setOpen({ list, mode: { kind: 'edit', member: m } })}
                    className="state-layer inline-flex h-11 items-center gap-1 rounded-bo-pill px-3 text-bo-nav font-semibold text-bo-brand-strong">
                    <Icon name="edit" size={20} /> Change
                  </button>
                )}
                <button type="button" onClick={() => setRemoving({ m, list: list?.listName ?? 'this list', slug })}
                  className="state-layer inline-flex h-11 items-center gap-1 rounded-bo-pill px-3 text-bo-nav font-semibold text-bo-brand-strong">
                  <Icon name="person_remove" size={20} /> Remove
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-60 flex-1 flex-col gap-1.5 medium:max-w-sm">
          <span className="text-bo-nav font-semibold">Add to a list</span>
          <select value={pick} onChange={(e) => setPick(e.target.value)} className={field}>
            <option value="">Choose a list</option>
            {lists.map((l) => <option key={l.slug} value={l.slug}>{l.listName}</option>)}
          </select>
        </label>
        <button type="button" disabled={!pick}
          onClick={() => { const l = listOf(pick); if (l) setOpen({ list: l, mode: { kind: 'add', person } }); }}
          className="state-layer inline-flex h-11 items-center gap-1.5 rounded-bo-pill bg-bo-ink px-5 text-bo-nav font-semibold text-bo-on-ink disabled:opacity-50">
          <Icon name="add" size={20} /> Add
        </button>
      </div>

      {open && <EntryDialog o={o(open.list)} mode={open.mode} onClose={() => setOpen(null)} onSaved={(t) => { say({ tone: 'ok', text: t }); setPick(''); }} />}
      {removing && (
        <RemoveDialog entries={[{ id: removing.m.id, label: `${person.name}${what(removing.m, removing.slug) ? ` (${what(removing.m, removing.slug).replaceAll(' · ', ', ')})` : ''}` }]}
          listName={removing.list} onPublic={PUBLIC.has(removing.slug) && removing.m.isCurrent ? 1 : 0} onClose={() => setRemoving(null)} say={say} />
      )}
      {snackbar}
    </div>
  );
}

/** “Delete this person”: off every list, into Recently deleted (the question names how many lists). */
export function DeletePerson({ id, name }: { id: string; name: string }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const { say, snackbar } = useSnack();
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        className="state-layer inline-flex h-11 items-center gap-1.5 self-start rounded-bo-pill border border-bo-danger px-4 text-bo-nav font-semibold text-bo-danger">
        <Icon name="delete" size={20} /> Delete {name} completely
      </button>
      {open && <DeleteDialog contactIds={[id]} onClose={() => setOpen(false)} say={say} onDone={() => router.push('/backoffice/contacts/deleted')} />}
      {snackbar}
    </>
  );
}
