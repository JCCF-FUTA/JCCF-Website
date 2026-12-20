import Link from 'next/link';
import { getLists } from '@/lib/contacts/data';
import type { ContactList } from '@/lib/contacts/fields';
import { requireExecutive } from '../../guard';
import { AdminButton, Notice, PageTitle } from '../../ui';
import { field } from '../Fields';
import { HISTORY_FIELDS, HistoryList, type HistoryRow } from './HistoryList';

const PAGE = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
type Q = { list?: string; person?: string; actor?: string; from?: string; to?: string; page?: string };

/**
 * The change history: every add, change, removal, deletion, restore, seat replacement, import and export,
 * with the executive who did it. Filter by list, person, executive and date. A person is chosen by a link
 * (“Only this person”, or a contact's History tab), so no name is ever put in the address.
 */
export default async function HistoryPage({ searchParams }: { searchParams: Promise<Q> }) {
  const q = await searchParams;
  const { sb } = await requireExecutive();
  const list = /^[a-z0-9-]{1,80}$/.test(q.list ?? '') ? q.list! : '';
  const person = UUID.test(q.person ?? '') ? q.person! : '';
  const actor = (q.actor ?? '').slice(0, 254);
  const from = DATE.test(q.from ?? '') ? q.from! : '';
  const to = DATE.test(q.to ?? '') ? q.to! : '';
  const page = Math.max(0, Math.min(1000, Number(q.page) || 0));

  let rows: HistoryRow[] = [];
  let lists: ContactList[] = [];
  let actors: string[] = [];
  let personName = '';
  let total = 0;
  let problem = '';
  if (sb) {
    try {
      let query = sb.from('audit_log').select(HISTORY_FIELDS, { count: 'exact' });
      if (list) query = query.eq('list_slug', list);
      if (person) query = query.eq('contact_id', person);
      if (actor) query = query.eq('actor', actor);
      // Dates are Lagos days.
      if (from) query = query.gte('created_at', `${from}T00:00:00+01:00`);
      if (to) query = query.lte('created_at', `${to}T23:59:59.999+01:00`);
      const [res, l, a, p] = await Promise.all([
        query.order('created_at', { ascending: false }).order('id', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1),
        getLists(sb),
        sb.from('audit_log').select('actor').order('created_at', { ascending: false }).limit(2000),
        person ? sb.from('contacts').select('full_name').eq('id', person).maybeSingle() : Promise.resolve({ data: null }),
      ]);
      if (res.error) throw new Error(res.error.message);
      rows = (res.data ?? []) as HistoryRow[];
      total = res.count ?? rows.length;
      lists = l;
      actors = [...new Set(((a.data ?? []) as { actor: string }[]).map((r) => r.actor))].sort();
      personName = (p.data as { full_name?: string } | null)?.full_name ?? (person ? 'a person no longer in contacts' : '');
    } catch (e) {
      problem = (e as Error).message;
    }
  }

  const link = (over: Partial<Q>) => {
    const p = new URLSearchParams(Object.entries({ list, person, actor, from, to, ...over }).filter(([, v]) => v) as [string, string][]);
    return `/backoffice/contacts/history${p.size ? `?${p}` : ''}`;
  };
  const pages = Math.ceil(total / PAGE);

  return (
    <div className="flex flex-col gap-6">
      <PageTitle title="Change history" intro="Every change to the contact lists, newest first, with the executive who made it. When someone is deleted for good, their name, email and phone here become “Deleted person”." />
      {problem && <Notice tone="warn" title="The history couldn’t be loaded">{problem}. Run migration 0009 in Supabase (SETUP.md §4).</Notice>}

      <form method="get" className="grid gap-3 rounded-bo-xl border border-bo-line bg-bo-surface p-4 medium:grid-cols-2 expanded:grid-cols-5 expanded:items-end">
        {person && <input type="hidden" name="person" value={person} />}
        <label className="flex flex-col gap-1 text-bo-nav font-semibold">
          List
          <select name="list" defaultValue={list} className={field}>
            <option value="">Every list</option>
            {lists.map((l) => <option key={l.slug} value={l.slug}>{l.name}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-bo-nav font-semibold">
          Executive
          <select name="actor" defaultValue={actor} className={field}>
            <option value="">Anyone</option>
            {actors.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-bo-nav font-semibold">
          From
          <input type="date" name="from" defaultValue={from} className={field} />
        </label>
        <label className="flex flex-col gap-1 text-bo-nav font-semibold">
          To
          <input type="date" name="to" defaultValue={to} className={field} />
        </label>
        <div className="flex gap-2">
          <AdminButton icon="filter_list">Show</AdminButton>
          <AdminButton href="/backoffice/contacts/history" variant="text">Clear</AdminButton>
        </div>
      </form>

      {person && (
        <p className="flex flex-wrap items-center gap-2 text-bo-body">
          Only changes about <strong>{personName}</strong>
          <Link href={link({ person: '' })} className="state-layer inline-flex min-h-11 items-center rounded-bo-pill px-2 font-semibold text-bo-brand-strong">Show everyone</Link>
          {personName && !personName.startsWith('a person') && <Link href={`/backoffice/contacts/person/${person}`} className="font-semibold text-bo-brand-strong">Open their page</Link>}
        </p>
      )}
      <p className="text-bo-body text-bo-ink-muted">{total} {total === 1 ? 'change' : 'changes'}{pages > 1 ? `, page ${page + 1} of ${pages}` : ''}</p>

      <HistoryList rows={rows} lists={lists} />

      {pages > 1 && (
        <nav aria-label="Pages" className="flex items-center justify-between gap-3">
          {page > 0 ? <AdminButton href={link({ page: String(page - 1) })} variant="outlined" icon="chevron_left">Newer</AdminButton> : <span />}
          {page + 1 < pages ? <AdminButton href={link({ page: String(page + 1) })} variant="outlined" icon="chevron_right">Older</AdminButton> : <span />}
        </nav>
      )}
    </div>
  );
}
