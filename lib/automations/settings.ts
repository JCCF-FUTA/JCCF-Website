import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { DEFAULT_SETTINGS, type Settings } from './config';

const COLUMNS = 'paused_all, test_mode, reminders_on, recaps_on, birthdays_on, birthday_digest_on, new_month_on, new_year_on, holidays_on, gs_weekly_on, gs_weekly_note, new_month_message';

/** The one settings row. `ready` is false until migration 0012 has been run (then nothing is sent). */
export async function loadSettings(db: SupabaseClient): Promise<Settings & { ready: boolean; error?: string }> {
  const { data, error } = await db.from('automation_settings').select(COLUMNS).eq('id', true).maybeSingle();
  if (error) return { ...DEFAULT_SETTINGS, ready: false, error: error.message };
  if (!data) return { ...DEFAULT_SETTINGS, ready: false, error: 'The settings row is missing. Run supabase/migrations/0012_automations.sql.' };
  return { ...DEFAULT_SETTINGS, ...(data as Partial<Settings>), ready: true };
}
