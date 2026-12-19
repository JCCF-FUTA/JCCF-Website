import Link from 'next/link';
import { notFound } from 'next/navigation';
import { subscribersByEmail } from '@/lib/newsletter/by-email';
import { LIST_KINDS } from '@/lib/newsletter/lists';
import { ConfirmButton } from '../../ConfirmButton';
import { requireExecutive, when } from '../../guard';
import { createCampaignFor } from '../../newsletters/actions';
import { AdminButton, Empty, Panel, StatusPill } from '../../ui';
import { deleteList, removeFromList, renameList, restoreList } from '../actions';
import { canRestore, restoreUntil, withoutDeleted } from '@/lib/soft-delete';
import { AddPeople } from '../ListForms';

type Member = { email: string; name: string | null; consent_note: string | null; created_at: string };
type Search = { q?: string; page?: string };

const PAGE = 100;
const STATUS: Record<string, { label: string; tone: 'ok' | 'off' | 'warn' }> = {
  active: { label: 'Active', tone: 'ok' },
  unsubscribed: { label: 'Unsubscribed', tone: 'off' },
  bounced: { label: 'Bounced', tone: 'warn' },
  complained: { label: 'Marked as spam', tone: 'warn' },
};
const field = 'h-10 rounded-lg border border-outline bg-surface px-3 text-body-md text-on-surface outline-none focus:border-2 focus:border-primary focus:px-[11px]';

/** One email list: who's on it, add people four ways, rename, export, write to it, delete. */
export default async function ListPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Search> }) {
  const { id } = await params;
  const { sb } = await requireExecutive();
  if (!sb || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sp = await searchParams;
  const q = (sp.q ?? '').replace(/[,()%*\\]/g, ' ').trim().slice(0, 80);
  const page = Math.max(1, Number(sp.page) || 1);

  const { data: list } = await sb.from('audiences').select('id, name, kind, created_by, created_at, audience_members(count)').eq('id', id).in('kind', [...LIST_KINDS]).maybeSingle();
  if (!list) notFound();
  // A deleted list (migration 0019) shows a notice and Restore instead of its people.
  const { data: gone } = await sb.from('audiences').select('deleted_at, deleted_by').eq('id', id).not('deleted_at', 'is', null).maybeSingle();
  if (gone) {
    const g = gone as { deleted_at: string; deleted_by: string | null };
    return (
      <div className="flex flex-col gap-6">
        <Panel title={list.name}>
          <p className="text-body-md text-on-surface-variant">This list was deleted{g.deleted_by ? ` by ${g.deleted_by}` : ''}. {canRestore(g.deleted_at) ? `You can restore it until ${restoreUntil(g.deleted_at)}.` : 'It can no longer be restored here.'}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {canRestore(g.deleted_at) && <form action={restoreList.bind(null, id)}><AdminButton icon="restore">Restore this list</AdminButton></form>}
            <AdminButton href="/backoffice/lists" variant="text">Back to email lists</AdminButton>
          </div>
        </Panel>
      </div>
    );
  }
  const total = (list.audience_members as { count: number }[])[0]?.count ?? 0;

  // A search goes by rpc (migration 0007): what's typed may be an address, so it isn't put in a request URL.
  const mq = q
    ? sb.rpc('audience_members_search', { p_audience_id: id, p_q: q }, { count: 'exact' }).select('email, name, consent_note, created_at')
    : sb.from('audience_members').select('email, name, consent_note, created_at', { count: 'exact' }).eq('audience_id', id);
  const [membersRes, othersRes, subsRes] = await Promise.all([
    mq.order('created_at', { ascending: false }).order('email').range((page - 1) * PAGE, page * PAGE - 1),
    withoutDeleted((alive) => { const q = sb.from('audiences').select('id, name, audience_members(count)').in('kind', [...LIST_KINDS]).neq('id', id); return (alive ? q.is('deleted_at', null) : q).order('name'); }),
    sb.from('newsletter_subscribers').select('id', { count: 'exact', head: true }).eq('status', 'active').eq('on_newsletter', true),
  ]);
  const members = (membersRes.data ?? []) as Member[];
  const matching = membersRes.count ?? 0;
  const pages = Math.ceil(matching / PAGE);
  const others = ((othersRes.data ?? []) as { id: string; name: string; audience_members: { count: number }[] }[])
    .map((l) => ({ id: l.id, name: l.name, count: l.audience_members[0]?.count ?? 0 }));

  // Each person's contact record (status, and a link to their history), for this page only.
  const contacts = new Map<string, { id: number; status: string }>();
  if (members.length) {
    for (const s of await subscribersByEmail(sb, members.map((m) => m.email)).catch(() => [])) contacts.set(String(s.email).toLowerCase(), { id: s.id, status: s.status });
  }
  const qs = (over: Search) => {
    const p = new URLSearchParams(Object.entries({ q, ...over }).filter(([, v]) => v) as [string, string][]).toString();
    return `/backoffice/lists/${id}${p ? `?${p}` : ''}`;
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 medium:flex-row medium:items-end medium:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-headline-sm font-semibold break-words">{list.name}</h1>
          <p className="text-body-md text-on-surface-variant">
            {total} {total === 1 ? 'person' : 'people'} · {list.kind === 'imported' ? 'imported' : 'made'} {when(list.created_at)}{list.created_by ? ` by ${list.created_by}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <form action={createCampaignFor.bind(null, id)}><AdminButton icon="edit" disabled={!total}>Write to this list</AdminButton></form>
          <AdminButton href={`/backoffice/lists/${id}/export`} icon="download" variant="outlined" external>Export CSV</AdminButton>
        </div>
      </div>

      <Panel title="Add people">
        <AddPeople listId={id} otherLists={others} subscribers={subsRes.count ?? 0} />
      </Panel>

      <Panel title="People on this list">
        <div className="flex flex-col gap-4">
          <form method="get" className="flex flex-wrap items-end gap-3" role="search" aria-label="Search this list">
            <label className="flex min-w-56 flex-1 flex-col gap-1 text-label-lg font-semibold">
              Search
              <input name="q" defaultValue={q} placeholder="Email or name" className={field} />
            </label>
            <AdminButton icon="search" variant="outlined">Search</AdminButton>
            {q && <AdminButton href={`/backoffice/lists/${id}`} variant="text">Clear</AdminButton>}
          </form>
          {!members.length ? (
            <Empty>{q ? 'Nobody matches.' : 'Nobody on this list yet. Add people above.'}</Empty>
          ) : (
            <div>
              <p className="mb-2 text-body-sm text-on-surface-variant" aria-live="polite">{matching} {q ? 'match' : matching === 1 ? 'person' : 'people'}{pages > 1 ? ` · page ${page} of ${pages}` : ''}</p>
              <div className="overflow-x-auto rounded-xl border border-outline-variant">
                <table className="w-full text-left text-body-md">
                  <thead>
                    <tr className="border-b border-outline-variant text-on-surface-variant">
                      {['Person', 'Status', 'Added', ''].map((h, i) => <th key={i} className="p-3 font-semibold">{h || <span className="sr-only">Actions</span>}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {members.map((m) => {
                      const c = contacts.get(m.email.toLowerCase());
                      return (
                        <tr key={m.email} className="border-b border-outline-variant align-top last:border-0">
                          <td className="p-3">
                            {c ? <Link href={`/backoffice/subscribers/${c.id}`} className="break-all font-semibold text-primary">{m.email}</Link> : <span className="break-all">{m.email}</span>}
                            {m.name && <span className="block text-body-sm text-on-surface-variant">{m.name}</span>}
                          </td>
                          <td className="p-3">
                            {c ? <StatusPill tone={STATUS[c.status]?.tone ?? 'off'}>{STATUS[c.status]?.label ?? c.status}</StatusPill>
                              : <span className="text-body-sm text-on-surface-variant">Not emailed yet</span>}
                          </td>
                          <td className="p-3 whitespace-nowrap">{when(m.created_at)}</td>
                          <td className="p-3 text-right">
                            <form action={removeFromList.bind(null, id, m.email)}>
                              <ConfirmButton question={`Take ${m.email} off “${list.name}”? Their contact record and any unsubscribe are kept.`} icon="person_remove">Remove</ConfirmButton>
                            </form>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {pages > 1 && (
                <nav aria-label="Pages" className="mt-3 flex gap-2">
                  {page > 1 && <AdminButton href={qs({ page: String(page - 1) })} icon="arrow_back" variant="outlined">Previous</AdminButton>}
                  {page < pages && <AdminButton href={qs({ page: String(page + 1) })} variant="outlined">Next <span aria-hidden>→</span></AdminButton>}
                </nav>
              )}
            </div>
          )}
        </div>
      </Panel>

      <Panel title="List settings">
        <div className="flex flex-col gap-5">
          <form action={renameList.bind(null, id)} className="flex flex-wrap items-end gap-3">
            <label className="flex min-w-56 flex-1 flex-col gap-1 text-label-lg font-semibold">
              Name
              <input name="name" defaultValue={list.name} maxLength={80} required className={field} />
            </label>
            <AdminButton variant="outlined">Rename</AdminButton>
          </form>
          <form action={deleteList.bind(null, id)}>
            <ConfirmButton question={`Delete the list “${list.name}”? The people stay in your contacts, and anyone who unsubscribed stays unsubscribed. You can restore it from Recently deleted for 30 days.`} icon="delete" className="text-error">Delete this list</ConfirmButton>
          </form>
        </div>
      </Panel>
    </div>
  );
}
