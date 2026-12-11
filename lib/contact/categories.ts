/**
 * Contact form categories. Pure (no server imports): the form, the API route, the emails, the inbox and
 * the tests all read this one list.
 *
 * `inboxes` says which JCCF address is told about a message: "info" is CONTACT_INFO_EMAIL, "pro" is
 * CONTACT_PRO_EMAIL (names only here; the addresses live in the environment, never in the code).
 * `private` categories (reports, counselling): the alert names the sender and nothing else, has no Reply-To,
 * and the message is read only in the backoffice.
 */
export const CATEGORIES = [
  { id: 'general', label: 'General inquiry', inboxes: ['info'], private: false },
  { id: 'programmes', label: 'Programmes', inboxes: ['pro', 'info'], private: false },
  { id: 'collaborations', label: 'Collaborations & partnerships', inboxes: ['pro', 'info'], private: false },
  { id: 'report', label: 'Report an event or occurrence', inboxes: ['info'], private: true },
  { id: 'counselling', label: 'Counselling & guidance', inboxes: ['info'], private: true },
  { id: 'others', label: 'Others', inboxes: ['info'], private: false },
] as const;

export type CategoryId = (typeof CATEGORIES)[number]['id'];
export type Inbox = 'info' | 'pro';

export const isCategory = (v: unknown): v is CategoryId => typeof v === 'string' && CATEGORIES.some((c) => c.id === v);
export const categoryOf = (id: CategoryId) => CATEGORIES.find((c) => c.id === id)!;

/** ?topic=… in a link → a category. Forgiving about spelling; unknown topics → null (the form's default). */
export function categoryFromTopic(topic: string | null | undefined): CategoryId | null {
  const t = (topic ?? '').trim().toLowerCase().replace(/[^a-z]/g, '');
  if (!t) return null;
  const aliases: Record<string, CategoryId> = {
    general: 'general', enquiry: 'general', inquiry: 'general',
    programmes: 'programmes', programme: 'programmes', programs: 'programmes', program: 'programmes',
    collaborations: 'collaborations', collaboration: 'collaborations', partnerships: 'collaborations', partnership: 'collaborations', partner: 'collaborations',
    report: 'report', reports: 'report',
    counselling: 'counselling', counseling: 'counselling', guidance: 'counselling',
    others: 'others', other: 'others',
  };
  return aliases[t] ?? null;
}

/** How a counselling sender wants to be reached. */
export const REACH_BY = [
  { id: 'email', label: 'Email', phrase: 'email' },
  { id: 'phone', label: 'Phone call', phrase: 'phone' },
  { id: 'whatsapp', label: 'WhatsApp', phrase: 'WhatsApp' },
] as const;
export type ReachBy = (typeof REACH_BY)[number]['id'];
export const isReachBy = (v: unknown): v is ReachBy => typeof v === 'string' && REACH_BY.some((r) => r.id === v);

/** Counselling requests waiting this long without being attended to are highlighted in the inbox. */
export const COUNSELLING_OVERDUE_DAYS = 7;
export const isOverdue = (createdAt: string, attendedAt: string | null | undefined, now = Date.now()) =>
  !attendedAt && now - new Date(createdAt).getTime() > COUNSELLING_OVERDUE_DAYS * 86_400_000;

/**
 * The JCCF addresses told about a message in this category, from the environment
 * (CONTACT_INFO_EMAIL → "info", CONTACT_PRO_EMAIL → "pro"). Each address once; unset ones are skipped.
 */
export function addressesFor(category: CategoryId, inboxes: Partial<Record<Inbox, string | undefined>>): string[] {
  const list = categoryOf(category).inboxes.map((i) => inboxes[i]?.trim()).filter((a): a is string => Boolean(a));
  return [...new Set(list.map((a) => a.toLowerCase()))];
}
