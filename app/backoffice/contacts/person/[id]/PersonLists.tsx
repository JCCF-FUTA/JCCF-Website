'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import type { Member } from '@/lib/lists/data';
import { ConfirmButton } from '../../../ConfirmButton';
import { Empty, StatusPill } from '../../../ui';
import { removeMembership } from '../../actions';
import { field } from '../../Fields';
import { EntryDialog, type EntryMode } from '../../[slug]/EntryDialog';
import type { ScreenOptions } from '../../[slug]/shared';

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
  const [saved, setSaved] = useState('');
  const o = (l: PersonList): ScreenOptions => ({ ...base, ...l, contacts: [] });
  const listOf = (slug: string) => lists.find((l) => l.slug === slug);

  return (
    <div className="flex flex-col gap-5">
      {!entries.length ? <Empty>Not on any list.</Empty> : (
        <ul className="flex flex-col divide-y divide-outline-variant rounded-xl border border-outline-variant">
          {entries.map(({ slug, member: m }) => {
            const list = listOf(slug);
            return (
              <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3">
                <span className="flex min-w-0 flex-1 flex-col">
                  <Link href={`/backoffice/contacts/${slug}`} className="font-semibold text-primary">{list?.listName ?? 'A list'}</Link>
                  <span className="text-body-md">{what(m, slug) || <span className="text-on-surface-variant">No position or session</span>}</span>
                </span>
                <StatusPill tone={m.isCurrent ? 'ok' : 'off'}>{m.isCurrent ? 'Current' : 'Past'}</StatusPill>
                {list && (
                  <button type="button" onClick={() => setOpen({ list, mode: { kind: 'edit', member: m } })}
                    className="state-layer inline-flex h-10 items-center gap-1 rounded-full px-3 text-label-lg font-semibold text-primary">
                    <Icon name="edit" size={20} /> Change
                  </button>
                )}
                <form action={removeMembership.bind(null, m.id)}>
                  <ConfirmButton question={`Remove ${person.name}${what(m, slug) ? ` (${what(m, slug).replaceAll(' · ', ', ')})` : ''} from ${list?.listName ?? 'this list'}? They stay in your contacts and on any other lists.`} icon="person_remove">
                    Remove
                  </ConfirmButton>
                </form>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-60 flex-1 flex-col gap-1.5 medium:max-w-sm">
          <span className="text-label-lg font-semibold">Add to a list</span>
          <select value={pick} onChange={(e) => setPick(e.target.value)} className={field}>
            <option value="">Choose a list</option>
            {lists.map((l) => <option key={l.slug} value={l.slug}>{l.listName}</option>)}
          </select>
        </label>
        <button type="button" disabled={!pick}
          onClick={() => { const l = listOf(pick); if (l) setOpen({ list: l, mode: { kind: 'add', person } }); }}
          className="state-layer inline-flex h-11 items-center gap-1.5 rounded-full bg-primary px-5 text-label-lg font-semibold text-on-primary disabled:opacity-50">
          <Icon name="add" size={20} /> Add
        </button>
      </div>
      {saved && <p role="status" className="flex items-center gap-1.5 text-body-md text-[#0b5a28]"><Icon name="check_circle" size={20} /> {saved}</p>}

      {open && <EntryDialog o={o(open.list)} mode={open.mode} onClose={() => setOpen(null)} onSaved={(t) => { setSaved(t); setPick(''); }} />}
    </div>
  );
}
