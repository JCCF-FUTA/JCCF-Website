/**
 * Office order for the Household Executive. Pure (no server imports): used by the site, the importer,
 * the migration script's tests and Studio's seed.
 *
 * The default is the constitution's list of the Household Executive, in its order. Studio's "Office order"
 * document replaces it once someone saves one. Names are matched loosely ("Household President",
 * "President" and "president" are the same office) and through each office's other names, so a sheet that
 * says "PRO" still sorts as the Public Relations Officer/Publicity Coordinator.
 */
export type OfficeEntry = { office: string; alsoCalled?: string[] };

export const DEFAULT_OFFICE_ORDER: OfficeEntry[] = [
  { office: 'President', alsoCalled: ['Household President'] },
  { office: 'Vice President', alsoCalled: ['VP', 'Vice-President'] },
  { office: 'General Secretary', alsoCalled: ['Gen Sec', 'Secretary'] },
  { office: 'Prayer/Evangelism Coordinator', alsoCalled: ['Prayer Coordinator', 'Prayer Secretary', 'Evangelism Coordinator'] },
  {
    office: 'Sisters Coordinator, Financial Secretary/Treasurer',
    alsoCalled: ['Sisters Coordinator & Financial Secretary/Treasurer', 'Financial Secretary/Treasurer', 'Financial Secretary', 'Treasurer', 'Sisters Coordinator'],
  },
  {
    office: 'Public Relations Officer/Publicity Coordinator',
    alsoCalled: ['PRO/Publicity Coordinator', 'PRO', 'Public Relations Officer', 'Publicity Coordinator', 'Publicity Secretary'],
  },
  { office: 'Organizing Coordinator', alsoCalled: ['Organising Coordinator', 'Organizing Secretary', 'Organising Secretary', 'Transport & Organising Secretary'] },
  { office: 'Ushering Coordinator' },
  { office: 'Choir Coordinator' },
  { office: 'Drama Coordinator' },
];

/** "Household President" → "president"; "Sisters Coordinator & Fin. Sec." → "sisters coordinator and fin sec". */
export function normalizeOffice(s: string) {
  return s
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b(the|household|jccf)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Position of an office in the order (0 = first). Offices not in the list come after all listed ones. */
export function officeRank(office: string, order: OfficeEntry[] = DEFAULT_OFFICE_ORDER): number {
  const key = normalizeOffice(office);
  const i = order.findIndex((e) => [e.office, ...(e.alsoCalled ?? [])].some((n) => normalizeOffice(n) === key));
  return i === -1 ? order.length : i;
}

/** Members in office order; unknown offices after the known ones, by office then name. Never mutates. */
export function sortMembers<T extends { office: string; fullName: string }>(members: T[], order: OfficeEntry[] = DEFAULT_OFFICE_ORDER): T[] {
  return [...members].sort((a, b) =>
    officeRank(a.office, order) - officeRank(b.office, order)
    || a.office.localeCompare(b.office)
    || a.fullName.localeCompare(b.fullName));
}

/** 1 → "1st", 22 → "22nd", 13 → "13th". */
export function ordinal(n: number) {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
  return `${n}${suffix}`;
}

/** Titles that are never part of a name ("Prof.", "Dr", "Rev.", "Pastor", "Apostle", …). */
const TITLES = /^(prof|professor|dr|doctor|rev|revd|reverend|ven|venerable|pastor|pst|apostle|bishop|evangelist|evang|mr|mrs|miss|ms|engr|bro|sis)$/i;

/** One letter for an avatar: the surname's initial, skipping titles ("Prof. E. O. Laseinde" → "L"). */
export function initials(fullName: string) {
  const words = fullName
    .replace(/\(.*?\)/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}'-]/gu, ''))
    .filter((w) => w && !TITLES.test(w));
  if (!words.length) return '?';
  return words[words.length - 1][0].toUpperCase();
}

/** Same person in the same office? Case, spacing and punctuation don't matter. */
export const memberKey = (office: string, fullName: string) =>
  `${normalizeOffice(office)}|${fullName.toLowerCase().replace(/[^\p{L}0-9]+/gu, ' ').trim()}`;
