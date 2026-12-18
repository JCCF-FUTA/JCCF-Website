'use server';

import { revalidatePath, updateTag } from 'next/cache';
import { slugify } from '@/lib/content/fellowship-sheet';
import { audit } from '@/lib/lists/audit';
import { buildSlots, type Slot } from '@/lib/programmes/programme-types';
import { checkRows, planImport, summarise, type ImportRow, type RowCheck } from '@/lib/programmes/sermon-import';
import { getProgrammeTypes } from '@/lib/programmes/types-data';
import { sanityWriteClient } from '@/lib/sanity/write';
import { getAdmin } from '../../guard';

export type ImportPreview = { checks: RowCheck[]; summary: ReturnType<typeof summarise>; programmes: { title: string; session: string; type: string; sermons: number; exists: boolean }[] } | { error: string };
export type ImportDone = { ok: true; programmesAdded: number; programmesUpdated: number; sermonsAdded: number; sermonsUpdated: number; unchanged: number } | { ok: false; error: string };

const MAX_ROWS = 2000;

async function existingProgramme(client: NonNullable<ReturnType<typeof sanityWriteClient>>, id: string, title: string, session: string) {
  return client.fetch<{ _id: string; slots?: Slot[]; slug?: string } | null>(
    `coalesce(*[_id == $id][0], *[_type == "programme" && lower(title) == lower($title) && session == $session && !(_id in path("drafts.**"))][0]){ _id, "slug": slug.current, slots }`,
    { id, title, session },
  );
}

/** Check the rows (again, on the server) and say what would be created. Nothing is saved. */
export async function checkSermonImport(rows: ImportRow[], skip: number[]): Promise<ImportPreview> {
  const admin = await getAdmin();
  if (!admin) return { error: 'Sign in first.' };
  if (!Array.isArray(rows) || rows.length > MAX_ROWS) return { error: `Up to ${MAX_ROWS} rows at a time.` };
  const types = await getProgrammeTypes();
  const skipSet = new Set(skip);
  const checks = checkRows(rows, types, skipSet);
  const plan = planImport(rows, checks, types, skipSet);
  const client = sanityWriteClient();
  const programmes = await Promise.all(plan.map(async (p) => ({
    title: p.title, session: p.session, type: p.type.name, sermons: p.sermons.length,
    exists: client ? !!(await existingProgramme(client, p.id, p.title, p.session)) : false,
  })));
  return { checks, summary: summarise(checks), programmes };
}

/**
 * Save the rows that passed. Programmes are matched on their title + session (or the id an earlier import
 * gave them); sermons on their programme and slot (day, or minister). Only what changed is written, so
 * importing the same file twice changes nothing.
 */
export async function commitSermonImport(rows: ImportRow[], skip: number[]): Promise<ImportDone> {
  const admin = await getAdmin();
  const client = sanityWriteClient();
  if (!admin) return { ok: false, error: 'Sign in first.' };
  if (!client) return { ok: false, error: 'Saving needs Sanity and a write token (SANITY_API_WRITE_TOKEN).' };
  if (!Array.isArray(rows) || rows.length > MAX_ROWS) return { ok: false, error: `Up to ${MAX_ROWS} rows at a time.` };
  const types = await getProgrammeTypes();
  const skipSet = new Set(skip);
  const checks = checkRows(rows, types, skipSet);
  if (checks.some((c) => c.status === 'error' && !skipSet.has(c.index))) return { ok: false, error: 'Some rows still have problems. Fix or skip them first.' };
  const plan = planImport(rows, checks, types, skipSet);
  const done = { programmesAdded: 0, programmesUpdated: 0, sermonsAdded: 0, sermonsUpdated: 0, unchanged: 0 };
  const today = new Date().toISOString().slice(0, 10);

  try {
    for (const p of plan) {
      const was = await existingProgramme(client, p.id, p.title, p.session);
      const id = was?._id ?? p.id;
      // Slots: by-day from the type; by-minister one per imported minister. Planned names come from the rows.
      const base = p.type.sermonModel === 'days' ? buildSlots(p.type, p.start, 1, was?.slots ?? []) : [...(was?.slots ?? [])];
      for (const s of p.sermons) {
        const i = base.findIndex((x) => x._key === s.slotKey);
        const slot: Slot = { _key: s.slotKey, day: s.day, date: s.date, ministerName: s.ministerName, ministerTitle: s.ministerTitle || null };
        if (i >= 0) base[i] = { ...base[i], ...slot }; else base.push(slot);
      }
      const slots = base.map((s) => ({ _type: 'slot', ...s }));
      const programmeValues = {
        title: p.title, kind: p.type.name, series: p.type.series, session: p.session, start: `${p.start}T00:00:00+01:00`, end: `${p.end}T23:59:00+01:00`, allDay: true,
        ...(p.venue ? { venue: p.venue } : {}), ...(p.type.id ? { programmeType: { _type: 'reference', _ref: p.type.id } } : {}), slots,
      };
      if (!was) {
        const slug = slugify(`${p.title}`).slice(0, 80) || 'programme';
        const taken = await client.fetch<string | null>(`*[_type == "programme" && slug.current == $slug][0]._id`, { slug });
        await client.create({ _id: id, _type: 'programme', ...programmeValues, slug: { _type: 'slug', current: taken ? `${slug}-${p.session.slice(0, 4)}` : slug }, remindersEnabled: false });
        done.programmesAdded++;
      } else {
        const current = await client.fetch<Record<string, unknown>>(`*[_id == $id][0]{ title, kind, session, start, end, venue, slots }`, { id });
        const same = JSON.stringify([current.title, current.kind, current.session, String(current.start).slice(0, 10), String(current.end ?? '').slice(0, 10), current.venue ?? null, (current.slots as Slot[] | undefined ?? []).map((s) => [s._key, s.ministerName ?? null, s.ministerTitle ?? null, s.date ?? null])])
          === JSON.stringify([programmeValues.title, programmeValues.kind, programmeValues.session, p.start, p.end, p.venue ?? (current.venue ?? null), slots.map((s) => [s._key, s.ministerName ?? null, s.ministerTitle ?? null, s.date ?? null])]);
        if (!same) { await client.patch(id).set(programmeValues).commit(); done.programmesUpdated++; }
      }

      for (const s of p.sermons) {
        const existing = await client.fetch<Record<string, unknown> | null>(
          `coalesce(*[_id == $sid][0], *[_type == "sermon" && programme._ref == $pid && slotKey == $slot && !(_id in path("drafts.**"))][0]){ _id, title, preacher, ministerTitle, datePreached, dayNumber, youtubeId, telegramUrl, audioUrl, notes, "slug": slug.current }`,
          { sid: s.id, pid: id, slot: s.slotKey },
        );
        const values: Record<string, unknown> = {
          title: s.title, preacher: s.ministerName, ministerTitle: s.ministerTitle || null, datePreached: s.date, dayNumber: s.day,
          youtubeId: s.youtubeId, telegramUrl: s.telegramUrl, audioUrl: s.audioUrl, notes: s.notes,
        };
        const set = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== null && v !== ''));
        if (!existing) {
          const base = slugify(`${s.title}${s.day ? ` day ${s.day}` : ''} ${p.session}`).slice(0, 80) || 'sermon';
          const taken = await client.fetch<string | null>(`*[_type == "sermon" && slug.current == $slug][0]._id`, { slug: base });
          await client.create({ _id: s.id, _type: 'sermon', ...set, slug: { _type: 'slug', current: taken ? `${base}-${s.id.slice(-4)}` : base }, date: today, programme: { _type: 'reference', _ref: id }, slotKey: s.slotKey, series: p.title });
          done.sermonsAdded++;
        } else {
          const changed = Object.entries(set).some(([k, v]) => String(existing[k] ?? '') !== String(v));
          if (changed) { await client.patch(String(existing._id)).set({ ...set, slotKey: s.slotKey, programme: { _type: 'reference', _ref: id } }).commit(); done.sermonsUpdated++; }
          else done.unchanged++;
        }
      }
    }
  } catch (err) {
    return { ok: false, error: `Sanity stopped the import part-way: ${err instanceof Error ? err.message : 'unknown error'}. Run it again: what’s already in is skipped.` };
  }
  if (admin.sb) await audit(admin.sb, admin.email, [{ action: 'imported', area: 'programmes', summary: `Imported programmes and sermons: ${done.programmesAdded} programmes added, ${done.programmesUpdated} updated; ${done.sermonsAdded} sermons added, ${done.sermonsUpdated} updated, ${done.unchanged} unchanged` }]);
  updateTag('sanity');
  revalidatePath('/', 'layout');
  return { ok: true, ...done };
}
