import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { readContactsCsv, type Contact } from './contacts';

/**
 * Email lists (public.audiences + audience_members): groups you can send a letter or newsletter to,
 * separate from "All subscribers". 'imported' lists came from a CSV upload; 'custom' were made here.
 * Being on a list never overrides an unsubscribe: anyone not 'active' is left out of every send.
 */
export const LIST_KINDS = ['imported', 'custom'] as const;
export const MAX_LIST_NAME = 80;

const cell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/**
 * Addresses typed or pasted into a box: one per line as `email`, `email, name` or `Name <email>`,
 * or several addresses on one line separated by spaces, commas or semicolons.
 */
export function readPasted(text: string) {
  const lines: string[] = [];
  const from: number[] = []; // the typed line each CSV line came from, for "Line 6: not a valid address"
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const push = (l: string) => { lines.push(l); from.push(i + 1); };
    const angle = /^(.*?)\s*<([^<>\s]+@[^<>\s]+)>\s*,?$/.exec(line);
    if (angle) return push(`${cell(angle[2])},${cell(angle[1].replace(/^["']|["']$/g, '').trim())}`);
    if ((line.match(/@/g) ?? []).length > 1) return line.split(/[\s,;]+/).filter(Boolean).forEach(push);
    push(line);
  });
  const res = readContactsCsv(lines.join('\n'));
  return { ...res, rejected: res.rejected.map((r) => ({ ...r, row: from[r.row - 1] ?? r.row, reason: r.reason.replace('Already earlier in the file', 'Already typed above') })) };
}

/** Emails (lower case) from `emails` already on the list. */
async function onList(sb: SupabaseClient, listId: string, emails: string[]) {
  const have = new Set<string>();
  for (let i = 0; i < emails.length; i += 300) {
    const { data, error } = await sb.from('audience_members').select('email').eq('audience_id', listId).in('email', emails.slice(i, i + 300));
    if (error) throw new Error(error.message);
    for (const r of data ?? []) have.add(String(r.email).toLowerCase());
  }
  return have;
}

/** How many of these addresses unsubscribed, bounced or reported spam (they stay on the list but get nothing). */
export async function countOptedOut(sb: SupabaseClient, emails: string[]) {
  let n = 0;
  for (let i = 0; i < emails.length; i += 300) {
    const { count, error } = await sb.from('newsletter_subscribers').select('id', { count: 'exact', head: true })
      .in('email', emails.slice(i, i + 300)).neq('status', 'active');
    if (error) throw new Error(error.message);
    n += count ?? 0;
  }
  return n;
}

export type AddMembersResult = { added: number; already: number; optedOut: number };

/** Put people on a list. Anyone already on it is left as they are. */
export async function addMembers(sb: SupabaseClient, listId: string, people: Contact[], note: string): Promise<AddMembersResult> {
  const unique = [...new Map(people.map((p) => [p.email.toLowerCase(), { ...p, email: p.email.toLowerCase() }])).values()];
  const have = await onList(sb, listId, unique.map((p) => p.email));
  const fresh = unique.filter((p) => !have.has(p.email));
  for (let i = 0; i < fresh.length; i += 500) {
    const { error } = await sb.from('audience_members').upsert(
      fresh.slice(i, i + 500).map((p) => ({ audience_id: listId, email: p.email, name: p.name, consent_note: note })),
      { onConflict: 'audience_id,email', ignoreDuplicates: true },
    );
    if (error) throw new Error(error.message);
  }
  return { added: fresh.length, already: unique.length - fresh.length, optedOut: fresh.length ? await countOptedOut(sb, fresh.map((p) => p.email)) : 0 };
}

/** Everyone on one or more lists, de-duplicated (first name found wins). */
export async function membersOf(sb: SupabaseClient, listIds: string[]): Promise<Contact[]> {
  const out = new Map<string, Contact>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from('audience_members').select('email, name').in('audience_id', listIds).order('email').range(from, from + 999);
    if (error) throw new Error(error.message);
    for (const m of data ?? []) {
      const e = String(m.email).toLowerCase();
      if (!out.has(e) || (!out.get(e)!.name && m.name)) out.set(e, { email: e, name: m.name ?? null });
    }
    if (!data || data.length < 1000) break;
  }
  return [...out.values()];
}

/** Every active newsletter subscriber, for "Add all subscribers". */
export async function activeSubscribers(sb: SupabaseClient): Promise<Contact[]> {
  const out: Contact[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from('newsletter_subscribers').select('email, name').eq('status', 'active').eq('on_newsletter', true).order('id').range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []).map((s) => ({ email: String(s.email).toLowerCase(), name: s.name ?? null })));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export const todayLagos = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', dateStyle: 'medium' }).format(new Date());
