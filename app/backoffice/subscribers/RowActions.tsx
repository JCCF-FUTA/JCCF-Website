import { ConfirmButton } from '../ConfirmButton';
import { removeSubscriber, unsubscribeSubscriber } from './actions';

/** Per-row actions. Unsubscribe keeps the record (so they're never emailed again); Remove deletes it. */
export function RowActions({ id, email, active, backToList = false }: { id: number; email: string; active: boolean; backToList?: boolean }) {
  return (
    <div className="flex justify-end gap-1">
      {active && (
        <form action={unsubscribeSubscriber.bind(null, id)}>
          <ConfirmButton question={`Unsubscribe ${email}? They won’t get any more emails unless they subscribe again on the website.`}>Unsubscribe</ConfirmButton>
        </form>
      )}
      <form action={removeSubscriber.bind(null, id, backToList)}>
        <ConfirmButton question={`Delete ${email} completely? If they unsubscribed, deleting forgets that, and a later import could email them again.`} className="text-error">Delete</ConfirmButton>
      </form>
    </div>
  );
}
