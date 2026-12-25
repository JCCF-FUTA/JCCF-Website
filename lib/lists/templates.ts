/**
 * Each list's spreadsheet columns, in order: the import template (Part 5) and the selection's “Export CSV”
 * use the same ones, so an export can be edited and imported back. Pure: used in the browser and on the server.
 */
import type { ListSlug } from '@/lib/contacts/fields';
import type { Member } from './data';

export type Column =
  | 'generation' | 'generation_name' | 'session' | 'office' | 'unit' | 'position' | 'position_held' | 'title' | 'full_name'
  | 'email' | 'phone' | 'fellowship' | 'note' | 'birthday_day' | 'birthday_month' | 'photo_file';

export const TEMPLATES: Record<ListSlug, Column[]> = {
  'committee-of-presidents': ['full_name', 'email', 'phone', 'fellowship', 'session', 'birthday_day', 'birthday_month'],
  'committee-of-general-secretaries': ['full_name', 'email', 'phone', 'fellowship', 'session', 'birthday_day', 'birthday_month'],
  'household-executives': ['generation', 'session', 'office', 'full_name', 'email', 'phone', 'fellowship', 'birthday_day', 'birthday_month', 'photo_file'],
  'jccf-unit-assistants': ['unit', 'session', 'full_name', 'email', 'phone', 'fellowship', 'birthday_day', 'birthday_month'],
  alumni: ['generation', 'generation_name', 'session', 'position_held', 'full_name', 'email', 'phone', 'fellowship', 'birthday_day', 'birthday_month'],
  'school-officials': ['position', 'title', 'full_name', 'email', 'phone', 'birthday_day', 'birthday_month'],
  'fathers-of-the-land': ['title', 'full_name', 'email', 'phone', 'note', 'birthday_day', 'birthday_month'],
};

/** Columns that are contact details: left out of an export unless the executive ticks “Include contact details”. */
export const CONTACT_COLUMNS: Column[] = ['email', 'phone', 'birthday_day', 'birthday_month', 'note'];

/** The columns for an export of this list (never photo_file: that is for importing photos). */
export function exportColumns(slug: string, contact: boolean): Column[] {
  const cols = TEMPLATES[slug as ListSlug] ?? TEMPLATES.alumni;
  return cols.filter((c) => c !== 'photo_file' && (contact || !CONTACT_COLUMNS.includes(c)));
}

export function cell(m: Member, c: Column): string | number | null {
  switch (c) {
    case 'generation': return m.generation;
    case 'generation_name': return m.generationName;
    case 'session': return m.session;
    case 'office': return m.office;
    case 'unit': return m.unit;
    case 'position': case 'position_held': return m.position;
    case 'title': return m.title;
    case 'full_name': return m.name;
    case 'email': return m.email;
    case 'phone': return m.phone;
    case 'fellowship': return m.fellowshipName ?? m.fellowship;
    case 'note': return m.notes;
    case 'birthday_day': return m.birthdayDay;
    case 'birthday_month': return m.birthdayMonth;
    case 'photo_file': return null;
  }
}
