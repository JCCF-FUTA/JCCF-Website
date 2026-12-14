import Link from 'next/link';
import { integrations } from '@/lib/integrations';
import { sourceLabel } from '@/lib/newsletter/contacts';
import { requireExecutive, when } from '../guard';
import { AdminButton, Empty, Notice, PageTitle, Panel, StatusPill } from '../ui';
import { AddSubscriber, ImportContacts } from './SubscriberForms';
import { RowActions } from './RowActions';
import { SyncButton } from './SyncButton';
import { LIST_KINDS } from '@/lib/newsletter/lists';

type Row = { id: number; email: string; name: string | null; first_name: string | null; source: string | null; status: string; on_newsletter: boolean; created_at: string; unsubscribed_at: string | null };
type Search = { q?: string; status?: string; list?: string; source?: string; page?: string };

const PAGE = 100;
const STATUSES = { active: 'Active', unsubscribed: 'Unsubscribed', bounced: 'Bounced', complained: 'Marked as spam' } as const;
const tone = (s: string) => (s === 'active' ? 'ok' : s === 'unsubscribed' ? 'off' : 'warn') as 'ok' | 'off' | 'warn';
const field = 'h-10 rounded-lg border border-outline bg-surface px-3 text-body-md text-on-surface outline-none focus:border-2 focus:border-primary focus:px-[11px]';

export default async function SubscribersPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { sb } = await requireExecutive();
  const sp = await searchParams;
  const q = (sp.q ?? '').replace(/[,()%*\\]/g, ' ').trim().slice(0, 80);
  const status = sp.status && sp.status in STATUSES ? sp.status : '';
  const list = sp.list === 'others' || sp.list === 'all' ? sp.list : 'newsletter';
  const source = ['website', 'manual', 'import', 'letter'].includes(sp.source ?? '') ? sp.source! : '';
  const page = Math.max(1, Number(sp.page) || 1);

  let rows: Row[] = [];
  let total = 0;
  let active: number | null = null;
  let unsynced = 0;
  let listCount = 0;
  let noFirstName: number | null = null;
  let dbError = '';
  if (sb) {
    // A search goes by rpc (migration 0007): what's typed may be an address, so it isn't put in a request URL.
    const columns = 'id, email, name, first_name, source, status, on_newsletter, created_at, unsubscribed_at';
    let query = q
      ? sb.rpc('newsletter_subscribers_search', { p_q: q }, { count: 'exact' }).select(columns)
      : sb.from('newsletter_subscribers').select(columns, { count: 'exact' });
    if (list === 'newsletter') query = query.eq('on_newsletter', true);
    if (list === 'others') query = query.eq('on_newsletter', false);
    if (status) query = query.eq('status', status);
    if (source === 'website') query = query.not('source', 'in', '(manual,import,letter)');
    else if (source) query = query.eq('source', source);
    const [res, act, sync, aud, unnamed] = await Promise.all([
      query.order('created_at', { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1),
      sb.from('newsletter_subscribers').select('id', { count: 'exact', head: true }).eq('status', 'active').eq('on_newsletter', true),
      integrations.brevoList ? sb.from('newsletter_subscribers').select('id', { count: 'exact', head: true }).is('brevo_synced_at', null).eq('status', 'active').eq('on_newsletter', true) : null,
      sb.from('audiences').select('id', { count: 'exact', head: true }).in('kind', [...LIST_KINDS]),
      sb.from('newsletter_subscribers').select('id', { count: 'exact', head: true }).eq('status', 'active').eq('on_newsletter', true).is('first_name', null),
    ]);
    noFirstName = unnamed.error ? null : unnamed.count ?? 0;
    if (res.error) dbError = res.error.message;
    rows = (res.data ?? []) as Row[];
    total = res.count ?? 0;
    active = act.error ? null : act.count ?? 0;
    unsynced = sync?.count ?? 0;
    listCount = aud.count ?? 0;
  }

  const qs = (over: Partial<Search>) => {
    const p = new URLSearchParams(Object.entries({ q, status, list: list === 'newsletter' ? '' : list, source, ...over }).filter(([, v]) => v) as [string, string][]);
    const s = p.toString();
    return `/backoffice/subscribers${s ? `?${s}` : ''}`;
  };
  const filtered = Boolean(q || status || source || list !== 'newsletter');
  const pages = Math.ceil(total / PAGE);

  return (
    <div className="flex flex-col gap-6">
      <PageTitle
        title="Subscribers"
        intro={active == null ? 'Everyone the newsletter goes to.' : <>{`${active} active subscriber${active === 1 ? '' : 's'} receive the newsletter. People join from the sign-up band on every page of the website, or you add them here.`}{noFirstName ? ` ${noFirstName} ${noFirstName === 1 ? 'has' : 'have'} no first name yet, so emails greet them as “Dear friend” until they add one from “Manage your emails”.` : ''}</>}
        actions={<AdminButton href="/backoffice/subscribers/export" icon="download" variant="outlined" external>Export CSV</AdminButton>}
      />

      {!sb && <Notice tone="warn" title="Supabase isn’t connected">The list appears here once Supabase is set up (SETUP.md §4).</Notice>}
      {dbError && <Notice tone="warn" title="The subscriber list couldn’t be read">{dbError}. Run <code>supabase/migrations/0003_newsletter_tool.sql</code> in the Supabase SQL editor.</Notice>}

      <div className="grid gap-4 expanded:grid-cols-2">
        <AddSubscriber disabled={!sb} />
        <ImportContacts disabled={!sb} />
      </div>

      {integrations.brevoList && unsynced > 0 && (
        <Notice title={`${unsynced} subscriber${unsynced === 1 ? '' : 's'} not copied to the Brevo list yet`}>
          <p className="mb-3">Sending doesn’t need this list; it only keeps Brevo’s copy up to date.</p>
          <SyncButton count={unsynced} />
        </Notice>
      )}

      <form method="get" className="flex flex-wrap items-end gap-3" role="search" aria-label="Filter subscribers">
        <label className="flex min-w-56 flex-1 flex-col gap-1 text-label-lg font-semibold">
          Search
          <input name="q" defaultValue={q} placeholder="Email or name" className={field} />
        </label>
        <label className="flex flex-col gap-1 text-label-lg font-semibold">
          Who
          <select name="list" defaultValue={list === 'newsletter' ? '' : list} className={field}>
            <option value="">On the newsletter</option>
            <option value="others">Only sent letters</option>
            <option value="all">Everyone</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-label-lg font-semibold">
          Status
          <select name="status" defaultValue={status} className={field}>
            <option value="">Any</option>
            {Object.entries(STATUSES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-label-lg font-semibold">
          Joined from
          <select name="source" defaultValue={source} className={field}>
            <option value="">Anywhere</option>
            <option value="website">Website</option>
            <option value="manual">Added by hand</option>
            <option value="import">Imported</option>
            <option value="letter">Sent a letter</option>
          </select>
        </label>
        <AdminButton icon="filter_list" variant="outlined">Filter</AdminButton>
        {filtered && <AdminButton href="/backoffice/subscribers" variant="text">Clear</AdminButton>}
      </form>

      {!rows.length ? (
        <Empty>{filtered ? 'Nobody matches these filters.' : 'No subscribers yet.'}</Empty>
      ) : (
        <div>
          <p className="mb-2 text-body-sm text-on-surface-variant" aria-live="polite">
            {total} {filtered ? 'match' : 'on the newsletter'}{pages > 1 ? ` · page ${page} of ${pages}` : ''}
          </p>
          <div className="overflow-x-auto rounded-xl border border-outline-variant bg-surface">
            <table className="w-full text-left text-body-md">
              <thead>
                <tr className="border-b border-outline-variant text-on-surface-variant">
                  {['Email', 'Status', 'Joined from', 'Joined', ''].map((h, i) => <th key={i} className="p-3 font-semibold">{h || <span className="sr-only">Actions</span>}</th>)}
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id} className="border-b border-outline-variant last:border-0">
                    <td className="p-3">
                      <Link href={`/backoffice/subscribers/${s.id}`} className="break-all font-semibold text-primary">{s.email}</Link>
                      {(s.first_name || s.name) && <span className="block text-body-sm text-on-surface-variant">{s.first_name ? <>Greeted as <span className="font-semibold text-on-surface">{s.first_name}</span>{s.name ? ` · ${s.name}` : ''}</> : s.name}</span>}
                    </td>
                    <td className="p-3">
                      <StatusPill tone={tone(s.status)}>{STATUSES[s.status as keyof typeof STATUSES] ?? s.status}</StatusPill>
                      {!s.on_newsletter && <span className="block pt-1 text-body-sm text-on-surface-variant">Not on the newsletter</span>}
                    </td>
                    <td className="p-3">{sourceLabel(s.source)}</td>
                    <td className="p-3 whitespace-nowrap">{when(s.created_at)}</td>
                    <td className="p-3 text-right"><RowActions id={s.id} email={s.email} active={s.status === 'active'} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pages > 1 && (
            <nav aria-label="Pages" className="mt-3 flex gap-2">
              {page > 1 && <AdminButton href={qs({ page: String(page - 1) })} icon="arrow_back" variant="outlined">Newer</AdminButton>}
              {page < pages && <AdminButton href={qs({ page: String(page + 1) })} variant="outlined">Older <span aria-hidden>→</span></AdminButton>}
            </nav>
          )}
        </div>
      )}

      <Panel title="Email lists">
        <p className="mb-4 text-body-md text-on-surface-variant">
          {listCount ? `${listCount} list${listCount === 1 ? '' : 's'} for letters to smaller groups. ` : 'Groups for letters to smaller groups, such as unit coordinators. '}
          People on a list don’t get the newsletter unless they’re subscribed too.
        </p>
        <AdminButton href="/backoffice/lists" icon="list_alt" variant="outlined">{listCount ? 'Open email lists' : 'Make a list'}</AdminButton>
      </Panel>

      <p className="text-body-sm text-on-surface-variant">
        Unsubscribed, bounced and spam-marked addresses are kept so they are never emailed again. <Link href="/backoffice/newsletters" className="font-semibold text-primary">Write a newsletter</Link>
      </p>
    </div>
  );
}
