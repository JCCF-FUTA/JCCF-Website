/**
 * Matching a spreadsheet row to someone already in contacts: by email, else by name and phone. Pure. The
 * per-list import (lib/lists/import.ts) uses these.
 */

/** Phone digits for matching: "+234 801 234 5678" and "0801 234 5678" are the same number. */
export const phoneKey = (p: string | null | undefined) => {
  const d = (p ?? '').replace(/\D/g, '');
  return d.startsWith('234') && d.length === 13 ? `0${d.slice(3)}` : d;
};
export const nameKey = (n: string | null | undefined) => (n ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

/** How a row finds its person: by email, else by name and phone (both needed). null: always someone new. */
export function matchKey(c: { email?: string | null; full_name?: string | null; phone?: string | null }) {
  if (c.email) return `e:${c.email.toLowerCase()}`;
  const p = phoneKey(c.phone);
  return p ? `n:${nameKey(c.full_name)}|${p}` : null;
}

/**
 * A row with no email and no phone can't be matched for sure. If someone in contacts has the same full
 * name (any case, extra spaces ignored) it may be them: the preview marks it a possible duplicate.
 */
export function possibleDuplicateKey(v: { email?: string | null; phone?: string | null; full_name?: string | null }) {
  if ((v.email ?? '').trim() || phoneKey(v.phone)) return null;
  const n = nameKey(v.full_name);
  return n ? `p:${n}` : null;
}
