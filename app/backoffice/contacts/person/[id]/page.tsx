import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Icon } from '@/components/ui/Icon';
import { formatBirthday } from '@/lib/contacts/birthday';
import type { Contact } from '@/lib/contacts/fields';
import { loadContext, MEMBER_FIELDS, PERSON_FIELDS, toMember, type RawMember, type RawPerson } from '@/lib/lists/data';
import { fellowshipRefs } from '@/lib/lists/fellowships';
import { ruleFor } from '@/lib/lists/rules';
import { emailHistory, subscribersByEmail } from '@/lib/newsletter/by-email';
import { TEMPLATES, type Template } from '@/lib/newsletter/content';
import { ConfirmButton } from '../../../ConfirmButton';
import { requireExecutive, when } from '../../../guard';
import { RECIPIENT_STATUS } from '../../../newsletters/status';
import { Empty, Notice, Panel, StatusPill } from '../../../ui';
import { deleteContact } from '../../actions';
import { baseOptions, listOptions } from '../../[slug]/options';
import { EditContact } from './PersonForms';
import { PersonLists, type PersonList } from './PersonLists';

type Received = { id: number; status: string; sent_at: string | null; queued_at: string; campaigns: { id: string; subject: string; template: Template } | null };

/** One person: details, every list and position they hold, birthday, and every email they were sent. */
export default async function ContactPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string }> }) {
  const { id } = await params;
  const { from = '' } = await searchParams;
  const { sb } = await requireExecutive();
  if (!sb || !/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const { data } = await sb.from('contacts').select(`${PERSON_FIELDS}, created_at`).eq('id', id).maybeSingle();
  if (!data) notFound();
  const contact = data as Contact & RawPerson & { created_at: string };

  const ctx = await loadContext(sb, await fellowshipRefs());
  const [entriesRes, positionsRes] = await Promise.all([
    sb.from('contact_list_members').select(MEMBER_FIELDS).eq('contact_id', id).is('deleted_at', null).order('created_at'),
    sb.from('contact_list_members').select('list_id, position').not('position', 'is', null).is('deleted_at', null).limit(5000),
  ]);
  const used = (positionsRes.data ?? []) as { list_id: string; position: string | null }[];
  const lists: PersonList[] = ctx.lists.flatMap((l) => {
    const rule = ruleFor(l.slug);
    return rule ? [listOptions(l, rule, used.filter((u) => u.list_id === l.id))] : [];
  });
  const entries = ((entriesRes.data ?? []) as RawMember[]).map((m) => ({
    slug: ctx.lists.find((l) => l.id === m.list_id)?.slug ?? '',
    member: toMember(ctx, m, contact),
  }));
  const base = baseOptions(ctx);

  // Email history: every newsletter or letter sent to their address, and their subscriber record if any.
  // By rpc (migration 0007), so the address isn't in a request URL.
  let received: Received[] = [];
  let subscriber: { id: number; status: string } | null = null;
  if (contact.email) {
    const [rec, sub] = await Promise.all([
      emailHistory(sb, contact.email),
      subscribersByEmail(sb, [contact.email], 'id, status').catch(() => []),
    ]);
    received = rec as unknown as Received[];
    subscriber = sub[0] ?? null;
  }

  const back = ctx.lists.find((l) => l.slug === from);
  const birthday = formatBirthday(contact.birthday_day, contact.birthday_month);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-headline-sm font-semibold break-words">{contact.title ? `${contact.title} ` : ''}{contact.full_name}</h1>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-body-md text-on-surface-variant">
          {contact.fellowship && <span>{contact.fellowship}</span>}
          {birthday ? <span className="inline-flex items-center gap-1"><Icon name="cake" size={16} /> {birthday}</span> : <span>No birthday on file</span>}
          {contact.unsubscribed_at && <StatusPill tone="warn">Unsubscribed {when(contact.unsubscribed_at)}</StatusPill>}
        </p>
      </div>

      {contact.deleted_at && <Notice tone="warn" title="This person is in Recently deleted">They were deleted {when(contact.deleted_at)}{contact.deleted_by ? ` by ${contact.deleted_by}` : ''}.</Notice>}

      <Panel title="Lists and positions">
        <PersonLists person={{ id: contact.id, name: `${contact.title ? `${contact.title} ` : ''}${contact.full_name}` }} base={base} lists={lists} entries={entries} />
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
