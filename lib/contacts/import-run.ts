import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getLists } from './data';
import type { ContactInput } from './fields';
import { checkRow, findList, matchKey, MAX_IMPORT_ROWS, nameKey, type Found, type ImportValues, type ListRef } from './import';

/**
 * Writing a spreadsheet import (called by the backoffice action with the executive's own client, so RLS
 * applies). Every row is checked again here, whatever the preview said. People are matched in memory
 * against everyone in contacts (no lookups by email, so addresses never appear in request URLs), and
 * nothing about a row is logged.
 */

export type Known = { id: string; full_name: string; email: string | null; phone: string | null };

export async function everyone(sb: SupabaseClient) {
  const out: Known[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from('contacts').select('id, full_name, email, phone').order('id').range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as Known[]));
    if (!data || data.length < 1000) return out;
  }
}

export const byKey = (people: Known[]) => {
  const map = new Map<string, Known>();
  for (const p of people) {
    // Email first, then name + phone, so either way of matching finds them.
    for (const k of [matchKey({ email: p.email }), matchKey({ full_name: p.full_name, phone: p.phone })]) if (k && !map.has(k)) map.set(k, p);
  }
  return map;
};

/**
 * For the preview: who each lookup key (lookupKey in ./import) finds. Match keys find the person a row
 * would update; possible-duplicate keys ("p:<name>") find someone with the same full name.
 */
export function lookup(people: Known[], keys: unknown[]): Found[] {
  const map = byKey(people);
  const byName = new Map<string, Known>();
  for (const p of people) if (!byName.has(`p:${nameKey(p.full_name)}`)) byName.set(`p:${nameKey(p.full_name)}`, p);
  return keys.map((k) => {
    const p = typeof k !== 'string' ? undefined : k.startsWith('p:') ? byName.get(k) : map.get(k);
    return p ? { id: p.id, name: p.full_name } : null;
  });
}

export type ImportInput = {
  filename: string;
  /** What to do with rows for people already in contacts */
  mode: 'update' | 'skip';
  consent: boolean;
  /** Slug of the list for rows with an empty "list" cell */
  defaultList: string | null;
  rows: { row: number; values: ImportValues; skip: boolean }[];
};
export type ImportResult =
  | { ok: true; created: number; updated: number; skipped: number; entries: number; already: number; problems: { row: number; reason: string }[] }
  | { ok: false; error: string };

type Person = { key: string | null; existing: Known | null; data: ContactInput; patch: Partial<ContactInput>; id?: string };

/** Fill in only what the row has: empty cells never erase what's already there. */
function fill(patch: Partial<ContactInput>, c: ContactInput) {
  for (const k of ['full_name', 'email', 'phone', 'fellowship', 'birthday_day', 'birthday_month'] as const) {
    if (c[k] != null && c[k] !== '') (patch as Record<string, unknown>)[k] = c[k];
  }
}

export async function runImport(sb: SupabaseClient, input: ImportInput, uploadedBy: string): Promise<ImportResult> {
  if (input?.consent !== true) return { ok: false, error: 'Tick “Everyone in this file knows JCCF FUTA will contact them by email.” first.' };
  const rows = Array.isArray(input.rows) ? input.rows.slice(0, MAX_IMPORT_ROWS) : [];
  if (!rows.length) return { ok: false, error: 'There are no rows to import.' };

  try {
    const lists: ListRef[] = (await getLists(sb)).map((l) => ({ id: l.id, slug: l.slug, name: l.name }));
    const fallback = input.defaultList ? findList(input.defaultList, lists) : null;
    const known = byKey(await everyone(sb));
    const people = new Map<string, Person>();
    const entries: { person: Person; list_id: string; position: string | null; session: string | null }[] = [];
    const problems: { row: number; reason: string }[] = [];
    let skipped = 0;

    // 1. Who each row is: someone already in contacts, someone earlier in this file, or someone new.
    rows.forEach((r, i) => {
      const rowNo = Number.isInteger(r.row) ? r.row : i + 2;
      if (r.skip) { skipped++; return; }
      const c = checkRow(r.values ?? {}, lists, fallback);
      if (c.errors.length || !c.contact || !c.list) { skipped++; problems.push({ row: rowNo, reason: c.errors.join('; ') || 'Couldn’t read this row' }); return; }
      const key = matchKey(c.contact);
      const existing = key ? known.get(key) ?? null : null;
      if (existing && input.mode === 'skip') { skipped++; return; }
      let person = key ? people.get(key) : undefined;
      if (!person) {
        person = { key, existing, data: c.contact, patch: {} };
        if (key) people.set(key, person);
        else people.set(`row:${rowNo}`, person);
      }
      if (existing) fill(person.patch, c.contact);
      else if (person.data !== c.contact) fill(person.data, c.contact); // a later row for the same new person fills gaps
      entries.push({ person, list_id: c.list.id, position: c.position, session: c.session });
    });

    // 2. Create the new people (in batches), then update the matched ones.
    const fresh = [...people.values()].filter((p) => !p.existing);
    for (let i = 0; i < fresh.length; i += 500) {
      const chunk = fresh.slice(i, i + 500);
      const { data, error } = await sb.from('contacts').insert(chunk.map((p) => p.data)).select('id');
      if (error) throw new Error(error.code === '23505' ? 'Someone in this file has an email that was just added by someone else. Upload the file again.' : error.message);
      (data ?? []).forEach((d, j) => { chunk[j].id = d.id; });
    }
    let updated = 0;
    for (const p of people.values()) {
      if (!p.existing) continue;
      p.id = p.existing.id;
      if (!Object.keys(p.patch).length) { updated++; continue; }
      const { error } = await sb.from('contacts').update(p.patch).eq('id', p.id);
      if (error) {
        // Most likely: the row gives an email another contact already has. Keep their details; still add them to the list.
        problems.push({ row: 0, reason: `Couldn’t update ${p.existing.full_name}: ${error.code === '23505' ? 'another contact already has that email' : error.message}` });
      }
      updated++;
    }

    // 3. List entries, leaving out any that are already there.
    const ids = [...new Set(entries.map((e) => e.person.id).filter(Boolean) as string[])];
    const have = new Set<string>();
    for (let i = 0; i < ids.length; i += 100) {
      const { data, error } = await sb.from('contact_list_members').select('contact_id, list_id, position, session').in('contact_id', ids.slice(i, i + 100));
      if (error) throw new Error(error.message);
      for (const m of data ?? []) have.add(`${m.contact_id}|${m.list_id}|${m.position ?? ''}|${m.session ?? ''}`);
    }
    const add = new Map<string, { contact_id: string; list_id: string; position: string | null; session: string | null }>();
    for (const e of entries) {
      if (!e.person.id) continue;
      const k = `${e.person.id}|${e.list_id}|${e.position ?? ''}|${e.session ?? ''}`;
      if (!have.has(k)) add.set(k, { contact_id: e.person.id, list_id: e.list_id, position: e.position, session: e.session });
    }
    const toAdd = [...add.values()];
    for (let i = 0; i < toAdd.length; i += 500) {
      const { error } = await sb.from('contact_list_members').insert(toAdd.slice(i, i + 500).map((m) => ({ ...m, is_current: true })));
      if (error) throw new Error(error.message);
    }

    // 4. The record of this import, with the consent confirmation.
    const created = fresh.length;
    const { error: batchError } = await sb.from('import_batches').insert({
      uploaded_by: uploadedBy, filename: String(input.filename ?? '').slice(0, 200) || null, row_count: rows.length,
      created_count: created, updated_count: updated, skipped_count: skipped, consent_confirmed: true,
    });
    if (batchError) problems.push({ row: 0, reason: `The people were imported, but the import record wasn’t saved: ${batchError.message}` });

    return { ok: true, created, updated, skipped, entries: toAdd.length, already: entries.length - toAdd.length, problems: problems.slice(0, 200) };
  } catch (e) {
    return { ok: false, error: `The import stopped: ${(e as Error).message}. Anything saved before this stays; importing the same file again won’t add anyone twice.` };
  }
}
