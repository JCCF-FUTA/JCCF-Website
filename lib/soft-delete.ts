/**
 * Soft delete (Group 9): nothing real is deleted from the back office. "Delete" sets deleted_at; the
 * row shows under "Recently deleted" and can be restored for 30 days. After that it stays in the
 * database (for the record) but the back office no longer offers it.
 */
export const RESTORE_DAYS = 30;

/** Deleted within the last 30 days: still listed under Recently deleted, with Restore. */
export function canRestore(deletedAt: string | null | undefined, now = Date.now()): boolean {
  if (!deletedAt) return false;
  return now - Date.parse(deletedAt) < RESTORE_DAYS * 86_400_000;
}

/** The oldest deleted_at still shown under Recently deleted. */
export const restoreCutoff = (now = Date.now()) => new Date(now - RESTORE_DAYS * 86_400_000).toISOString();

/** "Restore until 18 Jan" for a row deleted on 19 Dec. */
export function restoreUntil(deletedAt: string): string {
  const d = new Date(Date.parse(deletedAt) + RESTORE_DAYS * 86_400_000);
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'short' }).format(d);
}

/** A Postgres "column doesn't exist" error: the soft-delete migration (0019) isn't in yet. */
export const missingColumn = (e: { code?: string; message?: string } | null | undefined) =>
  !!e && (e.code === '42703' || e.code === 'PGRST204' || /deleted_at/.test(e.message ?? '') && /column/i.test(e.message ?? ''));

/** What a delete action says when migration 0019 isn't in yet (nothing is deleted until it is). */
export const NEEDS_0019 = 'Deleting needs migration 0019 (supabase/migrations/0019_soft_delete_admins_handover.sql). Nothing was deleted.';

/** The soft-deletable tables the back office can restore. */
export const RESTORABLE = { opportunity: 'opportunities', source: 'scholarship_sources', watch: 'scholarship_watchlist', announcement: 'announcements', list: 'audiences' } as const;
export type RestorableKind = keyof typeof RESTORABLE;
export const isRestorableKind = (k: unknown): k is RestorableKind => typeof k === 'string' && k in RESTORABLE;

type Res = { error: { code?: string; message?: string } | null };
/**
 * Run a read without soft-deleted rows. `alive` says whether to add `.is('deleted_at', null)`: before
 * migration 0019 there is no such column, so the read runs again as it was.
 */
export async function withoutDeleted<R extends Res>(read: (alive: boolean) => PromiseLike<R>): Promise<R> {
  const r = await read(true);
  return missingColumn(r.error) ? read(false) : r;
}
