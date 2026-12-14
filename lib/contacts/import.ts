/**
 * Matching a spreadsheet row to someone already in contacts: by email, else by name and phone. A name alone,
 * or a birthday and part of a name, is only ever a possible duplicate for the executive to decide. Pure. The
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
 * The words of a name that say who someone is: 3+ letters, accents and case ignored. Initials ("E.", "J.")
 * and short words are left out, so "Orijagbemila E. Oluwatukesi" gives orijagbemila and oluwatukesi.
 */
export function nameWords(n: string | null | undefined): string[] {
  const plain = nameKey(n).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z\s]/g, ' ');
  return [...new Set(plain.split(/\s+/).filter((w) => w.length >= 3))];
}

type Birthdayed = { full_name?: string | null; birthday_day?: number | null; birthday_month?: number | null };

/**
 * Look-up keys for someone with a birthday: one per name word. A person found by two of a row's keys has
 * the same birthday and two name words in common (in any order): possibly the same person, written another
 * way ("Oyedeji Oluwaseun J." and "Oyedeji John Oluwaseun").
 */
export function similarKeys(v: Birthdayed): string[] {
  if (!v.birthday_day || !v.birthday_month) return [];
  return nameWords(v.full_name).map((w) => `b:${v.birthday_day}/${v.birthday_month}|${w}`);
}

/** Same birthday and at least two name words in common. Never a sure match: only ever a question. */
export function looksAlike(a: Birthdayed, b: Birthdayed): boolean {
  if (!a.birthday_day || a.birthday_day !== b.birthday_day || a.birthday_month !== b.birthday_month) return false;
  if (nameKey(a.full_name) === nameKey(b.full_name)) return true;
  const theirs = new Set(nameWords(b.full_name));
  return nameWords(a.full_name).filter((w) => theirs.has(w)).length >= 2;
}
