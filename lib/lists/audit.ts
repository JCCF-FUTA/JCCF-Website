import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * The change history (public.audit_log, migration 0009). Every add, change, remove, delete, restore, seat
 * replacement, import and export writes here, with the executive who did it. Summaries are written in plain
 * words ("Removed Tolu Ade (President, RCF, 2026/2027) from the Committee of Presidents").
 * When a deleted person is purged after 30 days, their name, email and phone here become "Deleted person".
 */

export type AuditAction =
  | 'added' | 'changed' | 'removed from list' | 'deleted' | 'restored'
  | 'imported' | 'exported' | 'replaced in seat' | 'deleted permanently';

export type AuditEntry = {
  action: AuditAction;
  list_slug?: string | null;
  contact_id?: string | null;
  member_id?: string | null;
  summary: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  /** Migration 0016: null for contact lists, else 'testimonies', 'content', 'programmes'. */
  area?: string | null;
};

/** Write history entries. A failure never undoes the change itself; it is reported back instead. */
export async function audit(sb: SupabaseClient, actor: string, entries: AuditEntry[]): Promise<string | null> {
  const rows = entries.map((e) => ({ ...e, actor: actor.slice(0, 254) || 'unknown', summary: e.summary.slice(0, 600) }));
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await sb.from('audit_log').insert(rows.slice(i, i + 500));
    if (error) return error.message;
  }
  return null;
}

/** "Tolu Ade (President, RCF, 2026/2027)" */
export function describe(name: string, parts: (string | null | undefined)[]) {
  const p = parts.filter(Boolean);
  return p.length ? `${name} (${p.join(', ')})` : name;
}

export const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;
