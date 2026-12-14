import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { sendingAllowance } from '@/lib/newsletter/allowance';
import { newsletterConfig } from '@/lib/newsletter/config';
import { Icon } from '@/components/ui/Icon';

/**
 * "112 of 300 left today": today's sending allowance, on every newsletter page and on Automations. The
 * same limit every sender uses (lib/newsletter/allowance.ts): the daily cap, or Brevo's own number if lower.
 */
export async function Budget({ sb }: { sb: SupabaseClient | null }) {
  const a = sb ? await sendingAllowance(sb) : { limit: newsletterConfig().cap, left: newsletterConfig().cap, brevoLeft: null };
  const title = a.brevoLeft != null && a.limit < newsletterConfig().cap
    ? 'Brevo has fewer emails left today than the usual daily cap, so its number is used. It resets at midnight, Lagos time.'
    : 'Emails Brevo can still send today: newsletters, automatic emails, tests and backup alerts. It resets at midnight, Lagos time.';
  return (
    <span className="inline-flex h-10 items-center gap-1.5 rounded-full bg-surface-container px-4 text-label-lg font-semibold tabular-nums" title={title}>
      <Icon name="send" size={20} className="text-on-surface-variant" /> {a.left} of {a.limit} left today
    </span>
  );
}
