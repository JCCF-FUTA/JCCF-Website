/**
 * Turning the day's due messages into emails, and deciding which fit in the day's allowance. Pure.
 *
 * - One combined email per person per day for reminders, recaps and greetings, sections in this order:
 *   the day-of email, other reminders (soonest first), recaps, then the greeting.
 * - People with the same set of sections share one "envelope" (one rendered email, one campaign row).
 * - allocate() hands out the allowance by priority (config.ts priorityOf), keeping BACKUP_RESERVE free for
 *   alerts that fall back to Brevo before anything below priority 2 is sent.
 */
import { BACKUP_RESERVE, CARRIES_OVER, type Kind } from './config';
import type { Person } from './people';

export type DueMessage = {
  id: number;
  kind: Kind;
  ref: string;
  offset_days: number;
  due_date: string;
  send_at: string;
  priority: number;
  title: string | null;
  subject_override: string | null;
  body_override: string | null;
};

/** Section order inside the combined email. */
export function sectionRank(m: Pick<DueMessage, 'kind' | 'offset_days'>): number {
  switch (m.kind) {
    case 'reminder': return m.offset_days === 0 ? 0 : 10 + m.offset_days;
    case 'recap': return 100;
    case 'new_year': return 200;
    case 'new_month': return 201;
    case 'holiday': return 202;
    default: return 300;
  }
}

export type DailyGroup = { messages: DueMessage[]; people: Person[] };

/**
 * Group everyone's sections into envelopes. `items` pairs each combinable message with the people who
 * should get it today (already filtered for preferences and for who has had it).
 */
export function combineDaily(items: { message: DueMessage; people: Person[] }[]): DailyGroup[] {
  const perPerson = new Map<string, { person: Person; messages: DueMessage[] }>();
  for (const { message, people } of items) {
    for (const p of people) {
      const e = perPerson.get(p.email) ?? { person: p, messages: [] };
      if (!e.messages.some((m) => m.id === message.id)) e.messages.push(message);
      perPerson.set(p.email, e);
    }
  }
  const groups = new Map<string, DailyGroup>();
  for (const { person, messages } of perPerson.values()) {
    const sorted = [...messages].sort((a, b) => sectionRank(a) - sectionRank(b) || a.id - b.id);
    const key = sorted.map((m) => m.id).join(',');
    const g = groups.get(key) ?? { messages: sorted, people: [] };
    g.people.push(person);
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => priorityOfGroup(a) - priorityOfGroup(b) || b.people.length - a.people.length);
}

export const priorityOfGroup = (g: { messages: Pick<DueMessage, 'priority'>[] }) => Math.min(...g.messages.map((m) => m.priority));
/** True when every section can wait for tomorrow (greetings, "Send later"). */
export const groupCarriesOver = (g: { messages: Pick<DueMessage, 'kind'>[] }) => g.messages.every((m) => CARRIES_OVER(m.kind));

/**
 * How many of each envelope go today. Envelopes are served in priority order; priority 1 may use
 * everything that's left, the rest stop `reserve` short of it. Returns counts in the input's order.
 */
export function allocate(envelopes: { priority: number; count: number }[], left: number, reserve = BACKUP_RESERVE): number[] {
  const order = envelopes.map((e, i) => i).sort((a, b) => envelopes[a].priority - envelopes[b].priority || a - b);
  const out = envelopes.map(() => 0);
  let used = 0;
  for (const i of order) {
    const room = Math.max(0, (envelopes[i].priority <= 1 ? left : left - reserve) - used);
    out[i] = Math.min(envelopes[i].count, room);
    used += out[i];
  }
  return out;
}
