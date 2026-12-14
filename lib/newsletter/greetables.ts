import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { subscribersByEmail } from './by-email';
import { mergeGreetables, type Greetable } from './greeting';

type Row = { email: string; first_name: string | null; greeting_name: string | null; title: string | null; full_name: string | null };
const CHUNK = 1000;

/**
 * What we know to greet each address by: the subscriber's first name and the contact lists' "name to greet
 * them by", title and full name (public.greeting_people, migration 0012: by rpc, so addresses aren't in a
 * URL). Before migration 0012 runs, only the subscriber's full name is known (greeted "Dear friend").
 */
export async function greetablesByEmail(db: SupabaseClient, emails: string[]): Promise<Map<string, Greetable>> {
  const unique = [...new Set(emails.map((e) => e.toLowerCase()))];
  const rows: Row[] = [];
  try {
    for (let i = 0; i < unique.length; i += CHUNK) {
      const { data, error } = await db.rpc('greeting_people', { p_emails: unique.slice(i, i + CHUNK) });
      if (error) throw new Error(error.message);
      rows.push(...((data ?? []) as Row[]));
    }
  } catch {
    const subs = await subscribersByEmail<{ email: string; name: string | null }>(db, unique, 'email, name').catch(() => []);
    return new Map(subs.map((s) => [String(s.email).toLowerCase(), { full_name: s.name }]));
  }
  const by = new Map<string, Row[]>();
  for (const r of rows) {
    const k = String(r.email).toLowerCase();
    by.set(k, [...(by.get(k) ?? []), r]);
  }
  // Contacts first (their full name and title are the executives'), then the subscriber row.
  return new Map([...by].map(([k, rs]) => [k, mergeGreetables(...rs.filter((r) => !r.first_name), ...rs.filter((r) => r.first_name))]));
}
