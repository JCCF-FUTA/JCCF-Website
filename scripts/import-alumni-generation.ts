import 'server-only';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { supabaseAdmin } from '../lib/supabase/admin.ts';
import { normaliseSession, SESSION_LABEL_EXPECTED } from '../lib/lists/sessions.ts';

type CsvRow = { line: number; generation: number; generationName: string | null; session: string; fullName: string; position: string | null };
type AlumniMembership = { id: string; contact_id: string; position: string | null; session_id: string | null };
type Contact = { id: string; full_name: string; title: string | null; deleted_at: string | null };
type AlumniSession = { id: string; generation_number: number; generation_name: string | null; label: string };
type CreateRow = { row: CsvRow; contactId: string | null; sessionId: string };

function parseCsv(source: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], value = '', quoted = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') { value += '"'; i++; }
      else if (ch === '"') quoted = false;
      else value += ch;
    } else if (ch === '"' && value === '') quoted = true;
    else if (ch === ',') { row.push(value); value = ''; }
    else if (ch === '\n') { row.push(value.replace(/\r$/, '')); rows.push(row); row = []; value = ''; }
    else value += ch;
  }
  if (value.length || row.length) { row.push(value.replace(/\r$/, '')); rows.push(row); }
  return rows;
}

const key = (value: string) => value.trim().toLowerCase().replace(/[\s-]+/g, '_');
const nameKey = (value: string) => value
  .replace(/\([^)]*\)/g, (part) => /rev\.?|reverend|pastor|past\.?|dr\.?|doctor|prof\.?|professor|mr\.?|mrs\.?|ms\.?|miss|engr\.?|engineer|chief|sir|hon\.?|honourable|bishop|elder|deacon|apostle|evangelist|minister|alhaji|alhaja|mallam|captain|colonel/i.test(part) ? ' ' : part)
  .replace(/^\s*(?:(?:rev(?:erend)?|pastor|past\.?|dr|doctor|prof(?:essor)?|mr|mrs|ms|miss|engr|engineer|chief|sir|hon(?:ourable)?|honorable|bishop|elder|deacon|apostle|evangelist|minister|alhaji|alhaja|mallam|capt(?:ain)?|col(?:onel)?)\.?\s+)+/i, '')
  .replace(/\s+(?:(?:ph\.?d|esq\.?|jr\.?|sr\.?|ii|iii|iv)\.?\s*)+$/i, '')
  .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
const positionKey = (value: string | null | undefined) => (value ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
const isNewGeneralSecretary = (row: CsvRow) =>
  row.generation >= 26 && row.generation <= 29 && /^(?:general secretary|gen(?:eral)? sec(?:retary)?)\b/.test(positionKey(row.position));

function readRows(source: string): { rows: CsvRow[]; invalid: number } {
  const [head, ...records] = parseCsv(source.replace(/^\uFEFF/, ''));
  if (!head) throw new Error('The CSV is empty.');
  const columns = new Map(head.map((name, i) => [key(name), i]));
  const col = (row: string[], name: string) => row[columns.get(name) ?? -1]?.trim() ?? '';
  for (const required of ['generation', 'generation_name', 'session', 'full_name', 'position_held']) {
    if (!columns.has(required)) throw new Error(`Missing CSV column: ${required}`);
  }
  const rows: CsvRow[] = [];
  let invalid = 0;
  records.forEach((record, index) => {
    if (record.every((v) => !v.trim())) return;
    const generation = Number(col(record, 'generation'));
    const fullName = col(record, 'full_name');
    const session = normaliseSession(col(record, 'session'));
    if (!Number.isInteger(generation) || generation < 1 || generation > 99 || !fullName) {
      console.log(`SKIP line ${index + 2}: invalid generation or missing name`); invalid++; return;
    }
    if (!session) {
      console.log(`SKIP line ${index + 2}: invalid session label. ${SESSION_LABEL_EXPECTED}`); invalid++; return;
    }
    rows.push({ line: index + 2, generation, generationName: col(record, 'generation_name') || null, session: session.label, fullName, position: col(record, 'position_held') || null });
  });
  return { rows, invalid };
}

async function main() {
  const args = process.argv.slice(2);
  const csvPath = args.find((arg) => !arg.startsWith('--'));
  const apply = args.includes('--apply');
  const createMissing = args.includes('--create-missing');
  if (!csvPath || args.some((arg) => arg.startsWith('--') && !['--apply', '--create-missing'].includes(arg))) {
    console.error('Usage: node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --conditions=react-server --experimental-strip-types --env-file-if-exists=.env.local scripts/import-alumni-generation.ts <CSV_PATH> [--apply] [--create-missing]');
    process.exitCode = 2; return;
  }
  if (createMissing && !apply) console.log('Dry run: --create-missing is preview-only without --apply.');
  const csv = await readFile(resolve(csvPath), 'utf8');
  const { rows, invalid } = readRows(csv);
  const db = supabaseAdmin();
  if (!db) throw new Error('Supabase server credentials are not configured. No key was displayed.');

  const { data: list, error: listError } = await db.from('contact_lists').select('id').eq('slug', 'alumni').maybeSingle();
  if (listError || !list) throw new Error(listError?.message ?? 'The Alumni list was not found.');
  const { data: sessionRows, error: sessionsError } = await db.from('sessions')
    .select('id, generation_number, generation_name, label').order('generation_number');
  if (sessionsError) throw new Error(sessionsError.message);
  const sessionByGeneration = new Map(((sessionRows ?? []) as AlumniSession[]).map((session) => [session.generation_number, session]));
  const memberships: AlumniMembership[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('contact_list_members').select('id, contact_id, position, session_id')
      .eq('list_id', list.id).is('deleted_at', null).order('id').range(from, from + 999);
    if (error) throw new Error(error.message);
    memberships.push(...((data ?? []) as AlumniMembership[]));
    if ((data ?? []).length < 1000) break;
  }
  const contactById = new Map<string, Contact>();
  const ids = [...new Set(memberships.map((m) => m.contact_id))];
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await db.from('contacts').select('id, full_name, title, deleted_at').in('id', ids.slice(i, i + 100));
    if (error) throw new Error(error.message);
    for (const contact of (data ?? []) as Contact[]) if (!contact.deleted_at) contactById.set(contact.id, contact);
  }
  console.log(`Active Alumni memberships loaded: ${memberships.filter((m) => contactById.has(m.contact_id)).length}`);
  const byName = new Map<string, AlumniMembership[]>();
  for (const membership of memberships) {
    const contact = contactById.get(membership.contact_id);
    if (!contact) continue;
    const name = nameKey(`${contact.title ?? ''} ${contact.full_name}`);
    if (!name) continue;
    byName.set(name, [...(byName.get(name) ?? []), membership]);
  }

  let matched = 0, skipped = invalid, ambiguous = 0, unmatched = 0, sessionMismatched = 0, written = 0;
  const updates = new Map<string, { row: CsvRow; sessionId: string }>();
  let contactsByName = new Map<string, Contact[]>();
  if (createMissing) {
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db.from('contacts').select('id, full_name, title, deleted_at').order('id').range(from, from + 999);
      if (error) throw new Error(error.message);
      for (const contact of (data ?? []) as Contact[]) {
        if (contact.deleted_at) continue;
        const name = nameKey(`${contact.title ?? ''} ${contact.full_name}`);
        contactsByName.set(name, [...(contactsByName.get(name) ?? []), contact]);
      }
      if ((data ?? []).length < 1000) break;
    }
  }
  const createRows: CreateRow[] = [];
  for (const row of rows) {
    const session = sessionByGeneration.get(row.generation);
    if (!session || session.label !== row.session) {
      skipped++; sessionMismatched++;
      console.log(`SESSION MISMATCH line ${row.line}: generation ${row.generation} says ${row.session}, but the sessions table ${session ? `has ${session.label}` : 'has no matching generation'}; skipped`);
      continue;
    }
    const candidates = byName.get(nameKey(row.fullName)) ?? [];
    const withPosition = candidates.filter((member) => member.position != null);
    const narrowed = row.position && withPosition.length
      ? candidates.filter((member) => member.position == null || positionKey(member.position) === positionKey(row.position))
      : candidates;
    if (narrowed.length === 1) {
      const membership = narrowed[0];
      if (updates.has(membership.id)) {
        ambiguous++; skipped++;
        console.log(`AMBIGUOUS line ${row.line}: ${row.fullName} · ${row.position ?? '(position blank)'} points to a membership already matched by another CSV row; skipped`);
        continue;
      }
      matched++;
      updates.set(membership.id, { row, sessionId: session.id });
      console.log(`${apply ? 'UPDATE' : 'WOULD UPDATE'} line ${row.line}: ${row.fullName} · ${row.position ?? '(position blank)'} → generation ${row.generation} · ${row.session}${row.generationName ? ` · ${row.generationName}` : ''}`);
    } else if (narrowed.length > 1) {
      ambiguous++; skipped++;
      console.log(`AMBIGUOUS line ${row.line}: ${row.fullName} · ${row.position ?? '(position blank)'} matched ${narrowed.length} Alumni memberships; skipped`);
    } else if (isNewGeneralSecretary(row)) {
      unmatched++;
      if (!createMissing) {
        skipped++;
        console.log(`NEW GENERAL SECRETARY line ${row.line}: ${row.fullName} · ${row.position ?? '(position blank)'} → generation ${row.generation}; skipped (pass --create-missing to preview or create)`);
        continue;
      }
      const knownContacts = contactsByName.get(nameKey(row.fullName)) ?? [];
      if (knownContacts.length > 1) {
        ambiguous++; skipped++;
        console.log(`AMBIGUOUS line ${row.line}: ${row.fullName} matches ${knownContacts.length} contacts; skipped`);
        continue;
      }
      createRows.push({ row, contactId: knownContacts[0]?.id ?? null, sessionId: session.id });
      console.log(`${apply ? 'WOULD CREATE' : 'WOULD CREATE (preview only)'} line ${row.line}: ${row.fullName} · ${row.position ?? '(position blank)'} → generation ${row.generation} · ${row.session}${row.generationName ? ` · ${row.generationName}` : ''}`);
    } else {
      unmatched++; skipped++;
      console.log(`UNMATCHED line ${row.line}: ${row.fullName} · ${row.position ?? '(position blank)'}; skipped`);
    }
  }

  if (apply) {
    for (const [membershipId, { row, sessionId }] of updates) {
      const { error } = await db.from('contact_list_members').update({ session_id: sessionId })
        .eq('id', membershipId).eq('list_id', list.id).is('deleted_at', null);
      if (error) throw new Error(`Update failed for CSV line ${row.line}: ${error.message}`);
      written++;
    }
    for (const { row, contactId: existingContactId, sessionId } of createRows) {
      let contactId = existingContactId;
      if (!contactId) {
        const { data: contact, error: contactError } = await db.from('contacts').insert({ full_name: row.fullName }).select('id').single();
        if (contactError || !contact) throw new Error(`Create failed for CSV line ${row.line}: ${contactError?.message ?? 'contact was not returned'}`);
        contactId = contact.id;
      }
      const { error: memberError } = await db.from('contact_list_members').insert({ contact_id: contactId, list_id: list.id, position: row.position, session_id: sessionId });
      if (memberError) throw new Error(`Membership create failed for CSV line ${row.line}: ${memberError.message}`);
      written++;
    }
  }
  console.log(`\nSummary: matched ${matched}; skipped ${skipped}; ambiguous ${ambiguous}; unmatched ${unmatched}; session mismatches ${sessionMismatched}; written ${written}${apply ? '' : ' (dry run)'}`);
}

main().catch((error: unknown) => { console.error(error instanceof Error ? error.message : 'Import failed.'); process.exitCode = 1; });
