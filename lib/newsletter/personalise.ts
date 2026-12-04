/**
 * Names in emails. Writers type [First name] or [Full name] anywhere (body, subject, preview text);
 * each person sees their own name, or FALLBACK when we don't have one.
 *
 * In the email HTML the tokens become Brevo params ({{params.first_name}}), filled per person by Brevo.
 * The subject is filled here instead, one subject per person (Brevo's messageVersions[].subject).
 * Pure: used by the editor, the renderer and the send queue.
 */

export const FALLBACK = 'friend';
export const FIRST_NAME_PARAM = '{{params.first_name}}';
export const FULL_NAME_PARAM = '{{params.full_name}}';

/** [First name], [Firstname], [first_name], [FIRST NAME]; [Full name], [Fullname]; [Name] = full name. */
export const NAME_TOKEN = /\[\s*(?:(first|full)[\s_-]*)?name\s*\]/gi;
const ONE_TOKEN = new RegExp(NAME_TOKEN.source, 'i');

export const hasNameToken = (s: string | null | undefined) => !!s && ONE_TOKEN.test(s);

/** Titles people put before their name: "Bro. Tolu Adeyemi" is greeted as Tolu. */
const TITLES = new Set(['mr', 'mrs', 'miss', 'ms', 'dr', 'prof', 'engr', 'bro', 'sis', 'pst', 'pastor', 'rev', 'evang', 'dcn', 'deacon', 'deaconess', 'elder']);

/**
 * A name as it should appear in an email, or null. Characters that could break the email (<>{}%&")
 * are removed; ALL CAPS or all lowercase is turned into "Title Case"; something that looks like an email
 * address isn't a name.
 */
export function tidyName(raw: string | null | undefined): string | null {
  let s = String(raw ?? '').replace(/[<>{}%&"\\[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!s || s.includes('@') || !/\p{L}/u.test(s)) return null;
  if (s === s.toUpperCase() || s === s.toLowerCase()) {
    s = s.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
  }
  return s;
}

export function firstName(raw: string | null | undefined): string | null {
  const full = tidyName(raw);
  if (!full) return null;
  const words = full.split(' ');
  while (words.length > 1 && TITLES.has(words[0].replace(/\.$/, '').toLowerCase())) words.shift();
  const first = words[0].replace(/[.,]+$/, '');
  return /\p{L}/u.test(first) ? first : null;
}

/** Does the message greet people by name anywhere (subject, preview text, headline or body)? */
export const usesNames = (d: { subject: string; preheader: string; content: unknown }) =>
  hasNameToken(d.subject) || hasNameToken(d.preheader) || hasNameToken(JSON.stringify(d.content));

/** The Brevo params for one person. */
export const nameParams = (name: string | null | undefined, fallback = FALLBACK) => ({
  first_name: firstName(name) ?? fallback,
  full_name: tidyName(name) ?? fallback,
});

/** Replace the tokens with one person's name (subjects, WhatsApp text, previews). */
export function fillNames(s: string, name: string | null | undefined, fallback = FALLBACK) {
  const p = nameParams(name, fallback);
  return s.replace(NAME_TOKEN, (_, kind?: string) => (kind?.toLowerCase() === 'first' ? p.first_name : p.full_name));
}

/** Replace the tokens with Brevo params (the email HTML and text). Run after escaping what the writer typed. */
export const nameTokensToParams = (s: string) =>
  s.replace(NAME_TOKEN, (_, kind?: string) => (kind?.toLowerCase() === 'first' ? FIRST_NAME_PARAM : FULL_NAME_PARAM));
