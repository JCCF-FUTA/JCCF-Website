import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { isEmail } from '@/lib/api';
import { contactListRecipients } from '@/lib/contacts/audience';
import { MAX_ONE_OFF, PRESIDENTS_LIST, type Audience, type Reason } from './content';

export type Recipient = { email: string; name: string | null; reason: Reason; subscriber_id: number | null };
/** Who was left out: already in from another chosen group (duplicates), or opted out. */
export type Tally = { duplicates: number; unsubscribed: number; bounced: number };

async function all<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

/** Clean up typed one-off addresses: split on commas, spaces or new lines; keep valid ones (max 50). */
export function parseOneOffs(raw: string | string[]) {
  const list = (Array.isArray(raw) ? raw : raw.split(/[\s,;]+/)).map((s) => s.replace(/[\u200b-\u200d\u2060\ufeff\u00a0]/g, '').trim().replace(/\.+$/, '').toLowerCase()).filter(Boolean);
  const valid = [...new Set(list.filter((e) => isEmail(e) && e.length <= 254))];
  return { emails: valid.slice(0, MAX_ONE_OFF), invalid: list.filter((e) => !isEmail(e)), tooMany: valid.length > MAX_ONE_OFF };
}

/**
 * Everyone a campaign goes to: chosen lists, de-duplicated (first reason wins: subscriber, then contact
 * list (Committee of Presidents first), then saved list, then one-off), minus anyone whose status isn't
 * 'active'. Contact lists only give people with an email who haven't unsubscribed.
 * With `commit`, people who aren't in newsletter_subscribers yet get a row (on_newsletter = false), so
 * each has an unsubscribe link and their choice is remembered. Pass `tally` to learn how many were left
 * out and why ("bounced" includes addresses that marked an email as spam).
 */
export async function resolveAudience(db: SupabaseClient, a: Audience, { commit = false, createdBy = '', tally }: { commit?: boolean; createdBy?: string; tally?: Tally } = {}): Promise<Recipient[]> {
  const t = tally ?? { duplicates: 0, unsubscribed: 0, bounced: 0 };
  const byEmail = new Map<string, Recipient>();
  const add = (email: string, name: string | null, reason: Reason, subscriber_id: number | null = null) => {
    const e = email.toLowerCase();
    if (byEmail.has(e)) t.duplicates++;
    else byEmail.set(e, { email: e, name, reason, subscriber_id });
  };
  const optOut = (email: string, status: string) => {
    byEmail.delete(email);
    if (status === 'unsubscribed') t.unsubscribed++;
    else t.bounced++;
  };

  if (a.subscribers) {
    const subs = await all<{ id: number; email: string; name: string | null }>((f, t) =>
      db.from('newsletter_subscribers').select('id, email, name').eq('status', 'active').eq('on_newsletter', true).order('id').range(f, t));
    subs.forEach((s) => add(s.email, s.name, 'subscribed', s.id));
  }
  if (a.contactLists.length) {
    const ordered = [...a.contactLists].sort((x, y) => Number(y.slug === PRESIDENTS_LIST) - Number(x.slug === PRESIDENTS_LIST));
    (await contactListRecipients(db, ordered)).forEach((p) => add(p.email, p.name, p.slug === PRESIDENTS_LIST ? 'president' : 'imported'));
  }
  if (a.lists.length) {
    const members = await all<{ email: string; name: string | null }>((f, t) =>
      db.from('audience_members').select('email, name').in('audience_id', a.lists).order('email').range(f, t));
    members.forEach((m) => add(m.email, m.name, 'imported'));
  }
  parseOneOffs(a.emails).emails.forEach((e) => add(e, null, 'direct'));

  // Look up everyone not already matched to a subscriber row: drop the opted-out, link the rest.
  const unknown = [...byEmail.values()].filter((r) => r.subscriber_id == null).map((r) => r.email);
  for (let i = 0; i < unknown.length; i += 300) {
    const { data, error } = await db.from('newsletter_subscribers').select('id, email, status').in('email', unknown.slice(i, i + 300));
    if (error) throw new Error(error.message);
    for (const s of data ?? []) {
      const e = String(s.email).toLowerCase();
      if (s.status !== 'active') optOut(e, s.status);
      else byEmail.get(e)!.subscriber_id = s.id;
    }
  }

  if (commit) {
    const missing = [...byEmail.values()].filter((r) => r.subscriber_id == null);
    const note = (r: Recipient) => (r.reason === 'imported' ? 'From an email list or contact list in the backoffice.'
      : r.reason === 'president' ? 'On the Committee of Presidents contact list.'
      : `Written to directly by ${createdBy || 'the Household Executive'}.`);
    for (let i = 0; i < missing.length; i += 500) {
      const chunk = missing.slice(i, i + 500);
      const { data, error } = await db.from('newsletter_subscribers')
        .upsert(chunk.map((r) => ({ email: r.email, name: r.name, source: 'letter', on_newsletter: false, consent_note: note(r) })), { onConflict: 'email', ignoreDuplicates: true })
        .select('id, email');
      if (error) throw new Error(error.message);
      for (const s of data ?? []) byEmail.get(String(s.email).toLowerCase())!.subscriber_id = s.id;
    }
    // Rows that already existed (a race) come back empty from ignoreDuplicates: look them up.
    const still = [...byEmail.values()].filter((r) => r.subscriber_id == null).map((r) => r.email);
    if (still.length) {
      const { data } = await db.from('newsletter_subscribers').select('id, email, status').in('email', still);
      for (const s of data ?? []) {
        const e = String(s.email).toLowerCase();
        if (s.status !== 'active') optOut(e, s.status);
        else byEmail.get(e)!.subscriber_id = s.id;
      }
    }
  }
  return [...byEmail.values()];
}

/** Days needed at the daily cap, counting what's already queued ahead of this campaign. */
export const daysToSend = (count: number, cap: number, leftToday: number) =>
  count <= leftToday ? 1 : 1 + Math.ceil((count - leftToday) / cap);
