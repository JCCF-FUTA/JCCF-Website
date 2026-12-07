import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Icon } from '@/components/ui/Icon';
import { formatBirthday } from '@/lib/contacts/birthday';
import { getLists, positionSuggestions } from '@/lib/contacts/data';
import { CONTACT_COLUMNS, type Contact } from '@/lib/contacts/fields';
import { TEMPLATES, type Template } from '@/lib/newsletter/content';
import { ConfirmButton } from '../../../ConfirmButton';
import { requireExecutive, when } from '../../../guard';
import { RECIPIENT_STATUS } from '../../../newsletters/status';
import { Empty, Panel, StatusPill } from '../../../ui';
import { deleteContact, removeMembership } from '../../actions';
import { AddToList, EditContact, EditMembership } from './PersonForms';

type Entry = { id: string; list_id: string; position: string | null; session: string | null; is_current: boolean; created_at: string };
type Received = { id: number; status: string; sent_at: string | null; queued_at: string; campaigns: { id: string; subject: string; template: Template } | null };

/** One person: details, every list and position they hold, birthday, and every email they were sent. */
export default async function ContactPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string }> }) {
  const { id } = await params;
  const { from = '' } = await searchParams;
  const { sb } = await requireExecutive();
  if (!sb || !/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const { data } = await sb.from('contacts').select(`${CONTACT_COLUMNS}, created_at`).eq('id', id).maybeSingle();
  if (!data) notFound();
  const contact = data as Contact & { created_at: string };

  const [lists, entriesRes, positionsRes] = await Promise.all([
    getLists(sb),
    sb.from('contact_list_members').select('id, list_id, position, session, is_current, created_at').eq('contact_id', id).order('created_at'),
    sb.from('contact_list_members').select('list_id, position').not('position', 'is', null).limit(5000),
  ]);
  const entries = (entriesRes.data ?? []) as Entry[];
  const used = (positionsRes.data ?? []) as { list_id: string; position: string | null }[];
  const suggestionsFor = (listId: string) => {
    const list = lists.find((l) => l.id === listId);
    return list ? positionSuggestions(list, used.filter((u) => u.list_id === listId)) : [];
  };
  const listName = (listId: string) => lists.find((l) => l.id === listId)?.name ?? 'A list';
  const listSlug = (listId: string) => lists.find((l) => l.id === listId)?.slug ?? '';

  // Email history: every newsletter or letter sent to their address, and their subscriber record if any.
  let received: Received[] = [];
  let subscriber: { id: number; status: string } | null = null;
  if (contact.email) {
    const [rec, sub] = await Promise.all([
      sb.from('campaign_recipients').select('id, status, sent_at, queued_at, campaigns(id, subject, template)').eq('email', contact.email).order('queued_at', { ascending: false }).limit(200),
      sb.from('newsletter_subscribers').select('id, status').eq('email', contact.email).maybeSingle(),
    ]);
    received = (rec.data ?? []) as unknown as Received[];
    subscriber = (sub.data as { id: number; status: string } | null) ?? null;
  }

  const back = lists.find((l) => l.slug === from);
  const birthday = formatBirthday(contact.birthday_day, contact.birthday_month);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href={back ? `/backoffice/contacts/${back.slug}` : '/backoffice/contacts'} className="inline-flex h-10 items-center gap-1 self-start text-label-lg font-semibold text-primary">
          <Icon name="arrow_back" size={20} /> {back ? back.name : 'Contact lists'}
        </Link>
        <h1 className="text-headline-sm font-semibold break-words">{contact.full_name}</h1>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-body-md text-on-surface-variant">
          {contact.fellowship && <span>{contact.fellowship}</span>}
          {birthday ? <span className="inline-flex items-center gap-1"><Icon name="cake" size={16} /> {birthday}</span> : <span>No birthday on file</span>}
          {contact.unsubscribed_at && <StatusPill tone="warn">Unsubscribed {when(contact.unsubscribed_at)}</StatusPill>}
        </p>
      </div>

      <Panel title="Lists and positions">
        <div className="flex flex-col gap-5">
          {!entries.length ? <Empty>Not on any list.</Empty> : (
            <ul className="flex flex-col divide-y divide-outline-variant rounded-xl border border-outline-variant">
              {entries.map((e) => (
                <li key={e.id} className="flex flex-col gap-2 p-3">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Link href={`/backoffice/contacts/${listSlug(e.list_id)}`} className="font-semibold text-primary">{listName(e.list_id)}</Link>
                    <span className="text-body-md">{[e.position, e.session].filter(Boolean).join(' · ') || <span className="text-on-surface-variant">No position or session</span>}</span>
                    <StatusPill tone={e.is_current ? 'ok' : 'off'}>{e.is_current ? 'Current' : 'Past'}</StatusPill>
                    <form action={removeMembership.bind(null, e.id)} className="ml-auto">
                      <ConfirmButton question={`Take ${contact.full_name} off “${listName(e.list_id)}”${e.position ? ` (${e.position})` : ''}? They stay in contacts.`} icon="person_remove">Remove</ConfirmButton>
                    </form>
                  </div>
                  <details>
                    <summary className="inline-flex min-h-10 cursor-pointer items-center gap-1 text-label-lg font-semibold text-primary"><Icon name="edit" size={20} /> Edit position, session or current</summary>
                    <EditMembership entry={e} suggestions={suggestionsFor(e.list_id)} />
                  </details>
                </li>
              ))}
            </ul>
          )}
          <details className="rounded-xl border border-outline-variant">
            <summary className="flex min-h-12 cursor-pointer items-center gap-2 px-4 text-label-lg font-semibold"><Icon name="add" size={20} /> Add to a list</summary>
            <div className="px-4 pb-4">
              <AddToList contactId={contact.id} lists={lists.map((l) => ({ id: l.id, name: l.name, suggestions: suggestionsFor(l.id) }))} />
            </div>
          </details>
        </div>
      </Panel>

      <Panel title="Details">
        <EditContact contact={contact} />
      </Panel>

      <Panel title="Emails sent to them">
        {!contact.email ? <Empty>No email address on file.</Empty> : (
          <div className="flex flex-col gap-3">
            <p className="text-body-md text-on-surface-variant">
              {subscriber
                ? <>Their address has a <Link href={`/backoffice/subscribers/${subscriber.id}`} className="font-semibold text-primary">contact record in Subscribers</Link> ({subscriber.status}).</>
                : 'Nothing has been sent to this address yet.'}
            </p>
            {received.length > 0 && (
              <div className="overflow-x-auto rounded-xl border border-outline-variant">
                <table className="w-full text-left text-body-md">
                  <thead><tr className="border-b border-outline-variant text-on-surface-variant">{['Message', 'Sent', 'What happened'].map((h) => <th key={h} className="p-3 font-semibold">{h}</th>)}</tr></thead>
                  <tbody>
                    {received.map((r) => {
                      const st = RECIPIENT_STATUS[r.status] ?? { label: r.status, tone: 'off' as const };
                      return (
                        <tr key={r.id} className="border-b border-outline-variant last:border-0">
                          <td className="p-3">
                            {r.campaigns ? <Link href={`/backoffice/newsletters/${r.campaigns.id}`} className="font-semibold text-primary">{r.campaigns.subject || '(no subject)'}</Link> : '–'}
                            {r.campaigns && <span className="block text-body-sm text-on-surface-variant">{TEMPLATES[r.campaigns.template]?.label}</span>}
                          </td>
                          <td className="p-3 whitespace-nowrap">{when(r.sent_at ?? r.queued_at)}</td>
                          <td className="p-3"><StatusPill tone={st.tone}>{st.label}</StatusPill></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Panel>

      <form action={deleteContact.bind(null, contact.id, back?.slug ?? '')}>
        <ConfirmButton question={`Delete ${contact.full_name} from contacts? They come off every list. Emails already sent to them stay in the history.`} icon="delete" className="text-error">
          Delete this person
        </ConfirmButton>
      </form>
    </div>
  );
}
