import 'server-only';
import { sanityFetch } from '@/lib/sanity/client';
import { integrations } from '@/lib/integrations';
import { DEFAULT_TYPES, findType, type ProgrammeTypeDef } from './programme-types';
import type { Programme } from '../types';

const TYPES_QUERY = `*[_type == "programmeType" && !(_id in path("drafts.**"))] | order(name asc){
  "id": _id, name, "slug": slug.current, "hasSermons": coalesce(hasSermons, true), "sermonModel": coalesce(sermonModel, "ministers"),
  "days": coalesce(days, 1), "sermonDays": coalesce(sermonDays, []), "offDays": coalesce(offDays[]{ day, label }, []),
  "livestreamAllowed": coalesce(livestreamAllowed, true), "defaultMinisters": coalesce(defaultMinisters, 1),
  "defaultDescription": coalesce(defaultDescription, ""), "series": coalesce(series, "other"), "aliases": coalesce(aliases, []), "retired": coalesce(retired, false) }`;

/**
 * The programme types: those saved in Settings, plus any built-in default not saved yet (so the site works
 * before the types are seeded). A saved type replaces the default with the same web address.
 */
export async function getProgrammeTypes(): Promise<ProgrammeTypeDef[]> {
  const saved = integrations.sanity ? ((await sanityFetch<ProgrammeTypeDef[]>(TYPES_QUERY).catch(() => null)) ?? []) : [];
  const bySlug = new Set(saved.map((t) => t.slug));
  return [...saved, ...DEFAULT_TYPES.filter((t) => !bySlug.has(t.slug))];
}

/** A programme's type: the one picked, else one its type label or title names (older programmes). */
export function typeOfProgramme(p: Pick<Programme, 'type' | 'kind' | 'title'>, types: ProgrammeTypeDef[]): ProgrammeTypeDef | null {
  if (p.type?.slug) return types.find((t) => t.slug === p.type!.slug) ?? p.type;
  return findType(p.kind, types) ?? types.find((t) => [t.name, ...t.aliases].some((n) => p.title?.toLowerCase().includes(n.toLowerCase()))) ?? null;
}
