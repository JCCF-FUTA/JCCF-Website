'use client';

import { useActionState, useEffect, useMemo, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { addPerson, type FormState } from '../actions';
import { ContactFields, contactFromValues, Err, field, MembershipFields, membershipFromValues, Result, Submit } from '../Fields';

type Known = { id: string; full_name: string; fellowship: string | null };

/** "Add a person" on a list: someone new, or someone already in contacts (one person can be on several lists). */
export function AddPerson({ listId, listName, suggestions, contacts }: { listId: string; listName: string; suggestions: string[]; contacts: Known[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(addPerson.bind(null, listId), undefined);
  const [mode, setMode] = useState<'new' | 'existing'>('new');
  const [find, setFind] = useState('');
  const [picked, setPicked] = useState('');
  const [round, setRound] = useState(0); // a new key after each success clears the form
  const f = state?.fields ?? {};

  useEffect(() => {
    if (state?.ok) { setRound((r) => r + 1); setFind(''); setPicked(''); }
  }, [state]);

  const matches = useMemo(() => {
    const needle = find.trim().toLowerCase();
    if (!needle) return [];
    return contacts.filter((c) => c.full_name.toLowerCase().includes(needle) || c.fellowship?.toLowerCase().includes(needle)).slice(0, 8);
  }, [find, contacts]);

  return (
    <details className="group rounded-2xl border border-outline-variant bg-surface" open={!!state && !state.ok}>
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-2 px-5 text-title-sm font-semibold">
        <Icon name="person_add" size={20} /> Add a person to {listName}
        <Icon name="keyboard_arrow_down" size={20} className="ml-auto transition-transform group-open:rotate-180" />
      </summary>
      <form key={round} action={action} className="flex flex-col gap-5 px-5 pb-5">
        <fieldset className="flex flex-wrap gap-x-6">
          <legend className="sr-only">Who</legend>
          <label className="flex min-h-12 items-center gap-3 text-body-md">
            <input type="radio" name="mode" value="new" checked={mode === 'new'} onChange={() => setMode('new')} className="size-5 accent-primary" /> Someone new
          </label>
          <label className="flex min-h-12 items-center gap-3 text-body-md">
            <input type="radio" name="mode" value="existing" checked={mode === 'existing'} onChange={() => setMode('existing')} disabled={!contacts.length} className="size-5 accent-primary" />
            Someone already in contacts
          </label>
        </fieldset>

        {mode === 'new' ? <ContactFields value={contactFromValues(state?.values)} errors={f} /> : (
          <div className="flex flex-col gap-2">
            <label className="flex flex-col gap-1.5">
              <span className="text-label-lg font-semibold">Find them</span>
              <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Name or fellowship" autoComplete="off" className={field} />
            </label>
            {find.trim() && !matches.length && <p className="text-body-md text-on-surface-variant">Nobody in contacts matches. Choose “Someone new”.</p>}
            {matches.length > 0 && (
              <fieldset className="flex flex-col">
                <legend className="sr-only">Choose a person</legend>
                {matches.map((c) => (
                  <label key={c.id} className="flex min-h-12 items-center gap-3 text-body-md">
                    <input type="radio" name="contact_id" value={c.id} checked={picked === c.id} onChange={() => setPicked(c.id)} className="size-5 shrink-0 accent-primary" />
                    <span>{c.full_name}{c.fellowship && <span className="text-on-surface-variant"> · {c.fellowship}</span>}</span>
                  </label>
                ))}
              </fieldset>
            )}
            <Err msg={f.contact_id} />
          </div>
        )}

        <MembershipFields suggestions={suggestions} value={membershipFromValues(state?.values)} idPrefix={`add-${listId}`} />
        <Result state={state} />
        <Submit pending={pending} icon="person_add">Add to {listName}</Submit>
      </form>
    </details>
  );
}
