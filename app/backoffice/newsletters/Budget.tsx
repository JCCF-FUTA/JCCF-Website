import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { lagosDay, newsletterConfig } from '@/lib/newsletter/config';
import { Icon } from '@/components/ui/Icon';

/** "112 of 280 left today": today's sending allowance, on every newsletter page. */
export async function Budget({ sb }: { sb: SupabaseClient | null }) {
  const { cap } = newsletterConfig();
  let used = 0;
  if (sb) {
    const { data } = await sb.from('send_budget').select('sent').eq('day', lagosDay()).maybeSingle();
    used = data?.sent ?? 0;
  }
  const left = Math.max(0, cap - used);
  return (
    <span className="inline-flex h-10 items-center gap-1.5 rounded-full bg-surface-container px-4 text-label-lg font-semibold tabular-nums" title="Emails Brevo can still send today. It resets at midnight, Lagos time.">
      <Icon name="send" size={20} className="text-on-surface-variant" /> {left} of {cap} left today
    </span>
  );
}
