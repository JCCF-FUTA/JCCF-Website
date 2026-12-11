import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Icon } from '@/components/ui/Icon';
import { REACH_BY, categoryOf, isOverdue } from '@/lib/contact/categories';
import { requireExecutive, when } from '../../guard';
import { AdminButton, Notice, Panel, StatusPill } from '../../ui';
import { addNote, archive, markAttended, markRead, markUnread, reopen, unarchive } from '../actions';
import { toMessage, whatsappLink } from '../data';

export default async function MessagePage({ params }: { params: Promise<{ id: string }> }) {
  const { sb, preview } = await requireExecutive();
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  if (!sb) {
    return <Notice title="Preview">{preview ? 'Supabase isn’t connected, so there are no messages to show.' : 'Could not load this message.'}</Notice>;
  }
  const { data } = await sb.from('contact_messages').select('*').eq('id', id).maybeSingle();
  if (!data) notFound();
  const m = toMessage(data);
  const counselling = m.category === 'counselling';
  const { data: notes } = counselling
    ? await sb.from('contact_message_notes').select('id, body, author, created_at').eq('message_id', id).order('created_at', { ascending: true })
    : { data: null };
  const email = m.email ?? (/@/.test(m.contact) ? m.contact : null);
  const reach = REACH_BY.find((r) => r.id === m.reachBy);
  const overdue = counselling && isOverdue(m.createdAt, m.attendedAt);
  const back = m.attendedAt ? '/backoffice/messages?tab=attended' : m.archivedAt ? '/backoffice/messages?tab=archived' : '/backoffice/messages';

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <Link href={back} className="inline-flex min-h-12 items-center gap-2 self-start text-label-lg font-semibold text-primary">
        <Icon name="arrow_back" size={20} /> All messages
      </Link>

      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill tone="neutral">{categoryOf(m.category).label}</StatusPill>
          {!m.readAt && <StatusPill tone="warn">Unread</StatusPill>}
          {m.archivedAt && <StatusPill tone="off">Archived</StatusPill>}
          {m.attendedAt && <StatusPill tone="ok">Attended to</StatusPill>}
        </div>
        <h1 className="text-headline-sm font-semibold">{m.subject}</h1>
        <p className="text-body-md text-on-surface-variant">{when(m.createdAt)}</p>
      </header>

      {overdue && (
        <Notice tone="warn" title="Waiting more than a week">
          Nobody has marked this counselling request as attended to. Reach out, then press <strong>Mark as attended to</strong>.
        </Notice>
      )}

      <Panel title="From">
        <dl className="grid gap-x-6 gap-y-3 text-body-lg medium:grid-cols-[auto_1fr]">
          <dt className="text-on-surface-variant">Name</dt>
          <dd className="font-semibold">{m.name}</dd>
          {email && (<><dt className="text-on-surface-variant">Email</dt><dd><a className="text-primary underline-offset-4 hover:underline" href={`mailto:${email}`}>{email}</a></dd></>)}
          {m.phone && (
            <>
              <dt className="text-on-surface-variant">Phone</dt>
              <dd className="flex flex-wrap gap-x-4">
                <a className="text-primary underline-offset-4 hover:underline" href={`tel:${m.phone.replace(/\s/g, '')}`}>{m.phone}</a>
                <a className="text-primary underline-offset-4 hover:underline" href={whatsappLink(m.phone)} target="_blank" rel="noopener noreferrer">WhatsApp<span className="sr-only"> (opens in a new tab)</span></a>
              </dd>
            </>
          )}
          {!email && !m.phone && m.contact && (<><dt className="text-on-surface-variant">Contact</dt><dd>{m.contact}</dd></>)}
          {m.organisation && (<><dt className="text-on-surface-variant">Organisation</dt><dd>{m.organisation}</dd></>)}
          {counselling && (<><dt className="text-on-surface-variant">Reach them by</dt><dd className="font-semibold">{reach?.label ?? 'Email'}</dd></>)}
        </dl>
      </Panel>

      <Panel title="Message">
        <p className="whitespace-pre-wrap text-body-lg">{m.message}</p>
      </Panel>

      <div className="flex flex-wrap gap-2">
        {m.readAt
          ? <form action={markUnread.bind(null, m.id)}><AdminButton variant="outlined" icon="mark_email_unread">Mark as unread</AdminButton></form>
          : <form action={markRead.bind(null, m.id)}><AdminButton icon="drafts">Mark as read</AdminButton></form>}
        {counselling ? (
          m.attendedAt
            ? <form action={reopen.bind(null, m.id)}><AdminButton variant="outlined" icon="undo">Reopen</AdminButton></form>
            : <form action={markAttended.bind(null, m.id)}><AdminButton icon="task_alt">Mark as attended to</AdminButton></form>
        ) : (
          m.archivedAt
            ? <form action={unarchive.bind(null, m.id)}><AdminButton variant="outlined" icon="unarchive">Move back to inbox</AdminButton></form>
            : <form action={archive.bind(null, m.id)}><AdminButton variant="outlined" icon="archive">Archive</AdminButton></form>
        )}
      </div>
      {m.attendedAt && (
        <p className="text-body-md text-on-surface-variant">Attended to {when(m.attendedAt)}{m.attendedBy ? ` by ${m.attendedBy}` : ''}.</p>
      )}

      {counselling && (
        <Panel title="Notes (executives only)">
          {notes?.length ? (
            <ol className="mb-5 flex flex-col gap-4">
              {notes.map((n) => (
                <li key={n.id} className="border-l-2 border-outline-variant pl-4">
                  <p className="whitespace-pre-wrap text-body-lg">{n.body}</p>
                  <p className="mt-1 text-body-sm text-on-surface-variant">{n.author} · {when(n.created_at)}</p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mb-5 text-body-md text-on-surface-variant">No notes yet. Notes can’t be edited or deleted, and are never emailed.</p>
          )}
          <form action={addNote.bind(null, m.id)} className="flex flex-col gap-3">
            <label htmlFor="note" className="text-label-lg font-semibold">Add note</label>
            <textarea id="note" name="body" required maxLength={2000} rows={3} className="w-full rounded-md border border-outline bg-transparent p-3 text-body-lg outline-none focus:border-2 focus:border-primary focus:p-[11px]" />
            <AdminButton icon="add" className="self-start">Add note</AdminButton>
          </form>
        </Panel>
      )}
    </div>
  );
}
