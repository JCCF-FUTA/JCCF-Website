import Link from 'next/link';
import { notFound } from 'next/navigation';
import { emailHistory } from '@/lib/newsletter/by-email';
import { sourceLabel } from '@/lib/newsletter/contacts';
import { TEMPLATES, type Template } from '@/lib/newsletter/content';
import { LIST_KINDS } from '@/lib/newsletter/lists';
import { ConfirmButton } from '../../ConfirmButton';
import { requireExecutive, when } from '../../guard';
import { addPersonToList, removePersonFromList } from '../../lists/actions';
import { RECIPIENT_STATUS } from '../../newsletters/status';
import { canRestore, missingColumn } from '@/lib/soft-delete';
import { AdminButton, Empty, Notice, Panel, StatusPill } from '../../ui';
import { RowActions } from '../RowActions';
import { restoreSubscriber } from '../actions';
import { withoutDeleted } from '@/lib/soft-delete';

type Person = {
  id: number; email: string; name: string | null; status: string; on_newsletter: boolean; source: string | null;
  created_at: string; consent_at: string | null; consent_note: string | null; unsubscribed_at: string | null;
};
type Received = {
  id: number; status: string; sent_at: string | null; delivered_at: string | null; first_opened_at: string | null; open_count: number;
  first_clicked_at: string | null; click_count: number; error: string | null;
  campaigns: { id: string; subject: string; template: Template } | null;
};

const STATUS: Record<string, { label: string; tone: 'ok' | 'off' | 'warn' }> = {
  active: { label: 'Active', tone: 'ok' },
  unsubscribed: { label: 'Unsubscribed', tone: 'off' },
  bounced: { label: 'Bounced', tone: 'warn' },
  complained: { label: 'Marked as spam', tone: 'warn' },
};
const field = 'h-11 min-h-11 rounded-bo-md border border-bo-line-strong bg-bo-surface-muted focus:bg-bo-surface px-3 text-bo-body text-bo-ink';

/** One contact: their status and consent, the lists they're on, and every message they got and what they did with it. */
export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: raw } = await params;
  const { sb } = await requireExecutive();
  const id = Number(raw);
  if (!sb || !Number.isInteger(id) || id <= 0) notFound();

  const COLS = 'id, email, name, status, on_newsletter, source, created_at, consent_at, consent_note, unsubscribed_at';
  let { data: p, error: pErr } = await sb.from('newsletter_subscribers').select(`${COLS}, deleted_at, deleted_by`).eq('id', id).maybeSingle();
  if (pErr && missingColumn(pErr)) ({ data: p } = await sb.from('newsletter_subscribers').select(COLS).eq('id', id).maybeSingle());
  if (!p) notFound();
  const person = p as unknown as Person & { deleted_at?: string | null; deleted_by?: string | null };

  // Anything looked up by their address goes by rpc (migration 0007), so it isn't in a request URL.
  const [history, memberRes, listsRes, clicksRes] = await Promise.all([
    emailHistory(sb, person.email),
    sb.rpc('audience_members_by_email', { p_emails: [person.email] }).select('audience_id, created_at'),
    withoutDeleted((alive) => { const q = sb.from('audiences').select('id, name').in('kind', [...LIST_KINDS]); return (alive ? q.is('deleted_at', null) : q).order('name'); }),
    sb.rpc('email_events_by_email', { p_email: person.email }).select('link, occurred_at, campaign_id').eq('event', 'click').order('occurred_at', { ascending: false }).limit(20),
  ]);
  const received = history as unknown as Received[];
  const allLists = (listsRes.data ?? []) as { id: string; name: string }[];
  const listById = new Map(allLists.map((l) => [l.id, l]));
  const memberships = ((memberRes.data ?? []) as { audience_id: string; created_at: string }[])
    .filter((m) => listById.has(m.audience_id))
    .map((m) => ({ ...m, audiences: listById.get(m.audience_id)! }));
  const onLists = new Set(memberships.map((m) => m.audience_id));
  const addable = allLists.filter((l) => !onLists.has(l.id));
  const clicks = (clicksRes.data ?? []) as { link: string; occurred_at: string; campaign_id: string | null }[];
  const subjects = new Map(received.filter((r) => r.campaigns).map((r) => [r.campaigns!.id, r.campaigns!.subject]));

  const st = STATUS[person.status] ?? { label: person.status, tone: 'off' as const };
  const details: [string, React.ReactNode][] = [
    ['Status', <><StatusPill tone={st.tone}>{st.label}</StatusPill>{person.unsubscribed_at && <span className="ml-2 text-bo-ink-muted">since {when(person.unsubscribed_at)}</span>}</>],
    ['Newsletter', person.on_newsletter ? 'Gets every newsletter' : 'Not on the newsletter (letters only)'],
    ['Joined from', `${sourceLabel(person.source)} · ${when(person.created_at)}`],
    ['Consent', person.consent_note ?? (person.consent_at ? `Signed up on ${when(person.consent_at)}` : '–')],
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 medium:flex-row medium:items-end medium:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-bo-title-lg font-semibold break-all">{person.email}</h1>
          {person.name && <p className="text-bo-body text-bo-ink-muted">{person.name}</p>}
        </div>
        {!person.deleted_at && <RowActions id={person.id} email={person.email} active={person.status === 'active'} backToList />}
      </div>
      {person.deleted_at && (
        <Notice tone="warn" title="Deleted">
          {canRestore(person.deleted_at)
            ? <>Deleted {when(person.deleted_at)}{person.deleted_by ? ` by ${person.deleted_by}` : ''}. They get no newsletters.{' '}</>
            : <>Deleted {when(person.deleted_at)}, more than 30 days ago. Kept for the record.</>}
          {canRestore(person.deleted_at) && <form action={restoreSubscriber.bind(null, person.id)} className="mt-2"><AdminButton icon="restore_from_trash" variant="outlined">Restore</AdminButton></form>}
        </Notice>
      )}

      <Panel title="Details">
        <dl className="grid gap-x-6 gap-y-3 medium:grid-cols-[10rem_1fr]">
          {details.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-bo-body text-bo-ink-muted">{k}</dt>
              <dd className="text-bo-body">{v}</dd>
            </div>
          ))}
        </dl>
      </Panel>

      <Panel title="Email lists">
        <div className="flex flex-col gap-4">
          {memberships.length ? (
            <ul className="flex flex-col divide-y divide-bo-line">
              {memberships.map((m) => (
                <li key={m.audience_id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                  <span>
                    <Link href={`/backoffice/lists/${m.audience_id}`} className="font-semibold text-bo-brand-strong">{m.audiences!.name}</Link>
                    <span className="block text-bo-small text-bo-ink-muted">Added {when(m.created_at)}</span>
                  </span>
                  <form action={removePersonFromList.bind(null, person.id, m.audience_id)}>
                    <ConfirmButton question={`Take ${person.email} off “${m.audiences!.name}”?`} icon="person_remove">Remove</ConfirmButton>
                  </form>
                </li>
              ))}
            </ul>
          ) : <p className="text-bo-body text-bo-ink-muted">Not on any list.</p>}
          {addable.length > 0 && (
            <form action={addPersonToList.bind(null, person.id)} className="flex flex-wrap items-end gap-3">
              <label className="flex min-w-56 flex-1 flex-col gap-1 text-bo-nav font-semibold">
                Add to a list
                <select name="list" required defaultValue="" className={field}>
                  <option value="" disabled>Choose a list</option>
                  {addable.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              </label>
              <AdminButton icon="group_add" variant="outlined">Add</AdminButton>
            </form>
          )}
          {person.status !== 'active' && <p className="text-bo-small text-bo-ink-muted">They’re {st.label.toLowerCase()}, so no list sends them anything.</p>}
        </div>
      </Panel>

      <Panel title="Messages they got">
        {!received.length ? <Empty>Nothing sent to them yet.</Empty> : (
          <div className="overflow-x-auto rounded-bo-md border border-bo-line">
            <table className="w-full text-left text-bo-body">
              <thead className="bg-bo-surface-muted text-bo-small text-bo-ink-muted">
                <tr>
                  {['Message', 'Sent', 'What happened', 'Views', 'Clicks'].map((h) => <th key={h} className="p-3 font-semibold whitespace-nowrap">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {received.map((r) => (
                  <tr key={r.id} className="border-b border-bo-line align-top last:border-0">
                    <td className="p-3">
                      {r.campaigns ? <Link href={`/backoffice/newsletters/${r.campaigns.id}`} className="font-semibold text-bo-brand-strong">{r.campaigns.subject || 'Untitled message'}</Link> : 'Deleted message'}
                      {r.campaigns && <span className="block text-bo-small text-bo-ink-muted">{TEMPLATES[r.campaigns.template]?.label}</span>}
                    </td>
                    <td className="p-3 whitespace-nowrap">{r.sent_at ? when(r.sent_at) : '–'}</td>
                    <td className="p-3">
                      <StatusPill tone={RECIPIENT_STATUS[r.status]?.tone ?? 'off'}>{RECIPIENT_STATUS[r.status]?.label ?? r.status}</StatusPill>
                      {r.error && <span className="block pt-1 text-bo-small text-bo-ink-muted">{r.error}</span>}
                    </td>
                    <td className="p-3 tabular-nums">{r.first_opened_at ? Math.max(1, r.open_count) : '–'}</td>
                    <td className="p-3 tabular-nums">{r.click_count || '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-bo-small text-bo-ink-muted">Views are an estimate: some email apps open every email by themselves, and some block the count.</p>
      </Panel>

      {clicks.length > 0 && (
        <Panel title="Links they clicked">
          <ul className="flex flex-col divide-y divide-bo-line">
            {clicks.map((c, i) => (
              <li key={i} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-2.5">
                <a href={c.link} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 truncate text-bo-brand-strong underline">{c.link.replace(/^https?:\/\//, '')}</a>
                <span className="text-bo-small text-bo-ink-muted">{when(c.occurred_at)}{c.campaign_id && subjects.get(c.campaign_id) ? ` · ${subjects.get(c.campaign_id)}` : ''}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}
