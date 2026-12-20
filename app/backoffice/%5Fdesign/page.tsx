import type { Metadata } from 'next';
import {
  Button, Card, DataTable, EmptyState, Field, FieldGroup, LiveSwitch, NeedsYouList, Notice, PageHeader, StatCard, StatusChip, StripeBar, Tabs, inputClass,
  type LiveSwitchState,
} from '@/components/backoffice/ui';
import type { Need } from '@/lib/home/needs';
import { requireAdmin } from '../guard';
import { Demos } from './Demos';

export const metadata: Metadata = { title: 'Design system', robots: { index: false, follow: false } };

/** The live switch here saves nothing. */
async function pretendLive(prev: LiveSwitchState, form: FormData): Promise<LiveSwitchState> {
  'use server';
  const on = form.get('isLive') === 'on';
  return { isLive: on, ok: on ? 'This page only shows the switch: nothing changed on the website.' : 'Nothing changed on the website.' };
}

const NOW = new Date('2026-12-20T09:00:00Z');
const NEEDS: Need[] = [
  { key: 'p1', kind: 'prayer', chip: 'Prayer', title: 'Prayer request from a student', since: '2026-12-14T09:00:00Z', action: { label: 'Pray', href: '/backoffice/prayer' } },
  { key: 't1', kind: 'testimony', chip: 'Testimony', title: 'Testimony from Tolu', since: '2026-12-19T15:00:00Z', action: { label: 'Review', href: '/backoffice/testimonies' } },
  { key: 'c1', kind: 'closing', chip: 'Closing soon', title: 'MTN Foundation Scholarship', since: null, note: 'Closes in 3 days', action: { label: 'Open', href: '/backoffice/scholarships?tab=live' } },
];
type Row = { id: string; subject: string; status: string; sent: number; opened: number };
const ROWS: Row[] = [
  { id: '1', subject: 'Freshers Summit: this Saturday', status: 'Sent', sent: 412, opened: 186 },
  { id: '2', subject: 'December prayer week', status: 'Draft', sent: 0, opened: 0 },
  { id: '3', subject: 'Scholarships closing in January', status: 'Scheduled', sent: 0, opened: 0 },
];

function Swatch({ name }: { name: string }) {
  return (
    <li className="flex items-center gap-3">
      <span className="size-10 shrink-0 rounded-bo-md border border-bo-line" style={{ background: `var(--bo-${name})` }} aria-hidden />
      <code className="text-bo-small text-bo-ink">{name}</code>
    </li>
  );
}

/** Every component, as it renders in one theme. */
function Sheet({ t }: { t: string }) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader display title="Good morning, Tolu" line="3 things need you today. Freshers Summit starts in 4 days."
        actions={<><Button icon="edit">New message</Button><Button variant="secondary" icon="mic">Add sermon</Button></>} />

      <Card title="Colour" titleId={`${t}-colour`}>
        <ul className="grid grid-cols-2 gap-3 min-[48rem]:grid-cols-4">
          {['bg', 'surface', 'surface-muted', 'ink', 'ink-muted', 'line', 'line-strong', 'brand', 'brand-strong', 'brand-tint', 'brand-stripe', 'success', 'success-tint', 'warning', 'warning-tint', 'danger', 'danger-tint', 'info', 'info-tint', 'focus'].map((n) => <Swatch key={n} name={n} />)}
        </ul>
      </Card>

      <Card title="Type" titleId={`${t}-type`}>
        <div className="flex flex-col gap-3">
          <p className="text-bo-display">Display 34</p>
          <p className="text-bo-title-lg">Title large 22</p>
          <p className="text-bo-title">Title 17</p>
          <p className="text-bo-section uppercase text-bo-ink-muted">Section label 11</p>
          <p className="text-bo-number-xl tabular-nums">1,284</p>
          <p className="text-bo-number-lg tabular-nums">24 of 26</p>
          <p className="text-bo-body">Body 15: plain, warm and short.</p>
          <p className="text-bo-body-strong">Body strong 15</p>
          <p className="text-bo-nav">Nav 14</p>
          <p className="text-bo-small text-bo-ink-muted">Small 13</p>
          <p className="text-bo-caption text-bo-ink-muted">Caption 12, the smallest</p>
        </div>
      </Card>

      <Card title="Buttons" titleId={`${t}-buttons`}>
        <div className="flex flex-wrap gap-2">
          <Button icon="add">Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="brand" icon="sensors">Brand</Button>
          <Button variant="text">Text</Button>
          <Button variant="icon" icon="more_horiz" aria-label="More" />
          <Button variant="danger" icon="delete">Danger</Button>
          <Button variant="danger-solid">Delete</Button>
          <Button pending>Saving</Button>
          <Button disabled>Disabled</Button>
        </div>
      </Card>

      <ul className="grid grid-cols-1 gap-4 min-[30rem]:grid-cols-2 min-[64rem]:grid-cols-4" aria-label={`Stat cards, ${t} theme`}>
        <li className="flex"><StatCard className="flex-1" brand label="Inbox" value={4} line="3 unread messages · 1 prayer request" href="/backoffice/messages" /></li>
        <li className="flex"><StatCard className="flex-1" label="To approve" value={2} line="2 testimonies" href="/backoffice/testimonies" /></li>
        <li className="flex"><StatCard className="flex-1" label="Subscribers" value={1284} line="38 joined in 30 days" change={{ text: '+3%', tone: 'up' }} href="/backoffice/subscribers" /></li>
        <li className="flex"><StatCard className="flex-1" label="Opportunities live" value={null} line="Not set up yet" /></li>
      </ul>

      <LiveSwitch current={{ isLive: false }} canSave action={pretendLive} />

      <div className="grid gap-6 min-[64rem]:grid-cols-2">
        <Card title="Needs you" titleId={`${t}-needs`}><NeedsYouList needs={NEEDS} now={NOW} /></Card>
        <Card title="Empty Needs you" titleId={`${t}-needs-empty`}><NeedsYouList needs={[]} now={NOW} /></Card>
      </div>

      <Card title="Chips, tabs and progress" titleId={`${t}-chips`}>
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap gap-2">
            <StatusChip tone="success">Sent</StatusChip><StatusChip tone="warning">Scheduled</StatusChip><StatusChip tone="info">Draft</StatusChip>
            <StatusChip tone="danger">Failed</StatusChip><StatusChip tone="muted">Off</StatusChip><StatusChip tone="brand">Prayer</StatusChip>
            <StatusChip tone="success" pulse>Live now</StatusChip><StatusChip tone="muted" plain>Plain</StatusChip>
          </div>
          <Tabs label={`Example tabs, ${t} theme`} items={[{ label: 'To review', href: '/backoffice/_design', current: true, count: 4 }, { label: 'Live', href: '/backoffice/_design?t=live' }, { label: 'All', href: '/backoffice/_design?t=all' }]} />
          <StripeBar done={3} total={8} label="3 of 8 sermon slots filled" />
        </div>
      </Card>

      <DataTable<Row> label={`Messages, ${t} theme`} rows={ROWS} rowKey={(r) => r.id}
        search={{ action: '/backoffice/_design', placeholder: 'Search messages' }}
        filters={<Tabs label={`Filter, ${t} theme`} items={[{ label: 'All', href: '/backoffice/_design', current: true }, { label: 'Drafts', href: '/backoffice/_design?f=drafts' }, { label: 'Sent', href: '/backoffice/_design?f=sent' }]} />}
        columns={[
          { key: 'subject', header: 'Subject', cell: (r) => <span className="text-bo-body-strong">{r.subject}</span> },
          { key: 'status', header: 'Status', cell: (r) => <StatusChip tone={r.status === 'Sent' ? 'success' : r.status === 'Draft' ? 'info' : 'warning'}>{r.status}</StatusChip> },
          { key: 'opened', header: 'Opened', className: 'text-right', cell: (r) => (r.sent ? `${r.opened} of ${r.sent} (${Math.round((r.opened / r.sent) * 100)}%)` : '–') },
        ]}
        menu={() => <><Button variant="text" icon="edit">Edit</Button><Button variant="text" icon="content_copy">Copy</Button><Button variant="danger-text" icon="delete">Delete</Button></>}
        menuLabel={(r) => `More for ${r.subject}`} />

      <div className="grid gap-6 min-[64rem]:grid-cols-2">
        <FieldGroup title="A form group" intro="Labels above fields; hints under them.">
          <Field label="Subject" hint="What people see in their inbox." required><input className={inputClass} defaultValue="Freshers Summit: this Saturday" /></Field>
          <Field label="Note"><textarea className={inputClass} rows={3} placeholder="Optional" /></Field>
        </FieldGroup>
        <div className="flex flex-col gap-3">
          <Notice tone="info" title="Info">Supabase isn’t connected on this computer.</Notice>
          <Notice tone="success">Saved.</Notice>
          <Notice tone="warn" title="Automatic emails are in test mode">Only the executives get them.</Notice>
          <Notice tone="error" title="That didn’t work">The file has no email column.</Notice>
        </div>
      </div>

      <EmptyState title="No messages yet" action={<Button icon="edit">New message</Button>}>Write the first one; it saves as a draft until you send it.</EmptyState>

      <Card title="Dialogs" titleId={`${t}-dialogs`}><Demos /></Card>
    </div>
  );
}

/**
 * The back office design system, rendered (DESIGN-BACKOFFICE.md). Admins only; not indexed. The light and
 * dark versions sit side by side as theme islands, whatever theme the back office itself is in.
 */
export default async function DesignPage() {
  await requireAdmin();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Design system" line="Every back office component in the light and dark themes. Read DESIGN-BACKOFFICE.md before changing any of them." />
      {(['light', 'dark'] as const).map((t) => (
        <section key={t} aria-labelledby={`ds-${t}`} data-bo="" data-theme={t} className="flex flex-col gap-6 rounded-bo-xl border border-bo-line p-4 min-[48rem]:p-8">
          <h2 id={`ds-${t}`} className="text-bo-section uppercase text-bo-ink-muted">{t === 'light' ? 'Light theme' : 'Dark theme'}</h2>
          <Sheet t={t} />
        </section>
      ))}
    </div>
  );
}
