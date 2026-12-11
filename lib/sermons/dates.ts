/**
 * The date a sermon shows on the site, and is sorted by: the date it was preached when that's set, otherwise
 * the date of the programme it's linked to, otherwise the date it was added (uploaded). Pure; the GROQ
 * queries (lib/sanity/queries.ts SHOWN_DATE) do the same so Sanity sorts by it too.
 */
export function shownSermonDate(s: { datePreached?: string | null; programmeStart?: string | null; date?: string | null }): string {
  return s.datePreached || s.programmeStart || s.date || '';
}

/** Newest first by the shown date. */
export const byShownDateDesc = <T extends { datePreached?: string | null; programmeStart?: string | null; date?: string | null }>(a: T, b: T) =>
  shownSermonDate(b).localeCompare(shownSermonDate(a));
