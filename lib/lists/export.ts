/**
 * Household Executives exports. Pure (the sheets), plus `householdExport` on the server, which loads the
 * list (people in Recently deleted are never included), builds the file and records the export in the
 * change history.
 *
 *  - One office: everyone who has held it, newest first.
 *  - All offices: one sheet per office, in office order, each newest first.
 *  - By generation: one sheet per generation, newest first, executives in office order.
 *  - Sessions: all, or a range (from generation X to Y).
 *  - Contact details (email, phone, birthday) only when asked for; otherwise generation, session, office,
 *    full name and fellowship.
 *  - CSV: one file; "All offices" and "By generation" keep the office and generation columns instead of sheets.
 *  - The grid: sessions as rows, offices as columns, names in the cells.
 */
import { csvRow } from '@/lib/csv';
import type { Cell, Sheet } from '@/lib/xlsx';
import type { Member } from './data';
import { ordinal, type SessionRow } from './sessions';

export type ExportWhat = 'office' | 'all-offices' | 'by-generation';
export type ExportOptions = {
  what: ExportWhat;
  officeId?: string | null;
  /** Generation numbers, inclusive. Empty: all sessions. */
  from?: number | null;
  to?: number | null;
  contact: boolean;
  format: 'xlsx' | 'csv';
};
export type Office = { id: string; name: string; sort_order: number };

export function parseExportOptions(q: URLSearchParams): ExportOptions {
  const what = (['office', 'all-offices', 'by-generation'] as const).find((w) => w === q.get('what')) ?? 'all-offices';
  const num = (k: string) => (/^\d{1,3}$/.test(q.get(k) ?? '') ? Number(q.get(k)) : null);
  return {
    what,
    officeId: q.get('office') || null,
    from: num('from'),
    to: num('to'),
    contact: q.get('contact') === '1',
    format: q.get('format') === 'csv' ? 'csv' : 'xlsx',
  };
}

const slugPart = (s: string) => s.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function exportFilename(o: ExportOptions, offices: Office[], today: string) {
  const what = o.what === 'office' ? slugPart(offices.find((x) => x.id === o.officeId)?.name ?? 'Office')
    : o.what === 'all-offices' ? 'All-Offices' : 'By-Generation';
  return `JCCF-Household-${what}-${today}.${o.format}`;
}

/** Household entries in the chosen session range, each with a generation (entries without one are left out). */
export function inRange(members: Member[], o: Pick<ExportOptions, 'from' | 'to'>) {
  const lo = Math.min(o.from ?? 0, o.to ?? 9999);
  const hi = Math.max(o.from ?? 0, o.to ?? 9999);
  return members.filter((m) => m.generation != null && !m.deletedAt && m.generation >= lo && m.generation <= hi);
}

const newestFirst = (a: Member, b: Member) => (b.generation ?? 0) - (a.generation ?? 0) || a.name.localeCompare(b.name);
const officeOrder = (a: Member, b: Member) => a.officeOrder - b.officeOrder || a.name.localeCompare(b.name);

export function headers(contact: boolean) {
  return ['generation', 'session', 'office', 'full_name', 'fellowship', ...(contact ? ['email', 'phone', 'birthday'] : [])];
}
function line(m: Member, contact: boolean): Cell[] {
  return [m.generation, m.session, m.office, m.name, m.fellowshipName ?? m.fellowship, ...(contact ? [m.email, m.phone, m.birthday] : [])];
}

/** The sheets (for .xlsx) or one table (for .csv). */
export function householdSheets(members: Member[], offices: Office[], o: ExportOptions): Sheet[] {
  const chosen = inRange(members, o).filter((m) => m.officeId);
  const head = headers(o.contact);
  if (o.what === 'office') {
    const office = offices.find((x) => x.id === o.officeId);
    const rows = chosen.filter((m) => m.officeId === o.officeId).sort(newestFirst);
    return [{ name: office?.name ?? 'Office', rows: [head, ...rows.map((m) => line(m, o.contact))] }];
  }
  if (o.format === 'csv') {
    const rows = o.what === 'all-offices'
      ? [...chosen].sort((a, b) => a.officeOrder - b.officeOrder || newestFirst(a, b))
      : [...chosen].sort((a, b) => (b.generation ?? 0) - (a.generation ?? 0) || officeOrder(a, b));
    return [{ name: 'Household Executives', rows: [head, ...rows.map((m) => line(m, o.contact))] }];
  }
  if (o.what === 'all-offices') {
    return [...offices].sort((a, b) => a.sort_order - b.sort_order).map((office) => ({
      name: office.name,
      rows: [head, ...chosen.filter((m) => m.officeId === office.id).sort(newestFirst).map((m) => line(m, o.contact))],
    }));
  }
  const gens = [...new Set(chosen.map((m) => m.generation!))].sort((a, b) => b - a);
  return gens.map((g) => {
    const rows = chosen.filter((m) => m.generation === g).sort(officeOrder);
    return { name: `${ordinal(g)} ${(rows[0]?.session ?? '').replace('/', '-')}`.trim(), rows: [head, ...rows.map((m) => line(m, o.contact))] };
  });
}

export const toCsv = (sheet: Sheet) => '﻿' + sheet.rows.map((r) => csvRow(r)).join('\r\n');

/** The grid: one row per session (newest first), one column per office, names in the cells. */
export function gridSheet(members: Member[], offices: Office[], sessions: SessionRow[]): Sheet {
  const cols = [...offices].sort((a, b) => a.sort_order - b.sort_order);
  const rows: Cell[][] = [['Session', ...cols.map((c) => c.name)]];
  for (const s of [...sessions].sort((a, b) => b.generation_number - a.generation_number)) {
    rows.push([
      `${ordinal(s.generation_number)} · ${s.label}${s.generation_name ? ` · ${s.generation_name}` : ''}`,
      ...cols.map((c) => members.filter((m) => !m.deletedAt && m.sessionId === s.id && m.officeId === c.id).map((m) => m.name).join(', ') || null),
    ]);
  }
  return { name: 'Household grid', rows, freezeFirstColumn: true };
}
