/**
 * A plain address email services accept: ASCII, no spaces or invisible characters, no ".." or a dot at
 * either end of the name part, a real domain. Strict on purpose: Brevo rejects a whole send (every
 * person in it) over one address it doesn't like, and copied lists often carry hidden characters.
 * Pure (no server imports), so the browser can check addresses with exactly the same rule.
 */
const EMAIL = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
export const isEmail = (s: string) => s.length <= 254 && EMAIL.test(s);
export const isPhone = (s: string) => /^\+?[\d\s()-]{7,20}$/.test(s);
