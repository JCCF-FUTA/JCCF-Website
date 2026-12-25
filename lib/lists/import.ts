/**
 * Importing a spreadsheet into one list. Pure: the browser shows the review with it, and the server runs it
 * again on what it reads itself before writing anything (lib/lists/import-run.ts).
 *
 * Rows are sorted into: new people; people already in this seat (fill in missing details, or replace them);
 * seats taken by someone else (keep / replace: nothing is chosen for the executive, and nothing can be
 * imported until each is decided); two rows for one seat (pick one); things that couldn't be matched
 * (choose, create a session when ticked, or skip); problems to fix or skip; and possible duplicates
 * (someone in contacts has the same name, or the same birthday and two name words in common), skipped
 * unless the executive says otherwise.
 */
import { isBirthday, parseBirthdayCell, parseDay, parseMonth } from '@/lib/contacts/birthday';
import { clean, cleanEmail, LIMITS } from '@/lib/contacts/fields';
import { matchKey, nameKey, similarKeys } from '@/lib/contacts/import';
import { tidyFirstName } from '@/lib/newsletter/greeting';
import { isEmail } from '@/lib/validate';
import { HOUSEHOLD, matchFellowship, matchNamed, type Alias, type FellowshipRef, type Named } from './catalog';
import { ruleFor, seatKey } from './rules';
import { findSession, normaliseSession, SESSION_LABEL_EXPECTED, type SessionRow } from './sessions';
import { TEMPLATES, type Column } from './templates';

export const MAX_ROWS = 2000;
/** Look-up keys a file can ask about: email, name + phone, name, and one per name word with a birthday. */
export const MAX_KEYS = MAX_ROWS * 8;
export type Field = Column | 'birthday' | 'greeting_name';
export type Values = Partial<Record<Field, string>>;
export type InRow = { row: number; values: Values };

/* ───────────── Columns ───────────── */

/** Other headings people write (compared in lower case, spaces and dashes as "_"). */
const HEADINGS: Record<Field, string[]> = {
  full_name: ['full_name', 'name', 'fullname', 'names', 'full_names'],
  email: ['email', 'e_mail', 'email_address', 'mail'],
  phone: ['phone', 'phone_number', 'telephone', 'mobile', 'tel', 'whatsapp', 'phone_no'],
  fellowship: ['fellowship', 'fellowship_name', 'fellowships'],
  session: ['session', 'year', 'academic_session', 'tenure'],
  generation: ['generation', 'gen', 'generation_number'],
  generation_name: ['generation_name', 'gen_name', 'generationname', 'generation_name_label'],
  office: ['office', 'post', 'portfolio'],
  unit: ['unit', 'unit_name'],
  position: ['position', 'post', 'office', 'role'],
  position_held: ['position_held', 'position', 'office_held', 'role', 'post_held', 'post'],
  title: ['title', 'honorific'],
  greeting_name: ['greeting_name', 'first_name', 'firstname', 'name_to_greet_them_by', 'greet_as', 'greeting', 'preferred_name'],
  note: ['note', 'notes', 'remark', 'remarks', 'comment'],
  birthday_day: ['birthday_day', 'day', 'birth_day', 'day_of_birth'],
  birthday_month: ['birthday_month', 'month', 'birth_month', 'month_of_birth'],
  birthday: ['birthday', 'date_of_birth', 'dob', 'birth_date', 'birthdate'],
  photo_file: ['photo_file', 'photo', 'picture', 'image', 'photo_filename', 'file'],
};

/**
 * The columns this list's file may have: its template, plus a single “birthday” column and an optional
 * first-name column (“name to greet them by”). A first name is never guessed from the full name.
 */
export const fieldsFor = (slug: string): Field[] => [...(TEMPLATES[slug as keyof typeof TEMPLATES] ?? []), 'birthday', 'greeting_name'];

const norm = (h: string) => h.trim().toLowerCase().replace(/[\s\-./]+/g, '_').replace(/^_|_$/g, '');

/** Each heading → the column it is (case doesn't matter), or null when unknown (the executive chooses). */
export function matchHeadings(headings: string[], slug: string): (Field | null)[] {
  const allowed = fieldsFor(slug);
  const used = new Set<Field>();
  return headings.map((h) => {
    const k = norm(String(h ?? ''));
    const f = allowed.find((c) => c === k && !used.has(c)) ?? allowed.find((c) => HEADINGS[c].includes(k) && !used.has(c)) ?? null;
    if (f) used.add(f);
    return f;
  });
}

/** Rows from the sheet (first row the headings) and the chosen column for each heading. Empty rows are left out. */
export function readRows(table: string[][], columns: (Field | null)[]): { rows: InRow[]; tooMany: boolean } {
  const body = table.slice(1).map((cells, i) => ({ cells, row: i + 2 })).filter(({ cells }) => cells.some((c) => String(c ?? '').trim()));
  const rows = body.slice(0, MAX_ROWS).map(({ cells, row }) => {
    const values: Values = {};
    columns.forEach((f, j) => { if (f && !values[f]) values[f] = String(cells[j] ?? '').trim(); });
    return { row, values };
  });
  return { rows, tooMany: body.length > MAX_ROWS };
}

/** The template for a list: its headings and one made-up example row. */
export function template(slug: string): string[][] {
  const ex: Record<Column, string> = {
    generation: '29', generation_name: 'The Lord\'s Watchmen', session: '2026/2027', office: 'General Secretary', unit: 'Drama', position: 'Vice-Chancellor', position_held: 'President, RCF',
    title: 'Prof.', full_name: 'Ada Example', email: 'ada@example.com', phone: '+234 801 234 5678', fellowship: 'RCF', note: '',
    birthday_day: '14', birthday_month: 'Mar', photo_file: 'ada-example.jpg',
  };
  const cols = TEMPLATES[slug as keyof typeof TEMPLATES] ?? [];
  return [[...cols], cols.map((c) => ex[c])];
}

/* ───────────── What the server knows ───────────── */

/** Someone in contacts a row points at. `deleted`: they are in Recently deleted. */
export type Found = { id: string; name: string; deleted?: boolean };
export type Facts = {
  /** Look-up keys (lookupKeys below) → who they find. */
  people: Record<string, Found>;
  /** Seats on this list → who holds each now. */
  holders: Record<string, { contactId: string; memberId: string; name: string }>;
  /** Entries already on this list: `${contactId}|${position lower}|${session label}`. */
  entries: string[];
};
export type Context = {
  sessions: SessionRow[];
  fellowships: FellowshipRef[];
  aliases: Alias[];
  offices: Named[];
  units: Named[];
};

/**
 * What the browser asks the server to look up, for every row: by email, then name + phone; and, for possible
 * duplicates, the name alone and the birthday with each name word.
 */
export function lookupKeys(rows: InRow[]): string[] {
  const out = new Set<string>();
  for (const r of rows) {
    const p = personFrom(r.values, []);
    if (!p) continue;
    const k = matchKey(p);
    if (k) out.add(k);
    if (p.email) { const np = matchKey({ full_name: p.full_name, phone: p.phone }); if (np) out.add(np); }
    out.add(`p:${nameKey(p.full_name)}`);
    for (const s of similarKeys(p)) out.add(s);
  }
  return [...out];
}

/**
 * Someone in contacts this row may be, when nothing matched it for sure: the same name (any case), else the
 * same birthday and two name words in common. People in Recently deleted aren't suggested.
 */
function possibleDuplicate(p: Person, facts: Facts): { found: Found; by: 'name' | 'birthday' } | undefined {
  const byName = facts.people[`p:${nameKey(p.full_name)}`];
  if (byName && !byName.deleted) return { found: byName, by: 'name' };
  const hits = new Map<string, { found: Found; n: number }>();
  for (const k of similarKeys(p)) {
    const f = facts.people[k];
    if (!f || f.deleted) continue;
    const h = hits.get(f.id) ?? { found: f, n: 0 };
    h.n += 1;
    hits.set(f.id, h);
  }
  const best = [...hits.values()].find((h) => h.n >= 2);
  return best && { found: best.found, by: 'birthday' };
}

/* ───────────── The executive's answers ───────────── */

export type Choice = 'keep' | 'replace';
/** “Couldn't match”: what the executive chose instead. fellowshipId null: leave it empty (where allowed). */
export type Fix = { sessionId?: string; fellowshipId?: string | null; officeId?: string; unitId?: string };
export type Decisions = {
  /** People already in this seat: fill in only what's missing (default), or replace their details with the file. */
  mode: 'fill' | 'replace';
  clash: Record<number, Choice>;
  /** Two or more rows for one seat: the row to use. */
  pick: Record<string, number>;
  /** Possible duplicates: skip (default), the same person, or a new person. */
  dupes: Record<number, 'skip' | 'same' | 'new'>;
  fixes: Record<number, Fix>;
  /** Sessions to create (labels), each ticked by the executive. */
  create: string[];
  skip: number[];
  /** Cells fixed in the review. */
  edits: Record<number, Values>;
};
export const NO_DECISIONS: Decisions = { mode: 'fill', clash: {}, pick: {}, dupes: {}, fixes: {}, create: [], skip: [], edits: {} };

/* ───────────── The plan ───────────── */

export type Status = 'new' | 'update' | 'same' | 'clash' | 'twice' | 'unmatched' | 'problem' | 'dupe' | 'skipped';
export type Unmatched = { field: 'session' | 'fellowship' | 'office' | 'unit'; raw: string; required: boolean; newSession?: NewSession };
export type NewSession = { label: string; start: number; end: number; generation: number };
export type Person = {
  full_name: string; email: string | null; phone: string | null; title: string | null; greeting_name: string | null; notes: string | null;
  fellowship: string | null; birthday_day: number | null; birthday_month: number | null;
};
export type Entry = {
  session_id: string | null; session: string | null; fellowship_id: string | null; fellowship_name: string | null;
  office_id: string | null; unit_id: string | null; position: string | null; is_current: boolean;
};
export type PlanRow = {
  row: number;
  name: string;
  status: Status;
  reason?: string;
  problems: string[];
  unmatched: Unmatched[];
  who: { kind: 'new'; key: string } | { kind: 'existing'; id: string; name: string };
  dupe?: Found;
  /** Why it may be them: the same name, or the same birthday and two name words. */
  dupeBy?: 'name' | 'birthday';
  person?: Person;
  entry?: Entry;
  seat: string | null;
  /** Review detail for alumni rows: matched generation/session and optional name from the file. */
  generation?: number | null;
  generationName?: string | null;
  /** “President, RCF, 2026/2027” */
  label: string;
  holder?: { contactId: string; memberId: string; name: string };
  replace?: boolean;
  photo?: string | null;
  values: Values;
};
export type Plan = { rows: PlanRow[]; newSessions: NewSession[]; blocking: number };

const NEW = 'new:';
export const isNewSession = (id: string | null | undefined) => !!id && id.startsWith(NEW);

/** A session's generation number for a new session: the file's, or counted from the nearest known session. */
function guessGeneration(years: { start: number }, sessions: SessionRow[], given: string | undefined): number | null {
  const g = Number(String(given ?? '').replace(/\D/g, ''));
  if (Number.isInteger(g) && g > 0 && g < 1000 && String(given ?? '').trim()) return g;
  if (!sessions.length) return null;
  const near = [...sessions].sort((a, b) => Math.abs(a.start_year - years.start) - Math.abs(b.start_year - years.start))[0];
  const n = near.generation_number + (years.start - near.start_year);
  return n > 0 ? n : null;
}

function personFrom(v: Values, problems: string[]): Person | undefined {
  const full_name = clean(v.full_name, LIMITS.name);
  const email = cleanEmail(v.email);
  if (!full_name) problems.push('No name');
  if (email && !isEmail(email)) problems.push('The email isn’t valid');
  let day: number | null = null;
  let month: number | null = null;
  if (v.birthday_day?.trim() || v.birthday_month?.trim()) {
    day = parseDay(v.birthday_day);
    month = parseMonth(v.birthday_month);
    if (!isBirthday(day, month)) problems.push('The birthday isn’t a real day and month');
  } else if (v.birthday?.trim()) {
    const b = parseBirthdayCell(v.birthday);
    if (b) ({ day, month } = b);
    else problems.push('The birthday can’t be read (try 14 March, or 14/03)');
  }
  if (!full_name) return undefined;
  return {
    full_name, email: email && isEmail(email) ? email : null, phone: clean(v.phone, LIMITS.phone), title: clean(v.title, 40), greeting_name: tidyFirstName(v.greeting_name),
    notes: clean(v.note, LIMITS.notes), fellowship: null, birthday_day: day, birthday_month: month,
  };
}

const entryKey = (contactId: string, position: string | null, session: string | null) => `${contactId}|${(position ?? '').toLowerCase()}|${session ?? ''}`;

/**
 * Sort every row, given what the server found and what the executive decided. `blocking`: rows that still
 * need a decision or a fix; the import is refused while it isn't 0.
 */
export function plan(ctx: Context, slug: string, rows: InRow[], facts: Facts, d: Decisions = NO_DECISIONS): Plan {
  const rule = ruleFor(slug);
  if (!rule) return { rows: [], newSessions: [], blocking: 0 };
  const newSessions = new Map<string, NewSession>();
  const takenGenerations = new Set(ctx.sessions.map((s) => s.generation_number));
  const fellowships = rule.seatBy === 'fellowship' ? [...ctx.fellowships, HOUSEHOLD] : ctx.fellowships;

  const out: PlanRow[] = rows.slice(0, MAX_ROWS).map(({ row, values: raw }) => {
    const v: Values = { ...raw, ...(d.edits[row] ?? {}) };
    const fix = d.fixes[row] ?? {};
    const problems: string[] = [];
    const unmatched: Unmatched[] = [];
    const person = personFrom(v, problems);
    const base: PlanRow = { row, name: person?.full_name ?? clean(v.full_name, LIMITS.name) ?? `Row ${row}`, status: 'new', problems, unmatched, who: { kind: 'new', key: `row:${row}` }, seat: null, label: '', values: v, photo: clean(v.photo_file, 200) };

    // The session (and, for the Household, the generation).
    let session: SessionRow | { id: string; label: string } | null = null;
    if (rule.usesSession) {
      const cell = (v.session ?? '').trim() || (v.generation ?? '').trim();
      if (fix.sessionId) session = ctx.sessions.find((s) => s.id === fix.sessionId) ?? null;
      else if (slug === 'alumni' && v.generation?.trim()) {
        const rawGeneration = v.generation.trim();
        const generation = Number(rawGeneration);
        if (!Number.isInteger(generation) || generation < 1 || generation > 99) {
          problems.push(`The generation number is invalid: “${rawGeneration}”.`);
        } else {
          const matched = ctx.sessions.find((s) => s.generation_number === generation) ?? null;
          if (!matched) {
            problems.push(`generation ${generation} has no session row yet`);
          } else {
            const rawLabel = v.session?.trim();
            if (rawLabel) {
              const normalised = normaliseSession(rawLabel);
              if (!normalised) problems.push(`The session label is invalid. ${SESSION_LABEL_EXPECTED}`);
              else if (normalised.label !== matched.label) problems.push(`Session label disagrees: row has “${normalised.label}”, generation ${generation} is “${matched.label}”.`);
            }
            if (!problems.length) session = matched;
          }
        }
      } else if (cell) {
        session = findSession(v.session?.trim() || v.generation, ctx.sessions);
        if (!session) {
          const years = normaliseSession(v.session);
          if (v.session?.trim() && !years) problems.push(`The session label is invalid. ${SESSION_LABEL_EXPECTED}`);
          let offer: NewSession | undefined;
          if (years) {
            const generation = guessGeneration(years, ctx.sessions, v.generation);
            const clashes = (g: number) => takenGenerations.has(g) || [...newSessions.values()].some((n) => n.generation === g && n.label !== years.label);
            if (generation && !clashes(generation) && !ctx.sessions.some((s) => s.start_year < years.end && years.start < s.end_year)) {
              offer = newSessions.get(years.label) ?? { label: years.label, start: years.start, end: years.end, generation };
            }
          }
          if (offer && d.create.includes(offer.label)) {
            newSessions.set(offer.label, offer);
            session = { id: NEW + offer.label, label: offer.label };
          } else {
            unmatched.push({ field: 'session', raw: cell, required: !!rule.seatBy, newSession: offer });
          }
        }
      } else if (rule.seatBy) unmatched.push({ field: 'session', raw: '', required: true });
    }

    // Fellowship, office, unit.
    let fellowship: FellowshipRef | null = null;
    if (rule.usesFellowship) {
      const cell = (v.fellowship ?? '').trim();
      if (fix.fellowshipId !== undefined) fellowship = fix.fellowshipId ? fellowships.find((f) => f.id === fix.fellowshipId) ?? null : null;
      else if (cell) {
        fellowship = matchFellowship(cell, fellowships, ctx.aliases);
        if (!fellowship) unmatched.push({ field: 'fellowship', raw: cell, required: rule.seatBy === 'fellowship' });
      }
      if (!fellowship && rule.seatBy === 'fellowship' && !unmatched.some((u) => u.field === 'fellowship')) unmatched.push({ field: 'fellowship', raw: '', required: true });
    }
    let office: Named | null = null;
    if (rule.seatBy === 'office') {
      office = fix.officeId ? ctx.offices.find((o) => o.id === fix.officeId) ?? null : matchNamed(v.office, ctx.offices);
      if (!office) unmatched.push({ field: 'office', raw: (v.office ?? '').trim(), required: true });
    }
    let unit: Named | null = null;
    if (rule.seatBy === 'unit') {
      unit = fix.unitId ? ctx.units.find((u) => u.id === fix.unitId) ?? null : matchNamed(v.unit, ctx.units);
      if (!unit) unmatched.push({ field: 'unit', raw: (v.unit ?? '').trim(), required: true });
    }
    const typed = clean(slug === 'alumni' ? v.position_held : v.position, LIMITS.position);
    if (rule.seatBy === 'position' && !typed) problems.push('No position');

    if (person && fellowship) person.fellowship = fellowship.id === HOUSEHOLD.id ? null : fellowship.name;
    const position = rule.fixedPosition ?? office?.name ?? (unit ? `Assistant Coordinator, ${unit.name}` : typed);
    const fellowshipName = fellowship ? (fellowship.id === HOUSEHOLD.id ? HOUSEHOLD.name : fellowship.name) : null;
    const entry: Entry = {
      session_id: session?.id ?? null, session: session?.label ?? null,
      fellowship_id: rule.usesFellowship ? fellowship?.id ?? null : null, fellowship_name: rule.usesFellowship ? fellowshipName : null,
      office_id: office?.id ?? null, unit_id: unit?.id ?? null, position, is_current: true,
    };
    const where = rule.seatBy === 'fellowship' ? fellowship?.short ?? fellowship?.name : null;
    const label = [slug === 'jccf-unit-assistants' && unit ? `${unit.name} unit` : position, where, session?.label].filter(Boolean).join(', ');
    const generation = slug === 'alumni' && v.generation?.trim() ? Number(v.generation.trim()) : null;
    const generationName = slug === 'alumni' ? clean(v.generation_name, 100) : null;
    Object.assign(base, { person, entry, label, seat: seatKey(slug, entry), generation: Number.isInteger(generation) ? generation : null, generationName });

    if (d.skip.includes(row)) return { ...base, status: 'skipped', reason: 'You chose to skip it' };
    if (problems.length) return { ...base, status: 'problem' };
    if (unmatched.some((u) => u.required || u.raw)) return { ...base, status: 'unmatched' };

    // Who: by email, then name + phone; a name (or a birthday and part of the name) is only a possible duplicate.
    const c = { email: person!.email, full_name: person!.full_name, phone: person!.phone };
    const k = matchKey(c);
    let found = k ? facts.people[k] : undefined;
    if (!found && c.email) { const np = matchKey({ full_name: c.full_name, phone: c.phone }); if (np) found = facts.people[np]; }
    if (found?.deleted) return { ...base, status: 'problem', problems: [`${found.name} is in Recently deleted. Restore them first, or change the email.`] };
    if (found) return { ...base, status: 'update', who: { kind: 'existing', id: found.id, name: found.name } };
    const maybe = possibleDuplicate(person!, facts);
    if (maybe) {
      const { found: dupe, by: dupeBy } = maybe;
      const said = d.dupes[row] ?? 'skip';
      if (said === 'skip') return { ...base, status: 'dupe', dupe, dupeBy, reason: `Possibly ${dupe.name}, already in contacts` };
      if (said === 'same') return { ...base, status: 'update', dupe, dupeBy, who: { kind: 'existing', id: dupe.id, name: dupe.name } };
      return { ...base, dupe, dupeBy, who: { kind: 'new', key: k ?? `row:${row}` } };
    }
    return { ...base, who: { kind: 'new', key: k ?? `row:${row}` } };
  });

  // Two or more rows for one seat: the executive picks one.
  const bySeat = new Map<string, PlanRow[]>();
  for (const r of out) if (r.seat && (r.status === 'new' || r.status === 'update')) bySeat.set(r.seat, [...(bySeat.get(r.seat) ?? []), r]);
  for (const [seat, group] of bySeat) {
    if (group.length < 2) continue;
    const chosen = d.pick[seat];
    for (const r of group) {
      if (chosen == null) { r.status = 'twice'; r.reason = `Rows ${group.map((g) => g.row).join(', ')} all want ${r.label}`; }
      else if (r.row !== chosen) { r.status = 'skipped'; r.reason = `Row ${chosen} was chosen for ${r.label}`; }
    }
  }

  // Someone already in the seat, or already on the list the same way.
  const seen = new Map<string, number>();
  for (const r of out) {
    if (r.status !== 'new' && r.status !== 'update') continue;
    const who = r.who.kind === 'existing' ? r.who.id : r.who.key;
    const same = entryKey(who, r.entry!.position, r.entry!.session);
    if (!r.seat && seen.has(same)) { r.status = 'skipped'; r.reason = `The same as row ${seen.get(same)}`; continue; }
    seen.set(same, r.row);
    const holder = r.seat ? facts.holders[r.seat] : undefined;
    if (holder) {
      if (r.who.kind === 'existing' && holder.contactId === r.who.id) { r.status = 'same'; continue; }
      r.holder = holder;
      const choice = d.clash[r.row];
      if (!choice) { r.status = 'clash'; continue; }
      if (choice === 'keep') { r.status = 'skipped'; r.reason = `${holder.name} keeps ${r.label}`; continue; }
      r.replace = true;
    } else if (!r.seat && r.who.kind === 'existing' && facts.entries.includes(entryKey(r.who.id, r.entry!.position, r.entry!.session))) {
      r.status = 'same';
    }
  }

  const blocking = out.filter((r) =>
    r.status === 'clash' || r.status === 'twice' || r.status === 'unmatched' ||
    (r.status === 'problem' && !(slug === 'alumni' && r.problems.some((problem) => /session label disagrees|generation \d+ has no session row yet|generation number is invalid/i.test(problem))))
  ).length;
  return { rows: out, newSessions: [...newSessions.values()], blocking };
}

/** The sentence on a seat card: “RCF already has a President for 2026/2027: Tolu Ade.” */
export function clashSentence(slug: string, r: PlanRow): string {
  const holder = r.holder?.name ?? 'someone';
  const e = r.entry!;
  const rule = ruleFor(slug);
  switch (rule?.seatBy) {
    case 'fellowship': return `${r.label.split(', ')[1] ?? 'That fellowship'} already has a ${rule.holder} for ${e.session}: ${holder}.`;
    case 'office': return `${e.session} already has a ${e.position}: ${holder}.`;
    case 'unit': return `The ${r.label.split(', ')[0]} already has an assistant for ${e.session}: ${holder}.`;
    case 'position': return `${e.position} is already held by ${holder}.`;
    default: return `${r.label} is already taken by ${holder}.`;
  }
}
