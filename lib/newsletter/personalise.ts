import { FRIEND, greetingName, type Greetable } from './greeting';

/**
 * Names in emails. Writers type [First name] or [Full name] anywhere (body, subject, preview text);
 * each person sees their own name, or FALLBACK when we don't have one.
 *
 * The renderer writes the tokens as placeholders ({{params.first_name}}); the sender fills them for each
 * person before the email leaves (lib/newsletter/brevo-send.ts), so no placeholder ever reaches an inbox.
 * [First name] is the name to greet them by (lib/newsletter/greeting.ts), never guessed from a full name.
 * Pure: used by the editor, the renderer and the send queue.
 */

export const FALLBACK = FRIEND;
export const FIRST_NAME_PARAM = '{{params.first_name}}';
export const FULL_NAME_PARAM = '{{params.full_name}}';

/** [First name], [Firstname], [first_name], [FIRST NAME]; [Full name], [Fullname]; [Name] = full name. */
export const NAME_TOKEN = /\[\s*(?:(first|full)[\s_-]*)?name\s*\]/gi;
const ONE_TOKEN = new RegExp(NAME_TOKEN.source, 'i');

export const hasNameToken = (s: string | null | undefined) => !!s && ONE_TOKEN.test(s);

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

/** A person, or (older callers) just their full name. */
type Who = Greetable | string | null | undefined;
const asPerson = (who: Who): Greetable => (typeof who === 'string' ? { full_name: who } : who ?? {});

/** Does the message greet people by name anywhere (subject, preview text, headline or body)? */
export const usesNames = (d: { subject: string; preheader: string; content: unknown }) =>
  hasNameToken(d.subject) || hasNameToken(d.preheader) || hasNameToken(JSON.stringify(d.content));

/**
 * One person's name values. [First name] is the name to greet them by (lib/newsletter/greeting.ts): their
 * first name, else title + surname, else `fallback`. It is never guessed from the full name.
 */
export function nameParams(who: Who, fallback = FALLBACK) {
  const p = asPerson(who);
  const greet = greetingName(p);
  return { first_name: greet === FRIEND ? fallback : greet, full_name: tidyName(p.full_name ?? p.name) ?? fallback };
}

/** Replace the tokens with one person's name (subjects, WhatsApp text, previews). */
export function fillNames(s: string, who: Who, fallback = FALLBACK) {
  const p = nameParams(who, fallback);
  return s.replace(NAME_TOKEN, (_, kind?: string) => (kind?.toLowerCase() === 'first' ? p.first_name : p.full_name));
}

/** Replace the tokens with Brevo params (the email HTML and text). Run after escaping what the writer typed. */
export const nameTokensToParams = (s: string) =>
  s.replace(NAME_TOKEN, (_, kind?: string) => (kind?.toLowerCase() === 'first' ? FIRST_NAME_PARAM : FULL_NAME_PARAM));
