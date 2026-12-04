/** Campaign status labels and pill colours. */
export const STATUS: Record<string, { label: string; tone: 'ok' | 'off' | 'warn' | 'neutral' }> = {
  draft: { label: 'Draft', tone: 'off' },
  test_sent: { label: 'Tested', tone: 'neutral' },
  scheduled: { label: 'Scheduled', tone: 'neutral' },
  sending: { label: 'Sending', tone: 'warn' },
  sent: { label: 'Sent', tone: 'ok' },
  cancelled: { label: 'Cancelled', tone: 'off' },
  failed: { label: 'Failed', tone: 'warn' },
};

/** Where one recipient's email ended up. "Viewed" is an estimate (Apple Mail and image proxies open emails). */
export const RECIPIENT_STATUS: Record<string, { label: string; tone: 'ok' | 'off' | 'warn' | 'neutral' }> = {
  queued: { label: 'Waiting', tone: 'off' },
  sending: { label: 'Sending', tone: 'off' },
  sent: { label: 'Sent', tone: 'neutral' },
  delivered: { label: 'Delivered', tone: 'neutral' },
  opened: { label: 'Viewed', tone: 'ok' },
  clicked: { label: 'Clicked', tone: 'ok' },
  bounced: { label: 'Bounced', tone: 'warn' },
  complained: { label: 'Marked as spam', tone: 'warn' },
  unsubscribed: { label: 'Unsubscribed', tone: 'off' },
  failed: { label: 'Failed', tone: 'warn' },
  cancelled: { label: 'Cancelled', tone: 'off' },
};

/** One row of the campaign_stats view (migration 0005). */
export type Stats = {
  campaign_id: string; sent: number; waiting: number; failed: number; cancelled: number;
  delivered: number; views: number; clickers: number; clicks: number; bounced: number; complained: number; unsubscribed: number;
};
export const STATS_COLUMNS = 'campaign_id, sent, waiting, failed, cancelled, delivered, views, clickers, clicks, bounced, complained, unsubscribed';
export const EMPTY_STATS: Omit<Stats, 'campaign_id'> = { sent: 0, waiting: 0, failed: 0, cancelled: 0, delivered: 0, views: 0, clickers: 0, clicks: 0, bounced: 0, complained: 0, unsubscribed: 0 };

/** "42%" of what was sent; a dash before anything went out. */
export const pct = (n: number, of: number) => (of > 0 ? `${Math.round((n / of) * 100)}%` : '–');
