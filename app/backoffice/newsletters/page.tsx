import { requireExecutive } from '../guard';
import { AdminButton, PageTitle, Panel } from '../ui';
import { subscriberCounts } from './data';

/** Newsletters are written and sent here; Brevo only delivers them. */
export default async function NewslettersPage() {
  const { sb } = await requireExecutive();
  const { total } = await subscriberCounts(sb);
  return (
    <div className="flex flex-col gap-6">
      <PageTitle title="Newsletters" intro="Write, test and send newsletters to everyone who subscribed on the website." />
      <Panel title="Subscribers">
        <p className="font-display text-display-sm leading-none tabular-nums">{total}</p>
        <div className="mt-4"><AdminButton href="/backoffice/subscribers" icon="arrow_forward" variant="outlined">See the list</AdminButton></div>
      </Panel>
    </div>
  );
}
