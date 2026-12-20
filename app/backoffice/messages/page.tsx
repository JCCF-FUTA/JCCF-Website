import Link from 'next/link';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';
import { CATEGORIES, COUNSELLING_OVERDUE_DAYS, REACH_BY, isOverdue } from '@/lib/contact/categories';
import { requireExecutive, when } from '../guard';
import { Empty, PageTitle, StatusPill } from '../ui';
import { toMessage, type InboxMessage } from './data';

const TABS = [
  { id: 'inbox', label: 'Inbox', empty: 'Nothing waiting.' },
  { id: 'attended', label: 'Attended', empty: 'No counselling requests have been marked as attended to yet.' },
  { id: 'archived', label: 'Archived', empty: 'Nothing archived.' },
] as const;
type Tab = (typeof TABS)[number]['id'];

const inTab = (m: InboxMessage, tab: Tab) =>
  tab === 'attended' ? Boolean(m.attendedAt) : tab === 'archived' ? Boolean(m.archivedAt) : !m.attendedAt && !m.archivedAt;

const daysWaiting = (iso: string) => Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);

export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { sb } = await requireExecutive();
  const asked = (await searchParams).tab;
  const tab: Tab = TABS.some((t) => t.id === asked) ? (asked as Tab) : 'inbox';
  const { data, error } = sb
    ? await sb.from('contact_messages').select('*').order('created_at', { ascending: false }).limit(500)
    : { data: [], error: null };
  const all = (data ?? []).map(toMessage);
  const shown = all.filter((m) => inTab(m, tab));
  const groups = CATEGORIES.map((c) => ({ ...c, items: shown.filter((m) => m.category === c.id) })).filter((g) => g.items.length);
  const counts = Object.fromEntries(TABS.map((t) => [t.id, all.filter((m) => inTab(m, t.id)).length])) as Record<Tab, number>;

  return (
    <div>
      <PageTitle
        title="Messages"
        intro={<>From the contact form, newest first. Counselling messages are kept permanently and seen only by the backoffice accounts; ones waiting more than {COUNSELLING_OVERDUE_DAYS} days are highlighted. Don’t copy them into email or chats.</>}
      />

      <nav aria-label="Message folders" className="mb-6 flex gap-1 overflow-x-auto border-b border-bo-line">
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={t.id === 'inbox' ? '/backoffice/messages' : `/backoffice/messages?tab=${t.id}`}
            aria-current={tab === t.id ? 'page' : undefined}
            className={cn(
              '-mb-px inline-flex min-h-12 items-center gap-2 border-b-2 px-4 text-bo-nav font-semibold',
              tab === t.id ? 'border-bo-ink text-bo-brand-strong' : 'border-transparent text-bo-ink-muted hover:text-bo-ink',
            )}
          >
            {t.label}
            <span className="tabular-nums text-bo-small font-normal">{counts[t.id]}</span>
          </Link>
        ))}
      </nav>

      {error && <p className="mb-4 text-bo-danger">Could not load messages.</p>}
      {!groups.length ? (
        <Empty>{TABS.find((t) => t.id === tab)!.empty}</Empty>
      ) : (
        <div className="flex flex-col gap-10">
          {groups.map((g) => {
            const unread = g.items.filter((m) => !m.readAt).length;
            return (
              <section key={g.id} aria-labelledby={`group-${g.id}`}>
                <h2 id={`group-${g.id}`} className="mb-3 flex items-baseline gap-3 text-bo-title font-semibold">
                  {g.label}
                  <span className="text-bo-body font-normal text-bo-ink-muted">
                    {g.items.length}{unread ? `, ${unread} unread` : ''}
                  </span>
                </h2>
                <ul className="flex flex-col gap-2">
                  {g.items.map((m) => <Row key={m.id} m={m} />)}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Row({ m }: { m: InboxMessage }) {
  const counselling = m.category === 'counselling';
  const overdue = counselling && isOverdue(m.createdAt, m.attendedAt);
  const unread = !m.readAt;
  return (
    <li>
      <Link
        href={`/backoffice/messages/${m.id}`}
        className={cn(
          'state-layer flex gap-3 rounded-bo-md border bg-bo-surface p-4 medium:p-5',
          overdue ? 'border-bo-danger bg-bo-danger-tint/40' : 'border-bo-line',
        )}
      >
        <span aria-hidden="true" className={cn('mt-2 size-2.5 shrink-0 rounded-bo-pill', unread ? 'bg-bo-ink' : 'bg-transparent')} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className={cn('text-bo-body-strong', unread ? 'font-bold' : 'font-medium')}>{m.name}</span>
            {unread && <span className="sr-only">(unread)</span>}
            {overdue && <StatusPill tone="warn"><Icon name="schedule" size={16} /> Waiting {daysWaiting(m.createdAt)} days</StatusPill>}
            {m.attendedAt && <StatusPill tone="ok">Attended {when(m.attendedAt)}</StatusPill>}
            <span className="ml-auto text-bo-small text-bo-ink-muted">{when(m.createdAt)}</span>
          </div>
          <p className={cn('truncate text-bo-body', unread && 'font-semibold')}>{m.subject}</p>
          {counselling ? (
            <p className="text-bo-body text-bo-ink-muted">
              Reach by {REACH_BY.find((r) => r.id === m.reachBy)?.label.toLowerCase() ?? 'email'}. Open to read.
            </p>
          ) : (
            <p className="line-clamp-2 text-bo-body text-bo-ink-muted">{m.message}</p>
          )}
        </div>
      </Link>
    </li>
  );
}
