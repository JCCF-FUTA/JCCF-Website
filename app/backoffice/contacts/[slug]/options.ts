import 'server-only';
import { cloudinaryConfig } from '@/lib/cloudinary';
import { positionSuggestions } from '@/lib/contacts/data';
import type { ContactList } from '@/lib/contacts/fields';
import { currentSession, type ListContext } from '@/lib/lists/data';
import type { ListRule } from '@/lib/lists/rules';
import type { ScreenOptions } from './shared';

/** The parts of a list screen's options every list shares: sessions, fellowships, offices, units. */
export function baseOptions(ctx: ListContext) {
  return {
    sessions: ctx.sessions.map((s) => ({ id: s.id, label: s.label, generation: s.generation_number, name: s.generation_name, theme: s.theme, isCurrent: s.is_current })),
    currentSessionId: currentSession(ctx)?.id ?? null,
    fellowships: ctx.fellowships.map((f) => ({ id: f.id, short: f.short || f.name, name: f.name })),
    offices: ctx.offices.map((x) => ({ id: x.id, label: x.name })),
    units: ctx.units.map((x) => ({ id: x.id, label: x.name })),
    photos: !!cloudinaryConfig(),
  };
}

export function listOptions(list: ContactList, rule: ListRule, used: { position: string | null }[]) {
  return { slug: list.slug, listId: list.id, listName: list.name, rule, positions: positionSuggestions(list, used) };
}

export function screenOptions(ctx: ListContext, list: ContactList, rule: ListRule, used: { position: string | null }[], contacts: ScreenOptions['contacts']): ScreenOptions {
  const base = baseOptions(ctx);
  return { ...base, ...listOptions(list, rule, used), contacts, photos: rule.photos === true && base.photos };
}
