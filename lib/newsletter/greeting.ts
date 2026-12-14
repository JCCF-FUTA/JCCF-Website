/**
 * How every JCCF email greets a person: "Dear Tolu", "Dear Prof. Laseinde", or "Dear friend".
 * Pure: used by the senders, the templates, the previews and the tests.
 *
 * Never guesses a first name from a full name: Nigerian names are often written surname first, so the
 * first word of "Adeyemi Tolu" is the surname. A first name is only ever one the person (or an executive)
 * typed in a first-name field: newsletter_subscribers.first_name or contacts.greeting_name.
 */

export const FIRST_NAME_MAX = 40;
export const FRIEND = 'friend';

/** Anyone we might greet. Every field is optional. */
export type Greetable = {
  first_name?: string | null;
  greeting_name?: string | null;
  title?: string | null;
  full_name?: string | null;
  name?: string | null;
};

/** Characters that could break an email, a subject line or a template. */
const UNSAFE = /[<>{}%&"\\[\]\r\n\t]/g;

/**
 * A first name as typed: trimmed, single spaces, at most 40 characters. The first letter is capitalised
 * only when the whole name was typed in lower case or in capitals ("tolu", "TOLU" → "Tolu"); anything
 * else ("DeBorah", "mary-Jane") is kept exactly as typed. Empty → null.
 */
export function tidyFirstName(raw: unknown): string | null {
  const s = String(raw ?? '').replace(UNSAFE, ' ').replace(/\s+/g, ' ').trim().slice(0, FIRST_NAME_MAX).trim();
  if (!s || s.includes('@') || !/\p{L}/u.test(s)) return null;
  if (s === s.toLowerCase() || s === s.toUpperCase()) {
    const lower = s.toLowerCase();
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  }
  return s;
}

/** A title as written ("Prof.", "Dr", "Rev.", "Pastor", "Mrs"), trimmed; null when empty. */
const tidyTitle = (raw: unknown) => {
  const s = String(raw ?? '').replace(UNSAFE, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
  return s && /\p{L}/u.test(s) ? s : null;
};

const capitalise = (w: string) => (w === w.toUpperCase() || w === w.toLowerCase() ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w);

/**
 * The surname in a full name. It can be marked two ways: written before a comma ("Laseinde, Emmanuel
 * Olu") or in capitals among other words ("LASEINDE Emmanuel Olu"). Unmarked: the last word. Titles and
 * initials written into the name ("Prof. E. O. Laseinde") are skipped. Only used with a title.
 */
export function surnameOf(full: string | null | undefined): string | null {
  const s = String(full ?? '').replace(UNSAFE, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return null;
  if (s.includes(',')) {
    const before = s.split(',')[0].trim().split(' ').filter((w) => /\p{L}{2,}/u.test(w));
    if (before.length) return capitalise(before[before.length - 1].replace(/[.,]+$/, ''));
  }
  const words = s.split(' ').map((w) => w.replace(/[.,]+$/, '')).filter((w) => /\p{L}{2,}/u.test(w));
  if (!words.length) return null;
  const caps = words.filter((w) => w.length >= 2 && w === w.toUpperCase() && w !== w.toLowerCase());
  if (caps.length === 1 && words.length > 1) return capitalise(caps[0]);
  return capitalise(words[words.length - 1]);
}

/**
 * The name to greet someone by, in this order:
 *  1. their first name (newsletter) or "name to greet them by" (contact lists): "Tolu"
 *  2. title + surname, when both are known: "Prof. Laseinde"
 *  3. "friend"
 */
export function greetingName(p: Greetable | null | undefined): string {
  if (!p) return FRIEND;
  const given = tidyFirstName(p.greeting_name) ?? tidyFirstName(p.first_name);
  if (given) return given;
  const title = tidyTitle(p.title);
  const surname = title ? surnameOf(p.full_name ?? p.name) : null;
  if (title && surname) return `${title} ${surname}`;
  return FRIEND;
}

/** "Dear Tolu" / "Dear Prof. Laseinde" / "Dear friend". */
export const getGreeting = (p: Greetable | null | undefined) => `Dear ${greetingName(p)}`;

/** Is there a real name to greet them by (not "friend")? */
export const hasGreetingName = (p: Greetable | null | undefined) => greetingName(p) !== FRIEND;

/**
 * Put several records for one email address together (a subscriber row and one or more contacts): the
 * first non-empty value of each field wins, contacts' "name to greet them by" before the newsletter's.
 */
export function mergeGreetables(...people: (Greetable | null | undefined)[]): Greetable {
  const pick = (k: keyof Greetable) => people.find((p) => p?.[k] && String(p[k]).trim())?.[k] ?? null;
  return { greeting_name: pick('greeting_name'), first_name: pick('first_name'), title: pick('title'), full_name: pick('full_name') ?? pick('name') };
}
