import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { isCategory, isReachBy, type CategoryId, type ReachBy } from '@/lib/contact/categories';

/** One contact message as the inbox shows it (read with the executive's own session, so RLS applies). */
export type InboxMessage = {
  id: number;
  createdAt: string;
  category: CategoryId;
  name: string;
  email: string | null;
  contact: string;
  phone: string | null;
  organisation: string | null;
  reachBy: ReachBy | null;
  subject: string;
  message: string;
  readAt: string | null;
  archivedAt: string | null;
  attendedAt: string | null;
  attendedBy: string | null;
};

export const toMessage = (r: Record<string, unknown>): InboxMessage => ({
  id: Number(r.id),
  createdAt: String(r.created_at),
  category: isCategory(r.category) ? r.category : 'general',
  name: String(r.name ?? ''),
  email: (r.email as string | null) ?? null,
  contact: String(r.contact ?? ''),
  phone: (r.phone as string | null) ?? null,
  organisation: (r.organisation as string | null) ?? null,
  reachBy: isReachBy(r.reach_by) ? r.reach_by : null,
  subject: String(r.subject ?? ''),
  message: String(r.message ?? ''),
  // Before migration 0008 there is only `handled`: treat handled messages as read.
  readAt: (r.read_at as string | null) ?? (r.handled ? String(r.created_at) : null),
  archivedAt: (r.archived_at as string | null) ?? null,
  attendedAt: (r.attended_at as string | null) ?? null,
  attendedBy: (r.attended_by as string | null) ?? null,
});

/** Unread messages still in the inbox, for the nav badge and the overview. Falls back to the old `handled` flag. */
export async function unreadCount(sb: SupabaseClient): Promise<number | null> {
  const fresh = await sb.from('contact_messages').select('id', { count: 'exact', head: true }).is('read_at', null).is('archived_at', null);
  if (!fresh.error) return fresh.count ?? 0;
  const old = await sb.from('contact_messages').select('id', { count: 'exact', head: true }).eq('handled', false);
  return old.error ? null : old.count ?? 0;
}

/** WhatsApp chat link for a Nigerian or international number. */
export const whatsappLink = (phone: string) => `https://wa.me/${phone.replace(/[^\d]/g, '').replace(/^0/, '234')}`;
