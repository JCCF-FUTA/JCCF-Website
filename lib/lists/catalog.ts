/**
 * The fixed vocabulary of the contact lists. Pure. Migration 0009 seeds the same values into
 * public.household_offices, public.units and public.fellowship_aliases, where executives can add
 * other names later; these constants are the starting point and the fallback for tests.
 *
 * From the JCCF constitution (2024):
 *  - Household Executive offices, in order: Article 5, Section 1.
 *  - Household units: Article 5, Section 4. Each unit has an assistant coordinator appointed by the
 *    Household Executive (Article 6, Section 1B vii and each unit's leadership section).
 */
export type Named = { id: string; name: string; aliases: string[]; sort_order: number };

/**
 * Office names exactly as the constitution writes them, in its order, with other names people use.
 * (Kept free of imports so the Node scripts can read it; lib/leadership/offices.ts has the same order.)
 */
export const OFFICES: { name: string; aliases: string[] }[] = [
  { name: 'President', aliases: ['Household President', 'Pres', 'Household Pres'] },
  { name: 'Vice President', aliases: ['VP', 'V.P.', 'Vice-President', 'Vice Pres'] },
  { name: 'General Secretary', aliases: ['GS', 'G.S.', 'Gen Sec', 'Gen. Sec.', 'Secretary'] },
  { name: 'Prayer/Evangelism Coordinator', aliases: ['Prayer Coordinator', 'Prayer Secretary', 'Evangelism Coordinator', 'Prayer and Evangelism Coordinator', 'Prayer Sec'] },
  { name: 'Sisters Coordinator, Financial Secretary/Treasurer', aliases: ['Sisters Coordinator & Financial Secretary/Treasurer', 'Financial Secretary/Treasurer', 'Financial Secretary', 'Treasurer', 'Sisters Coordinator', 'Fin Sec', 'Fin. Sec.', 'FS'] },
  { name: 'Public Relations Officer/Publicity Coordinator', aliases: ['PRO/Publicity Coordinator', 'PRO', 'P.R.O.', 'Public Relations Officer', 'Publicity Coordinator', 'Publicity Secretary', 'Publicity'] },
  { name: 'Organizing Coordinator', aliases: ['Organising Coordinator', 'Organizing Secretary', 'Organising Secretary', 'Transport & Organising Secretary', 'Organizing Sec', 'Organising Sec'] },
  { name: 'Ushering Coordinator', aliases: ['Ushering'] },
  { name: 'Choir Coordinator', aliases: ['Choir', 'Music Coordinator'] },
  { name: 'Drama Coordinator', aliases: ['Drama'] },
];

/** Household units (constitution order) with other names. */
export const UNITS: { name: string; aliases: string[] }[] = [
  { name: 'Choir', aliases: ['Choir Unit', 'Mass Choir', 'JCCF Mass Choir', 'Music'] },
  { name: 'Drama', aliases: ['Drama Unit'] },
  { name: 'Publicity', aliases: ['Publicity Unit', 'Media', 'PRO Unit'] },
  { name: 'Ushering', aliases: ['Ushering Unit', 'Ushers'] },
  { name: 'Organizing', aliases: ['Organizing Unit', 'Organising', 'Organising Unit'] },
];

/**
 * The 26 fellowships, with the Sanity document id each one gets when copied into Sanity
 * ("fellowship-" + the slug of its short name: app/backoffice/fellowships/actions.ts) and other names.
 */
export const FELLOWSHIPS: { id: string; name: string; short: string; aliases: string[] }[] = [
  ['ALF', 'Abundant Life Fellowship', ['ALF (CACSA)', 'ALF CACSA']],
  ['ACCF', 'All Christian Campus Fellowship', []],
  ['ASF', 'Anglican Student Fellowship', ['Anglican Students Fellowship']],
  ['APSM', 'Apply Praise Student Ministry', ['Apply Praise']],
  ['BSF', 'Baptist Student Fellowship', ['Baptist Students Fellowship']],
  ['CCF-NIFES', 'Campus Christian Fellowship – Nigeria Fellowship of Evangelical Students', ['CCF NIFES', 'CCF/NIFES', 'NIFES', 'CCF', 'Campus Christian Fellowship']],
  ['CYF', 'Chapel Youth Fellowship', []],
  ['CSF-FOLC', 'Charismatic Student Fellowship – Fountain of Life Community', ['CSF FOLC', 'CSF/FOLC', 'CSF', 'FOLC', 'Charismatic Student Fellowship']],
  ['CSU', 'Cherubim and Seraphim Church Unification Campus Fellowship', ['C&S', 'C and S', 'Cherubim and Seraphim']],
  ['CASOR', 'Christ Ambassador Student Outreach', ['Christ Ambassadors Student Outreach']],
  ['CACCF', 'Christ Apostolic Church Campus Fellowship', ['CAC Campus Fellowship', 'CAC CF']],
  ['CFi', 'Christian Fellowship International', ['CFI']],
  ['ESM', 'ECWA Student Ministry', ['ECWA Students Ministry', 'ECWA']],
  ['FSF', 'Foursquare Student Fellowship', ['Foursquare']],
  ['GSF', 'Gofamint Student Fellowship', ['GOFAMINT', 'Gofamint Students Fellowship']],
  ['HCF', 'Holiness Campus Fellowship', []],
  ['LCF', 'Life Campus Fellowship', []],
  ['MCF', 'Methodist Campus Fellowship', ['Methodist']],
  ['MFMCF', 'Mountain of Fire and Miracles Campus Fellowship', ['MFM', 'MFM CF', 'MFM Campus Fellowship']],
  ['NLCF', 'New Life Campus Fellowship', []],
  ['RCF', 'Redeemed Christian Fellowship', ['RCCF', 'Redeemed']],
  ['RhemaCF', 'Rhema Campus Fellowship', ['Rhema CF', 'Rhema', 'RCF Rhema']],
  ['SUCF', 'Scripture Union Campus Fellowship', ['SU', 'Scripture Union']],
  ['TACESF', 'The African Church Evangelical Students Fellowship', ['African Church', 'TAC ESF']],
  ['TACSFON', 'The Apostolic Church Student Fellowship of Nigeria', ['TAC', 'Apostolic Church', 'TACSFON FUTA']],
  ['WCF', 'Winners’ Campus Fellowship', ['Winners Campus Fellowship', 'Winners', "Winner's Campus Fellowship"]],
].map(([short, name, aliases]) => ({
  id: `fellowship-${slug(short as string)}`,
  name: name as string,
  short: short as string,
  aliases: aliases as string[],
}));

function slug(s: string) {
  return s.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/**
 * The Household Executive sit on the Committee of Presidents (and some lists) for JCCF itself, not for a
 * fellowship. They are recorded with this fellowship id, which never takes a fellowship seat.
 */
export const HOUSEHOLD = { id: 'jccf-household', name: 'JCCF Household Executive', short: 'JCCF', aliases: ['JCCF', 'JCCF FUTA', 'JCCF Household', 'Household Executive', 'Household'] };

/**
 * For matching: case, punctuation, dashes and "the" don't matter; ’ and ' are the same. `drop`: other
 * words to ignore (offices ignore "Household" and "JCCF": "JCCF President" is the President).
 */
export function nameKey(s: unknown, drop: string[] = []) {
  const words = ['the', 'futa', ...drop].join('|');
  return String(s ?? '')
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9']+/g, ' ')
    .replace(/'/g, '')
    .replace(new RegExp(`\\b(${words})\\b`, 'g'), ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export type FellowshipRef = { id: string; name: string; short?: string | null };
export type Alias = { alias: string; fellowship_id: string; fellowship_name?: string };

/** The ways a typed name is compared: as written, without spaces ("Rhema CF" = "RhemaCF"), without brackets. */
function keys(raw: unknown) {
  const full = nameKey(raw);
  const bare = nameKey(String(raw ?? '').replace(/\(.*?\)/g, ' '));
  return [...new Set([full, full.replace(/ /g, ''), bare, bare.replace(/ /g, '')].filter(Boolean))];
}

/**
 * A fellowship from what a sheet or a person wrote: its short name, full name, or any alias.
 * The fellowships themselves come from Sanity (or the built-in list); aliases from the admin.
 * "JCCF" (the Household Executive) is matched only when `household` is passed in the list.
 */
export function matchFellowship(raw: unknown, fellowships: FellowshipRef[], aliases: Alias[] = []): FellowshipRef | null {
  const want = keys(raw);
  if (!want.length) return null;
  const hit = (name: unknown) => keys(name).some((k) => want.includes(k));
  const direct = fellowships.find((f) => hit(f.name) || (f.short && hit(f.short)) || hit(f.id.replace(/^fellowship-/, '')));
  if (direct) return direct;
  const a = aliases.find((x) => hit(x.alias));
  return a ? fellowships.find((f) => f.id === a.fellowship_id) ?? null : null;
}

/** An office or unit from its name or any other name ("JCCF PRO" is the PRO). */
export function matchNamed<T extends { name: string; aliases: string[] }>(raw: unknown, list: T[]): T | null {
  const drop = ['household', 'jccf'];
  const k = nameKey(raw, drop);
  if (!k) return null;
  return list.find((o) => nameKey(o.name, drop) === k) ?? list.find((o) => o.aliases.some((a) => nameKey(a, drop) === k)) ?? null;
}

/** Every alias the migration seeds: short names, full names and other names, each pointing at its fellowship. */
export function seedAliases(): Alias[] {
  const out = new Map<string, Alias>();
  for (const f of FELLOWSHIPS) {
    for (const a of [f.short, f.name, ...f.aliases]) {
      const k = a.toLowerCase();
      if (!out.has(k)) out.set(k, { alias: a, fellowship_id: f.id });
    }
  }
  return [...out.values()];
}
