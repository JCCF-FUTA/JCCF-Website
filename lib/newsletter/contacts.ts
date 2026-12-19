import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { parseCsv } from '@/lib/content/fellowship-sheet';
import { isEmail } from '@/lib/api';
import { subscribersByEmail } from './by-email';
import { tidyFirstName } from './greeting';

export type Contact = { email: string; name: string | null; first_name?: string | null };
export type Rejected = { row: number; value: string; reason: string };

export const MAX_IMPORT_ROWS = 5000;

/**
 * Read an uploaded CSV of `email,name`. A header row is optional: if one names an "email" column, that
 * column is used (and "name" and "first name" if present); otherwise column 1 is the email and column 2
 * the name. A first name is only taken from a first-name column, never split off the full name.
 * Returns the valid, de-duplicated contacts and every rejected row with the reason.
 */
export function readContactsCsv(text: string): { contacts: Contact[]; rejected: Rejected[]; tooMany: boolean } {
  const table = parseCsv(text.replace(/^﻿/, ''));
  const head = (table[0] ?? []).map((h) => h.trim().toLowerCase());
  const emailCol = head.findIndex((h) => h === 'email' || h === 'email address' || h === 'e-mail');
  const hasHeader = emailCol >= 0;
  const nameCol = hasHeader ? head.findIndex((h) => h === 'name' || h === 'full name' || h === 'full_name') : 1;
  const firstCol = hasHeader ? head.findIndex((h) => ['first name', 'first_name', 'firstname', 'greeting name', 'greeting_name'].includes(h)) : -1;
  const body = hasHeader ? table.slice(1) : table;
  const first = hasHeader ? 2 : 1; // spreadsheet row number of body[0]

  const contacts: Contact[] = [];
  const rejected: Rejected[] = [];
  const seen = new Set<string>();
  body.slice(0, MAX_IMPORT_ROWS).forEach((cells, i) => {
    const row = first + i;
    const raw = (cells[hasHeader ? emailCol : 0] ?? '').trim();
    // Copied addresses often carry invisible characters (zero-width or no-break spaces) or a trailing dot.
    const email = raw.replace(/[\u200b-\u200d\u2060\ufeff\u00a0\s]/g, '').replace(/^mailto:/i, '').replace(/\.+$/, '').toLowerCase();
    const name = nameCol >= 0 ? (cells[nameCol] ?? '').trim().slice(0, 120) || null : null;
    if (!email) return rejected.push({ row, value: cells.join(', ').slice(0, 80), reason: 'No email address' });
    if (!isEmail(email) || email.length > 254) return rejected.push({ row, value: raw.slice(0, 80), reason: 'Not a valid email address' });
    if (seen.has(email)) return rejected.push({ row, value: email, reason: 'Already earlier in the file' });
    seen.add(email);
    contacts.push({ email, name, ...(firstCol >= 0 ? { first_name: tidyFirstName(cells[firstCol]) } : {}) });
  });
  return { contacts, rejected, tooMany: body.length > MAX_IMPORT_ROWS };
}

type Existing = { id: number; email: string; status: string; on_newsletter: boolean };

async function existing(sb: SupabaseClient, emails: string[]) {
  const map = new Map<string, Existing>();
  for (const r of await subscribersByEmail<Existing>(sb, emails, 'id, email, status, on_newsletter')) map.set(String(r.email).toLowerCase(), r);
  return map;
}

export type AddResult = { added: number; rejoined: number; already: number; blocked: Rejected[] };

/**
 * Put contacts on the newsletter. New addresses are added; people who were only sent a letter join the
 * newsletter. Anyone who unsubscribed, bounced or complained is left alone (their choice stands).
 */
export async function addToNewsletter(sb: SupabaseClient, contacts: Contact[], source: 'manual' | 'import', consentNote: string): Promise<AddResult> {
  const known = await existing(sb, contacts.map((c) => c.email));
  const now = new Date().toISOString();
  const fresh = contacts.filter((c) => !known.has(c.email));
  const rejoin = contacts.filter((c) => known.get(c.email)?.status === 'active' && !known.get(c.email)!.on_newsletter);
  const blocked: Rejected[] = [];
  let already = 0;
  for (const c of contacts) {
    const k = known.get(c.email);
    if (!k) continue;
    if (k.status !== 'active') blocked.push({ row: 0, value: c.email, reason: k.status === 'unsubscribed' ? 'Unsubscribed earlier, so not added back' : `Marked ${k.status}, so not added` });
    else if (k.on_newsletter) already++;
  }
  for (let i = 0; i < fresh.length; i += 500) {
    const { error } = await sb.from('newsletter_subscribers').insert(
      fresh.slice(i, i + 500).map((c) => ({ email: c.email, name: c.name, ...(c.first_name ? { first_name: c.first_name } : {}), source, consent_at: now, consent_note: consentNote })),
    );
    if (error) throw new Error(error.message);
  }
  // People already subscribed get the first name from the file only if they have none yet.
  for (const c of contacts) {
    if (c.first_name && known.has(c.email)) await sb.rpc('newsletter_set_first_name', { p_email: c.email, p_first_name: c.first_name });
  }
  for (let i = 0; i < rejoin.length; i += 300) {
    const { error } = await sb.from('newsletter_subscribers')
      .update({ on_newsletter: true, consent_at: now, consent_note: consentNote })
      .in('id', rejoin.slice(i, i + 300).map((c) => known.get(c.email)!.id));
    if (error) throw new Error(error.message);
    // Someone deleted from Subscribers and added again comes back from Recently deleted (ignored before migration 0019).
    await sb.from('newsletter_subscribers').update({ deleted_at: null, deleted_by: null, on_newsletter_before_delete: null })
      .in('id', rejoin.slice(i, i + 300).map((c) => known.get(c.email)!.id)).not('deleted_at', 'is', null);
  }
  return { added: fresh.length, rejoined: rejoin.length, already, blocked };
}

/** Save contacts as a separate list for letters. They are NOT added to the newsletter. */
export async function saveList(sb: SupabaseClient, name: string, contacts: Contact[], consentNote: string, createdBy: string) {
  const { data, error } = await sb.from('audiences').insert({ name, kind: 'imported', created_by: createdBy }).select('id').single();
  if (error) throw new Error(error.message);
  for (let i = 0; i < contacts.length; i += 500) {
    const { error: e } = await sb.from('audience_members').insert(
      contacts.slice(i, i + 500).map((c) => ({ audience_id: data.id, email: c.email, name: c.name, consent_note: consentNote })),
    );
    if (e) throw new Error(e.message);
  }
  const known = await existing(sb, contacts.map((c) => c.email));
  const optedOut = contacts.filter((c) => known.get(c.email) && known.get(c.email)!.status !== 'active').length;
  return { id: data.id as string, saved: contacts.length, optedOut };
}

export const SOURCE_LABEL: Record<string, string> = { manual: 'Added by hand', import: 'Imported', letter: 'Sent a letter' };
export const sourceLabel = (s: string | null) => (s ? SOURCE_LABEL[s] ?? 'Website' : 'Website');
