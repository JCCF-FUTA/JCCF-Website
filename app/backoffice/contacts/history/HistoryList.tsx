import Link from 'next/link';
import type { ContactList } from '@/lib/contacts/fields';
import { when } from '../../guard';
import { Empty, StatusPill } from '../../ui';

export type HistoryRow = { id: number; actor: string; action: string; list_slug: string | null; contact_id: string | null; summary: string; created_at: string };
export const HISTORY_FIELDS = 'id, actor, action, list_slug, contact_id, summary, created_at';

const TONE: Record<string, 'ok' | 'off' | 'warn' | 'neutral'> = {
  added: 'ok', restored: 'ok', imported: 'ok', changed: 'neutral', exported: 'neutral',
  'removed from list': 'off', 'replaced in seat': 'warn', deleted: 'warn', 'deleted permanently': 'warn',
};
const LABEL: Record<string, string> = {
  added: 'Added', changed: 'Changed', 'removed from list': 'Removed', deleted: 'Deleted', restored: 'Restored',
  imported: 'Imported', exported: 'Exported', 'replaced in seat': 'Replaced', 'deleted permanently': 'Deleted for good',
};

/** Change history entries, newest first: when, who, what. Plain sentences written when the change was made. */
export function HistoryList({ rows, lists, personLinks = true }: { rows: HistoryRow[]; lists: ContactList[]; personLinks?: boolean }) {
  if (!rows.length) return <Empty>Nothing in the history matches.</Empty>;
  return (
    <ol className="flex flex-col divide-y divide-bo-line rounded-bo-md border border-bo-line bg-bo-surface">
      {rows.map((r) => {
        const list = lists.find((l) => l.slug === r.list_slug);
        return (
          <li key={r.id} className="flex flex-col gap-1 p-3 medium:flex-row medium:items-start medium:gap-4">
            <span className="flex shrink-0 flex-col text-bo-small text-bo-ink-muted medium:w-44">
              <time dateTime={new Date(r.created_at).toISOString()}>{when(new Date(r.created_at).toISOString())}</time>
              <span className="break-all">{r.actor}</span>
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="flex flex-wrap items-center gap-2">
                <StatusPill tone={TONE[r.action] ?? 'off'}>{LABEL[r.action] ?? r.action}</StatusPill>
                {list && <Link href={`/backoffice/contacts/${list.slug}`} className="text-bo-small font-semibold text-bo-brand-strong">{list.name}</Link>}
              </span>
              <span className="text-bo-body break-words">{r.summary}</span>
              {personLinks && r.contact_id && r.action !== 'deleted permanently' && (
                <Link href={`/backoffice/contacts/history?person=${r.contact_id}`} className="self-start text-bo-small font-semibold text-bo-brand-strong">Only this person</Link>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
