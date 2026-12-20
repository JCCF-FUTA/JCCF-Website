import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';
import { RowMenu } from './RowMenu';

export type Column<T> = {
  key: string;
  header: string;
  cell: (row: T) => React.ReactNode;
  className?: string;
  /** Left out of the phone card (the card shows it another way, or it doesn't matter there). */
  hideOnCard?: boolean;
};

/**
 * DataTable: a list of records. Search pill and filter pills above; a `surface-muted` header row and `line`
 * rules; a ⋯ menu per row (Delete last, always confirms, soft delete). At most 6 columns.
 * Under 640px every row becomes a card: the first column is its title, the rest label and value (or `card`
 * draws it). The page never scrolls sideways; a wide table scrolls inside its own box.
 */
export function DataTable<T>({ label, columns, rows, rowKey, rowId, highlight, menu, menuLabel, card, search, filters, empty, footer }: {
  /** What the table lists, for screen readers ("Messages"). */
  label: string;
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  /** An anchor for the row (links such as #opp-123 land on it). */
  rowId?: (row: T) => string | undefined;
  /** Rows to tint, e.g. the one just saved. */
  highlight?: (row: T) => boolean;
  /** The ⋯ menu's items for a row (null: no menu on that row). Delete goes last. */
  menu?: (row: T) => React.ReactNode;
  menuLabel?: (row: T) => string;
  card?: (row: T) => React.ReactNode;
  search?: { action: string; name?: string; value?: string; placeholder: string; hidden?: Record<string, string> };
  filters?: React.ReactNode;
  empty?: React.ReactNode;
  footer?: React.ReactNode;
}) {
  if (process.env.NODE_ENV !== 'production' && columns.length > 6) console.warn(`[backoffice] DataTable “${label}” has ${columns.length} columns; the design system allows 6.`);
  const [first, ...rest] = columns;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {(search || filters) && (
        <div className="flex flex-col gap-3 min-[48rem]:flex-row min-[48rem]:items-center min-[48rem]:justify-between">
          {search && (
            <form action={search.action} role="search" className="flex min-h-11 w-full items-center gap-2 rounded-bo-pill bg-bo-surface-muted pr-1 pl-4 min-[48rem]:max-w-sm">
              {Object.entries(search.hidden ?? {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
              <Icon name="search" size={20} className="shrink-0 text-bo-ink-muted" />
              <label className="sr-only" htmlFor={`${label}-q`}>Search {label.toLowerCase()}</label>
              <input id={`${label}-q`} name={search.name ?? 'q'} defaultValue={search.value} placeholder={search.placeholder}
                className="min-h-11 min-w-0 flex-1 bg-transparent text-bo-body text-bo-ink placeholder:text-bo-ink-muted" />
              <button className="inline-flex min-h-9 shrink-0 items-center rounded-bo-pill px-3 text-bo-nav font-semibold text-bo-ink hover:bg-bo-surface">Search</button>
            </form>
          )}
          {filters && <div className="min-w-0">{filters}</div>}
        </div>
      )}

      {!rows.length ? empty : (
        <>
          {/* Phones: cards */}
          <ul className="flex flex-col gap-2 min-[40rem]:hidden" aria-label={label}>
            {rows.map((r) => (
              <li key={rowKey(r)} id={rowId?.(r) ? `${rowId(r)}-card` : undefined} className={cn('flex gap-2 rounded-bo-lg border border-bo-line p-4 shadow-bo-card', highlight?.(r) ? 'bg-bo-brand-tint' : 'bg-bo-surface')}>
                <div className="min-w-0 flex-1">
                  {card ? card(r) : (
                    <>
                      <div className="break-words text-bo-body-strong text-bo-ink">{first.cell(r)}</div>
                      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-bo-small">
                        {rest.filter((c) => !c.hideOnCard && c.header).map((c) => (
                          <div key={c.key} className="contents">
                            <dt className="text-bo-ink-muted">{c.header}</dt>
                            <dd className="min-w-0 break-words text-bo-ink">{c.cell(r)}</dd>
                          </div>
                        ))}
                      </dl>
                    </>
                  )}
                </div>
                {(() => { const m = menu?.(r); return m ? <RowMenu label={menuLabel?.(r) ?? 'More actions'} className="-mt-2 -mr-2 self-start">{m}</RowMenu> : null; })()}
              </li>
            ))}
          </ul>

          {/* 640px and up: the table */}
          <div className="hidden overflow-x-auto rounded-bo-xl border border-bo-line bg-bo-surface shadow-bo-card min-[40rem]:block">
            <table className="w-full text-left text-bo-body">
              <caption className="sr-only">{label}</caption>
              <thead className="bg-bo-surface-muted text-bo-small text-bo-ink-muted">
                <tr>
                  {columns.map((c) => <th key={c.key} scope="col" className={cn('px-4 py-3 font-semibold whitespace-nowrap', c.className)}>{c.header}</th>)}
                  {menu && <th scope="col" className="w-14 px-2 py-3"><span className="sr-only">Actions</span></th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={rowKey(r)} id={rowId?.(r)} className={cn('scroll-mt-6 border-t border-bo-line align-middle', highlight?.(r) && 'bg-bo-brand-tint')}>
                    {columns.map((c) => <td key={c.key} className={cn('px-4 py-3', c.className)}>{c.cell(r)}</td>)}
                    {menu && <td className="px-2 py-1 text-right">{(() => { const m = menu(r); return m ? <RowMenu label={menuLabel?.(r) ?? 'More actions'}>{m}</RowMenu> : null; })()}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {footer}
        </>
      )}
    </div>
  );
}
