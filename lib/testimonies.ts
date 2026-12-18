/**
 * Testimonies (/testimonies, migration 0016): the form's rules and the public read. The rules are pure so
 * the server route and the tests share them.
 */
export const BODY_MIN = 30;
export const BODY_MAX = 2000;
export const ANONYMOUS_NAME = 'A JCCF member';
export const CONSENT_TEXT = 'I agree that JCCF FUTA can share this testimony on its website and channels.';

export type TestimonyInput = { name: string; anonymous: boolean; programme: string; programmeOther: string; body: string; contact: string; consent: boolean };
export type TestimonyRow = { name: string | null; is_anonymous: boolean; programme_id: string | null; programme_title: string | null; programme_other: string | null; body: string; contact: string; consent: true };

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
const isPhone = (s: string) => /^\+?[\d\s()-]{7,20}$/.test(s) && s.replace(/\D/g, '').length >= 7;

export function readTestimony(body: Record<string, unknown>): TestimonyInput {
  return {
    name: str(body.name, 100), anonymous: body.anonymous === true, programme: str(body.programme, 120), programmeOther: str(body.programmeOther, 120),
    body: str(body.body, BODY_MAX + 500), contact: str(body.contact, 200), consent: body.consent === true,
  };
}

/**
 * Field errors, or the row to save. `programmes`: the past programmes offered in the form (slug → title):
 * anything else is treated as "Other".
 */
export function checkTestimony(i: TestimonyInput, programmes: Map<string, string>): { fields: Record<string, string>; row: TestimonyRow | null } {
  const fields: Record<string, string> = {};
  if (!i.anonymous && !i.name) fields.name = 'Tell us your name, or tick “Keep me anonymous”.';
  const len = i.body.length;
  if (len < BODY_MIN) fields.body = `Tell us a little more: at least ${BODY_MIN} characters (you have ${len}).`;
  else if (len > BODY_MAX) fields.body = `Keep it under ${BODY_MAX.toLocaleString('en-GB')} characters (you have ${len.toLocaleString('en-GB')}).`;
  if (!i.contact) fields.contact = 'Add an email address or phone number, so we can follow up. It’s never shown.';
  else if (!isEmail(i.contact) && !isPhone(i.contact)) fields.contact = 'That doesn’t look like an email address or phone number.';
  if (!i.consent) fields.consent = 'Tick the box so we can share it.';
  if (i.programme === 'other' && !i.programmeOther) fields.programmeOther = 'Which programme or event was it?';
  if (Object.keys(fields).length) return { fields, row: null };
  const known = i.programme && i.programme !== 'other' ? programmes.get(i.programme) : undefined;
  return {
    fields,
    row: {
      name: i.anonymous ? null : i.name, is_anonymous: i.anonymous,
      programme_id: known ? i.programme : null, programme_title: known ?? null,
      programme_other: known ? null : i.programme === 'other' ? i.programmeOther : null,
      body: i.body, contact: i.contact, consent: true,
    },
  };
}

export type PublicTestimony = { id: string; display_name: string; programme_id: string | null; programme_title: string | null; programme_other: string | null; body: string; approved_at: string | null };
