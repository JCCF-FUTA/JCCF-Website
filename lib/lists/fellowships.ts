import 'server-only';
import { getFellowships } from '@/lib/data';
import type { FellowshipRef } from './catalog';

/**
 * The fellowships for the contact lists' checklists and pickers: Sanity's (or the built-in sheet's), each
 * with the id the lists store. A fellowship copied into Sanity by the backoffice has the id
 * "fellowship-" + its slug, which is also what the built-in sheet gets here.
 */
export async function fellowshipRefs(): Promise<FellowshipRef[]> {
  const list = await getFellowships().catch(() => []);
  return list
    .filter((f) => f.type !== 'group' || f.shortName)
    .map((f) => ({ id: f.id ?? `fellowship-${f.slug}`, name: f.name, short: f.shortName ?? null }))
    .sort((a, b) => (a.short ?? a.name).localeCompare(b.short ?? b.name));
}
