import { ConfirmButton } from '../ConfirmButton';
import { RowMenu } from '../RowMenu';
import { removeSubscriber, unsubscribeSubscriber } from './actions';

/**
 * Per-row actions. Unsubscribe stays visible (it keeps the record, so they're never emailed again).
 * Delete is in the ⋯ menu: a soft delete, restorable for 30 days.
 */
export function RowActions({ id, email, active, backToList = false }: { id: number; email: string; active: boolean; backToList?: boolean }) {
  return (
    <div className="flex items-center justify-end gap-1">
      {active && (
        <form action={unsubscribeSubscriber.bind(null, id)}>
          <ConfirmButton question={`Unsubscribe ${email}? They won’t get any more emails unless they subscribe again on the website.`}>Unsubscribe</ConfirmButton>
        </form>
      )}
      <RowMenu label={`More for ${email}`}>
        <form action={removeSubscriber.bind(null, id, backToList)}>
          <ConfirmButton question={`Delete ${email}? They come off the newsletter. If they unsubscribed or bounced, that stays recorded so they’re never emailed by mistake. You can restore them from Recently deleted for 30 days.`} icon="delete" variant="danger-text">Delete</ConfirmButton>
        </form>
      </RowMenu>
    </div>
  );
}

/** The same actions as items for a DataTable ⋯ menu: Unsubscribe first, Delete last. */
export function SubscriberMenuItems({ id, email, active }: { id: number; email: string; active: boolean }) {
  return (
    <>
      {active && (
        <form action={unsubscribeSubscriber.bind(null, id)}>
          <ConfirmButton question={`Unsubscribe ${email}? They won’t get any more emails unless they subscribe again on the website.`} confirmLabel="Unsubscribe" tone="primary" icon="block">Unsubscribe</ConfirmButton>
        </form>
      )}
      <form action={removeSubscriber.bind(null, id, false)}>
        <ConfirmButton question={`Delete ${email}? They come off the newsletter. If they unsubscribed or bounced, that stays recorded so they’re never emailed by mistake. You can restore them from Recently deleted for 30 days.`} icon="delete" variant="danger-text">Delete</ConfirmButton>
      </form>
    </>
  );
}
