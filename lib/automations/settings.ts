import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { DEFAULT_SETTINGS, type Settings } from './config';

const COLUMNS = 'paused_all, test_mode, reminders_on, recaps_on, birthdays_on, birthday_digest_on, new_month_on, new_year_on, holidays_on, gs_weekly_on, gs_weekly_note, new_month_message';

/**
 * The one settings row. `ready` is false until migration 0012 has been run (then nothing is sent).
 * `scholarships`: migration 0014 is in (the Monday scholarships email can be planned and sent).
 */
export async function loadSettings(db: SupabaseClient): Promise<Settings & { ready: boolean; scholarships: boolean; error?: string }> {
  const withNew = await db.from('automation_settings').select(`${COLUMNS}, scholarships_on`).eq('id', true).maybeSingle();
  const scholarships = !withNew.error;
  const { data, error } = scholarships ? withNew : await db.from('automation_settings').select(COLUMNS).eq('id', true).maybeSingle();
  if (error) return { ...DEFAULT_SETTINGS, ready: false, scholarships: false, error: error.message };
  if (!data) return { ...DEFAULT_SETTINGS, ready: false, scholarships: false, error: 'The settings row is missing. Run supabase/migrations/0012_automations.sql.' };
  return { ...DEFAULT_SETTINGS, ...(data as Partial<Settings>), ...(scholarships ? {} : { scholarships_on: false }), ready: true, scholarships };
}
