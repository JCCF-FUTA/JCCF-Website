/**
 * Programme reminder settings (AUTOMATIONS.md): which contact lists also get a programme's reminders.
 * Pure: the Sanity schema, the backoffice form and the planner use the same values.
 */
export const REMINDER_LIST_OPTIONS = [
  { value: 'committee-of-presidents', title: 'Committee of Presidents' },
  { value: 'committee-of-general-secretaries', title: 'Committee of General Secretaries' },
  { value: 'household-executives', title: 'Household Executives' },
  { value: 'jccf-unit-assistants', title: 'JCCF Unit Assistants' },
  { value: 'alumni', title: 'Alumni' },
  { value: 'fathers-of-the-land', title: 'Fathers of the Land' },
  { value: 'school-officials', title: 'School Officials' },
];

/** Used when a programme has never had its lists chosen (every programme made before Dec 2026). */
export const DEFAULT_REMINDER_LISTS = ['committee-of-presidents', 'committee-of-general-secretaries', 'household-executives', 'jccf-unit-assistants'];

/** A programme's reminder settings, with the defaults filled in. */
export function reminderSettings(p: { remindersEnabled?: boolean | null; reminderLists?: string[] | null; reminderNote?: string | null }) {
  const known = new Set(REMINDER_LIST_OPTIONS.map((o) => o.value));
  return {
    enabled: p.remindersEnabled !== false,
    lists: (p.reminderLists ?? DEFAULT_REMINDER_LISTS).filter((l) => known.has(l)),
    note: p.reminderNote?.trim() || null,
  };
}
