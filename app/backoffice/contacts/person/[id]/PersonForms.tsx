'use client';

import { useActionState } from 'react';
import type { Contact } from '@/lib/contacts/fields';
import { updateContact, type FormState } from '../../actions';
import { ContactFields, contactFromValues, Result, Submit } from '../../Fields';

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
