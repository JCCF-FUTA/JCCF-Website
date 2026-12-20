import type { SupabaseClient } from '@supabase/supabase-js';
import Link from 'next/link';
import { withoutDeleted } from '@/lib/soft-delete';
import { sanityWriteClient } from '@/lib/sanity/write';
import { Button, Card, EmptyState, PageHeader } from '@/components/backoffice/ui';
import { inputClass } from '@/components/backoffice/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { requireExecutive } from '../guard';

export const dynamic = 'force-dynamic';

type Hit = { id: string; title: string; line?: string; href: string };
type Group = { key: string; label: string; hits: Hit[]; more?: { label: string; href: string } };

const LIMIT = 6;
/** Lower case, accents off: "Adébáyọ̀" finds "adebayo". */
const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const has = (hay: (string | null | undefined)[], q: string) => hay.some((h) => h && norm(h).includes(q));

/**
 * Search the back office: programmes, sermons, people (subscribers and the contact lists), messages and
 * opportunities. Prayer requests and contact messages are never searched here (they stay in Inbox).
 * What's typed doesn't go into other services' addresses: subscribers go through the same rpc as their page,
 * and the rest are filtered here.
 */
export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { sb } = await requireExecutive();
  const raw = ((await searchParams).q ?? '').trim().slice(0, 80);
  const q = norm(raw);
  const groups = q.length >= 2 ? await search(sb, q, raw) : [];
  const total = groups.reduce((n, g) => n + g.hits.length, 0);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Search" line="Programmes, sermons, people, messages and opportunities. Prayer requests and contact messages stay in Inbox." />
      <form role="search" className="flex flex-col gap-2 min-[40rem]:flex-row">
        <label htmlFor="search-q" className="sr-only">Search the back office</label>
        <input id="search-q" name="q" type="search" defaultValue={raw} autoFocus placeholder="A title, a name or an email" className={`${inputClass} min-[40rem]:max-w-md`} />
        <Button icon="search">Search</Button>
      </form>

      {raw && q.length < 2 && <p className="text-bo-body text-bo-ink-muted">Type at least two letters.</p>}
      {q.length >= 2 && total === 0 && (
        <EmptyState title={`Nothing found for “${raw}”`}>Try part of a name or a title, or open the list itself from the menu.</EmptyState>
      )}
      {total > 0 && (
        <>
          <p className="text-bo-small text-bo-ink-muted" role="status">{total} {total === 1 ? 'result' : 'results'} for “{raw}”</p>
          <div className="grid gap-4 min-[64rem]:grid-cols-2 min-[48rem]:gap-6">
            {groups.filter((g) => g.hits.length).map((g) => (
              <Card key={g.key} title={g.label} titleId={`search-${g.key}`}>
                <ul className="divide-y divide-bo-line">
                  {g.hits.map((h) => (
                    <li key={h.id}>
                      <Link href={h.href} className="flex min-h-11 items-center justify-between gap-3 py-2 hover:text-bo-brand-strong">
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate text-bo-body-strong">{h.title}</span>
                          {h.line && <span className="truncate text-bo-small text-bo-ink-muted">{h.line}</span>}
                        </span>
                        <Icon name="chevron_right" size={20} className="text-bo-ink-muted" />
                      </Link>
                    </li>
                  ))}
                </ul>
                {g.more && <Button href={g.more.href} variant="text" className="mt-2 -ml-3">{g.more.label}</Button>}
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

const settle = async <T,>(p: PromiseLike<T> | null): Promise<T | null> => {
  if (!p) return null;
  try { return await p; } catch { return null; }
};

async function search(sb: SupabaseClient | null, q: string, raw: string): Promise<Group[]> {
  const client = sanityWriteClient();
  const safe = raw.replace(/[,()%*\\]/g, ' ').trim();
  const [content, subs, contacts, campaigns, opps] = await Promise.all([
    settle(client?.fetch<{ _id: string; _type: 'programme' | 'sermon'; title: string; preacher?: string; start?: string }[]>(
      `*[_type in ["programme", "sermon"] && !(_id in path("drafts.**"))]{ _id, _type, title, preacher, start }`) ?? null),
    sb && safe ? settle(sb.rpc('newsletter_subscribers_search', { p_q: safe }).select('id, email, name').limit(LIMIT)) : null,
    sb ? settle(withoutDeleted((alive) => { const x = sb.from('contacts').select('id, full_name, fellowship').limit(5000); return alive ? x.is('deleted_at', null) : x; })) : null,
    sb ? settle(withoutDeleted((alive) => { const x = sb.from('campaigns').select('id, subject, status').neq('template', 'automatic').order('created_at', { ascending: false }).limit(500); return alive ? x.is('deleted_at', null) : x; })) : null,
    sb ? settle(withoutDeleted((alive) => { const x = sb.from('opportunities').select('id, title, status, sponsor').limit(3000); return alive ? x.is('deleted_at', null) : x; })) : null,
  ]);

  const items = content ?? [];
  const programmes = items.filter((x) => x._type === 'programme' && has([x.title], q));
  const sermons = items.filter((x) => x._type === 'sermon' && has([x.title, x.preacher], q));
  const people = ((contacts?.data ?? []) as { id: string; full_name: string | null; fellowship: string | null }[]).filter((c) => has([c.full_name], q));
  const subRows = (subs?.data ?? []) as unknown as { id: string; email: string; name: string | null }[];
  const camps = ((campaigns?.data ?? []) as { id: string; subject: string | null; status: string }[]).filter((c) => has([c.subject], q));
  const opRows = ((opps?.data ?? []) as { id: string; title: string; status: string; sponsor: string | null }[]).filter((o) => has([o.title, o.sponsor], q));
  const yr = (iso?: string) => (iso ? new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'Africa/Lagos' }).format(new Date(iso)) : undefined);
  const more = (n: number, label: string, href: string) => (n > LIMIT ? { label: `See all ${n} in ${label}`, href } : undefined);

  return [
    { key: 'programmes', label: 'Programmes', hits: programmes.slice(0, LIMIT).map((p) => ({ id: p._id, title: p.title, line: yr(p.start), href: `/backoffice/programmes/${p._id}` })), more: more(programmes.length, 'Programmes', '/backoffice/programmes') },
    { key: 'sermons', label: 'Sermons', hits: sermons.slice(0, LIMIT).map((s) => ({ id: s._id, title: s.title, line: s.preacher, href: `/backoffice/sermons/${s._id}` })), more: more(sermons.length, 'Sermons', '/backoffice/sermons') },
    { key: 'people', label: 'People on the lists', hits: people.slice(0, LIMIT).map((p) => ({ id: p.id, title: p.full_name ?? 'No name', line: p.fellowship ?? undefined, href: `/backoffice/contacts/person/${p.id}` })), more: more(people.length, 'Lists', '/backoffice/contacts') },
    { key: 'subscribers', label: 'Subscribers', hits: subRows.map((s) => ({ id: s.id, title: s.name?.trim() || s.email, line: s.name ? s.email : undefined, href: `/backoffice/subscribers/${s.id}` })), more: subRows.length >= LIMIT ? { label: 'Search all subscribers', href: `/backoffice/subscribers?q=${encodeURIComponent(safe)}` } : undefined },
    { key: 'messages', label: 'Messages', hits: camps.slice(0, LIMIT).map((c) => ({ id: c.id, title: c.subject?.trim() || 'Untitled message', line: c.status.replace(/_/g, ' '), href: `/backoffice/newsletters/${c.id}` })), more: more(camps.length, 'Messages', '/backoffice/newsletters') },
    { key: 'opportunities', label: 'Opportunities', hits: opRows.slice(0, LIMIT).map((o) => ({ id: o.id, title: o.title, line: o.sponsor ?? o.status, href: o.status === 'suggested' ? '/backoffice/scholarships?tab=review' : '/backoffice/scholarships?tab=all' })), more: more(opRows.length, 'Opportunities', '/backoffice/scholarships?tab=all') },
  ];
}
