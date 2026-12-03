import { integrations } from '@/lib/integrations';
import { ACCESS, requireRole } from '../guard';
import { AdminButton, Notice, PageTitle, Panel } from '../ui';
import { subscriberCounts } from './data';
import { SyncButton } from './SyncButton';

/**
 * Newsletters are written and sent in Brevo (free plan: 300 emails a day). The site only collects
 * sign-ups: saved in Supabase first, then added to the Brevo list. This page shows that the two agree.
 */
export default async function NewslettersPage() {
  const { sb } = await requireRole(ACCESS.newsletters);
  const { total, unsynced } = await subscriberCounts(sb);

  return (
    <div className="flex flex-col gap-6">
      <PageTitle
        title="Newsletters"
        intro="Newsletters are written and sent in Brevo. Everyone who subscribes on the website is saved here first, then added to the Brevo list automatically."
        actions={<AdminButton href="https://app.brevo.com/" icon="open_in_new" external>Open Brevo</AdminButton>}
      />

      {!integrations.brevo && (
        <Notice tone="warn" title="Brevo isn’t connected yet">
          Sign-ups are still saved in Supabase. Add <code>BREVO_API_KEY</code> and <code>BREVO_LIST_ID</code> (see SETUP.md), then send everyone across with the button below.
        </Notice>
      )}
      {unsynced === null && sb && (
        <Notice tone="warn">Run <code>supabase/migrations/0002_newsletters.sql</code> so the site can track who has reached Brevo.</Notice>
      )}

      <div className="grid gap-4 medium:grid-cols-2">
        <Panel title="Subscribers">
          <p className="font-display text-display-sm leading-none tabular-nums">{total}</p>
          <p className="mt-2 text-body-md text-on-surface-variant">signed up on the website. People unsubscribe from Brevo’s own link in each newsletter, so Brevo’s count can be lower.</p>
          <div className="mt-4"><AdminButton href="/backoffice/subscribers" icon="arrow_forward" variant="outlined">See the list</AdminButton></div>
        </Panel>
        <Panel title="Waiting to reach Brevo">
          <p className="font-display text-display-sm leading-none tabular-nums">{unsynced ?? '–'}</p>
          <p className="mt-2 mb-4 text-body-md text-on-surface-variant">
            {unsynced ? 'These sign-ups are safe in Supabase, but Brevo didn’t accept them yet (it was down, or not set up).' : 'Every subscriber is on the Brevo list.'}
          </p>
          {!!unsynced && <SyncButton count={unsynced} disabled={!integrations.brevo} />}
        </Panel>
      </div>

      <Panel title="Sending a newsletter">
        <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-body-md">
          <li>In Brevo, open <strong>Campaigns</strong> → <strong>Create campaign</strong> → <strong>Email</strong>.</li>
          <li>Choose the website list as the recipients.</li>
          <li>Send yourself a test and check it on a phone, then send or schedule it.</li>
        </ol>
        <p className="mt-3 text-body-sm text-on-surface-variant">Free plan: up to 300 emails a day. Brevo adds the unsubscribe link for you.</p>
      </Panel>
    </div>
  );
}
