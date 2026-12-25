import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { matchKey, nameKey, similarKeys } from '@/lib/contacts/import';
import { audit } from './audit';
import { listBySlug, pages, peopleById, type ListContext } from './data';
import { isNewSession, lookupKeys, MAX_KEYS, MAX_ROWS, plan, type Decisions, type Facts, type InRow, type Person, type PlanRow } from './import';
import { vacate } from './members';

/**
 * Writing an import into one list. The server reads contacts and the list itself, sorts the rows again with
 * the same rules as the review (lib/lists/import.ts), and refuses while anything still needs a decision.
 * People are matched in memory (no look-ups by email in request URLs). Nothing about a row is logged.
 */

type Known = { id: string; full_name: string; email: string | null; phone: string | null; birthday_day: number | null; birthday_month: number | null; deleted_at: string | null };

async function everyone(sb: SupabaseClient): Promise<Known[]> {
  return pages<Known>((f, t) => sb.from('contacts').select('id, full_name, email, phone, birthday_day, birthday_month, deleted_at').order('id').range(f, t));
}

/** Who each look-up key finds (names only go back to the browser), and who holds each seat on the list. */
export async function importFacts(sb: SupabaseClient, ctx: ListContext, slug: string, keys: string[]): Promise<Facts> {
  const list = listBySlug(ctx, slug);
  if (!list) throw new Error('That list doesn’t exist.');
  const want = new Set(keys.filter((k) => typeof k === 'string').slice(0, MAX_KEYS));
  const people: Facts['people'] = {};
  for (const p of await everyone(sb)) {
    const found = { id: p.id, name: p.full_name, ...(p.deleted_at ? { deleted: true } : {}) };
    for (const k of [matchKey({ email: p.email }), matchKey({ full_name: p.full_name, phone: p.phone }), `p:${nameKey(p.full_name)}`, ...similarKeys(p)]) {
      // A live person wins over someone in Recently deleted with the same name.
      if (k && want.has(k) && (!people[k] || (people[k].deleted && !p.deleted_at))) people[k] = found;
    }
  }
  const members = await pages<{ id: string; contact_id: string; seat: string | null; position: string | null; session: string | null }>((f, t) =>
    sb.from('contact_list_members').select('id, contact_id, seat, position, session').eq('list_id', list.id).is('deleted_at', null).order('id').range(f, t));
  const names = await peopleById(sb, members.filter((m) => m.seat).map((m) => m.contact_id));
  const holders: Facts['holders'] = {};
  for (const m of members) {
    const p = names.get(m.contact_id);
    if (m.seat && p && !p.deleted_at) holders[m.seat] = { contactId: m.contact_id, memberId: m.id, name: p.full_name };
  }
  return { people, holders, entries: members.map((m) => `${m.contact_id}|${(m.position ?? '').toLowerCase()}|${m.session ?? ''}`) };
}

export type ImportInput = { filename: string; consent: boolean; rows: InRow[]; decisions: Decisions };
export type Skipped = { row: number; name: string; reason: string };
export type ImportResult =
  | { ok: true; created: number; updated: number; added: number; replaced: number; same: number; sessions: string[]; skipped: Skipped[]; members: Record<number, string> }
  | { ok: false; error: string };

const PERSON_KEYS = ['full_name', 'email', 'phone', 'title', 'greeting_name', 'notes', 'fellowship', 'birthday_day', 'birthday_month'] as const;
const has = (v: unknown) => v != null && v !== '';

/** Fill in only what's missing (the default), or replace with what the file says. Empty cells never erase. */
function patchFor(now: Record<string, unknown>, file: Person, mode: 'fill' | 'replace') {
  const out: Record<string, unknown> = {};
  for (const k of PERSON_KEYS) {
    const v = file[k];
    if (!has(v)) continue;
    if (k === 'birthday_day' || k === 'birthday_month') continue; // as a pair, below
    if (mode === 'replace' ? now[k] !== v : !has(now[k])) out[k] = v;
  }
  if (has(file.birthday_day) && (mode === 'replace' || !has(now.birthday_day))) {
    if (now.birthday_day !== file.birthday_day || now.birthday_month !== file.birthday_month) {
      out.birthday_day = file.birthday_day;
      out.birthday_month = file.birthday_month;
    }
  }
  return out;
}

export async function runListImport(sb: SupabaseClient, ctx: ListContext, actor: string, slug: string, input: ImportInput): Promise<ImportResult> {
  if (input?.consent !== true) return { ok: false, error: 'Tick “Everyone in this file knows JCCF FUTA will contact them by email.” first.' };
  const list = listBySlug(ctx, slug);
  if (!list) return { ok: false, error: 'That list doesn’t exist.' };
  const rows = (Array.isArray(input.rows) ? input.rows : []).slice(0, MAX_ROWS);
  if (!rows.length) return { ok: false, error: 'There are no rows to import.' };

  try {
    const d = input.decisions;
    const edited = rows.map((r) => ({ row: r.row, values: { ...r.values, ...(d.edits?.[r.row] ?? {}) } }));
    const facts = await importFacts(sb, ctx, slug, lookupKeys(edited));
    const p = plan(ctx, slug, rows, facts, d);
    if (p.blocking) return { ok: false, error: `${p.blocking} ${p.blocking === 1 ? 'row still needs' : 'rows still need'} a decision or a fix. Nothing was imported.` };

    // 1. Sessions the executive ticked “Create”.
    const sessionIds = new Map<string, string>();
    for (const s of p.newSessions) {
      const { data, error } = await sb.from('sessions').insert({ generation_number: s.generation, start_year: s.start, end_year: s.end, is_current: false }).select('id').single();
      if (error) return { ok: false, error: `Couldn’t create session ${s.label}: ${error.message}. Nothing else was imported.` };
      sessionIds.set(`new:${s.label}`, data.id as string);
    }

    // 2. People: new ones once each (later rows fill gaps); existing ones filled in or replaced.
    const go = p.rows.filter((r) => r.status === 'new' || r.status === 'update' || r.status === 'same');
    const created = new Map<string, string>();
    const fresh = new Map<string, Person>();
    for (const r of go) {
      if (r.who.kind !== 'new') continue;
      const had = fresh.get(r.who.key);
      if (!had) fresh.set(r.who.key, { ...r.person! });
      else for (const k of PERSON_KEYS) if (!has(had[k]) && has(r.person![k])) (had as Record<string, unknown>)[k] = r.person![k];
    }
    const skipped: Skipped[] = p.rows
      .filter((r) => r.status === 'skipped' || r.status === 'dupe' || (slug === 'alumni' && r.status === 'problem'))
      .map((r) => ({ row: r.row, name: r.name, reason: r.reason ?? (r.problems.join('; ') || 'Skipped') }));
    for (const [key, person] of fresh) {
      const { data, error } = await sb.from('contacts').insert(person).select('id').single();
      if (error) {
        const reason = error.code === '23505' ? 'Someone in contacts already has this email' : error.message;
        for (const r of go) if (r.who.kind === 'new' && r.who.key === key) skipped.push({ row: r.row, name: r.name, reason });
        continue;
      }
      created.set(key, data.id as string);
    }
    const existing = [...new Set(go.flatMap((r) => (r.who.kind === 'existing' ? [r.who.id] : [])))];
    const now = await peopleById(sb, existing);
    let updated = 0;
    for (const id of existing) {
      const mine = go.filter((r) => r.who.kind === 'existing' && r.who.id === id);
      const mode = mine.some((r) => r.status === 'same') ? d.mode : 'fill';
      const merged: Person = { ...mine[0].person! };
      for (const r of mine.slice(1)) for (const k of PERSON_KEYS) if (!has(merged[k]) && has(r.person![k])) (merged as Record<string, unknown>)[k] = r.person![k];
      const patch = patchFor((now.get(id) ?? {}) as Record<string, unknown>, merged, mode);
      if (!Object.keys(patch).length) continue;
      const { error } = await sb.from('contacts').update(patch).eq('id', id);
      if (error) { for (const r of mine) skipped.push({ row: r.row, name: r.name, reason: error.code === '23505' ? 'Their details weren’t changed: another contact has that email' : error.message }); continue; }
      updated++;
      await audit(sb, actor, [{ action: 'changed', contact_id: id, list_slug: slug, summary: `Import ${mode === 'replace' ? 'replaced' : 'filled in'} the ${Object.keys(patch).map((k) => k.replace('_', ' ').replace('birthday day', 'birthday').replace('birthday month', 'birthday')).filter((x, i, a) => a.indexOf(x) === i).join(', ')} of ${merged.full_name}`, after: patch }]);
    }

    // 3. Entries (replacing a seat holder only where the executive chose “Replace”).
    const contactOf = (r: PlanRow) => (r.who.kind === 'existing' ? r.who.id : created.get(r.who.key));
    const members: Record<number, string> = {};
    let added = 0;
    let replaced = 0;
    for (const r of go) {
      if (r.status === 'same') continue;
      const contactId = contactOf(r);
      if (!contactId) continue; // already reported (the person couldn't be created)
      const entry = { ...r.entry!, session_id: isNewSession(r.entry!.session_id) ? sessionIds.get(r.entry!.session_id!) ?? null : r.entry!.session_id };
      if (r.replace && r.holder) { await vacate(sb, actor, slug, { ...r.holder }, r.label, r.name); replaced++; }
      const { data, error } = await sb.from('contact_list_members').insert({ contact_id: contactId, list_id: list.id, ...entry }).select('id').single();
      if (error) { skipped.push({ row: r.row, name: r.name, reason: error.code === '23505' ? `${r.label || 'This entry'} was taken or added a moment ago` : error.message }); continue; }
      members[r.row] = data.id as string;
      added++;
    }
    const same = go.filter((r) => r.status === 'same').length;

    // 4. The record: in the change history, and the import with its consent confirmation.
    const file = String(input.filename ?? '').slice(0, 200) || 'a spreadsheet';
    await audit(sb, actor, [{
      action: 'imported', list_slug: slug,
      summary: `Imported ${file} into ${list.name}: ${created.size} new ${created.size === 1 ? 'person' : 'people'}, ${added} added, ${replaced} replaced in a seat, ${same} already there, ${skipped.length} skipped${p.newSessions.length ? `; created ${p.newSessions.map((s) => s.label).join(', ')}` : ''}`,
      after: { file, rows: rows.length, created: created.size, updated, added, replaced, same, skipped: skipped.length, sessions: p.newSessions.map((s) => s.label) },
    }]);
    await sb.from('import_batches').insert({
      uploaded_by: actor, filename: file, row_count: rows.length, created_count: created.size, updated_count: updated, skipped_count: skipped.length, consent_confirmed: true,
    });

    return { ok: true, created: created.size, updated, added, replaced, same, sessions: p.newSessions.map((s) => s.label), skipped: skipped.sort((a, b) => a.row - b.row), members };
  } catch (e) {
    return { ok: false, error: `The import stopped: ${(e as Error).message}. Anything saved before this stays; importing the same file again won’t add anyone twice.` };
  }
}
