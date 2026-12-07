'use client';

import { useActionState, useEffect, useState } from 'react';
import type { Contact } from '@/lib/contacts/fields';
import { addMembership, updateContact, updateMembership, type FormState } from '../../actions';
import { ContactFields, contactFromValues, Err, field, MembershipFields, membershipFromValues, Result, Submit } from '../../Fields';

/** Edit a person's details. */
export function EditContact({ contact }: { contact: Contact }) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateContact.bind(null, contact.id), undefined);
  return (
    <form action={action} className="flex flex-col gap-5">
      <ContactFields value={contactFromValues(state?.values) ?? contact} errors={state?.fields} />
      <Result state={state} />
      <Submit pending={pending}>Save details</Submit>
    </form>
  );
}

type Entry = { id: string; position: string | null; session: string | null; is_current: boolean };

/** Change one list entry's position, session or current/past. */
export function EditMembership({ entry, suggestions }: { entry: Entry; suggestions: string[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateMembership.bind(null, entry.id), undefined);
  return (
    <form action={action} className="flex flex-col gap-4 pt-3">
      <MembershipFields suggestions={suggestions} value={membershipFromValues(state?.values) ?? entry} idPrefix={`m-${entry.id}`} />
      <Result state={state} />
      <Submit pending={pending}>Save</Submit>
    </form>
  );
}

/** Put this person on another list (or the same list again, with another position or session). */
export function AddToList({ contactId, lists }: { contactId: string; lists: { id: string; name: string; suggestions: string[] }[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(addMembership.bind(null, contactId), undefined);
  const [listId, setListId] = useState(state?.values?.list_id ?? '');
  const [round, setRound] = useState(0);
  useEffect(() => { if (state?.ok) { setRound((r) => r + 1); setListId(''); } }, [state]);
  const chosen = lists.find((l) => l.id === listId);
  return (
    <form key={round} action={action} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5">
        <span className="text-label-lg font-semibold">List</span>
        <select name="list_id" value={listId} onChange={(e) => setListId(e.target.value)} aria-invalid={!!state?.fields?.list_id || undefined} className={field}>
          <option value="">Choose a list</option>
          {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
        <Err msg={state?.fields?.list_id} />
      </label>
      <MembershipFields suggestions={chosen?.suggestions ?? []} value={membershipFromValues(state?.values)} idPrefix={`add-${contactId}`} />
      <Result state={state} />
      <Submit pending={pending} icon="add">Add to list</Submit>
    </form>
  );
}
